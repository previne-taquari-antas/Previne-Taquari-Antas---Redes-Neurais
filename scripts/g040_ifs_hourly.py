"""Strict UTC precipitation downloads shared by the two G040 research feeds."""
from __future__ import annotations

import json
import math
import time
from datetime import datetime, timedelta, timezone
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


def utc_hour(raw):
    value = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)


def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")


class IncompleteGridError(RuntimeError):
    def __init__(self, message, points):
        super().__init__(message)
        self.points = points


def request_points(points, user_agent, dates=None, run=None):
    params = {
        "latitude": ",".join(f"{p['latitude']:.4f}" for p in points),
        "longitude": ",".join(f"{p['longitude']:.4f}" for p in points),
        "models": "ecmwf_ifs025", "hourly": "precipitation", "timezone": "UTC",
    }
    if run is not None:
        params["run"] = run
    if dates is None:
        params["forecast_days"] = 7
    else:
        params["start_date"], params["end_date"] = dates
    host = "single-runs-api" if run is not None else "api"
    url = f"https://{host}.open-meteo.com/v1/forecast?" + urlencode(params)
    last = None
    for attempt in range(3):
        try:
            req = Request(url, headers={"User-Agent": user_agent, "Cache-Control": "no-cache"})
            with urlopen(req, timeout=35) as resp:
                payload = json.load(resp)
            if isinstance(payload, dict):
                payload = [payload]
            if not isinstance(payload, list) or len(payload) != len(points):
                raise ValueError(f"expected {len(points)} location responses")
            if not all(isinstance(item, dict) for item in payload):
                raise ValueError("unexpected response item")
            return payload
        except (OSError, ValueError) as exc:
            last = exc
            if isinstance(exc, HTTPError) and exc.code < 500 and exc.code not in (408, 429):
                break
            if attempt < 2:
                time.sleep((attempt + 1) * 4)
    raise RuntimeError(f"ECMWF request failed ({len(points)} cells): {last}") from last


def extract(point, item, expected):
    hourly = item.get("hourly") or {}
    times = hourly.get("time") or []
    rain = hourly.get("precipitation") or []
    if len(times) != len(rain):
        raise ValueError(f"time/rain length mismatch ({len(times)}/{len(rain)})")
    wanted = set(expected)
    values = {}
    for raw, value in zip(times, rain):
        dt = utc_hour(raw)
        if dt not in wanted:
            continue
        if dt in values:
            raise ValueError(f"duplicate UTC timestamp {iso(dt)}")
        try:
            amount = float(value) if value is not None and not isinstance(value, bool) else math.nan
        except (TypeError, ValueError):
            amount = math.nan
        values[dt] = amount if math.isfinite(amount) and amount >= 0 else None
    bad = [dt for dt in expected if values.get(dt) is None]
    if bad:
        labels = ", ".join(iso(dt) for dt in bad[:8])
        raise ValueError(f"{len(bad)} missing/invalid UTC hours ({labels})")
    return {
        **point,
        "response_latitude": item.get("latitude"),
        "response_longitude": item.get("longitude"),
        "times_utc": [iso(t) for t in expected],
        "precip_mm": [round(values[t], 4) for t in expected],
    }


def fetch_complete_batch(points, start_utc, horizon_hours, user_agent, run=None):
    expected = [start_utc + timedelta(hours=i) for i in range(horizon_hours)]
    result, failures = {}, {}

    def collect(indices, dates=None):
        batch = [points[i] for i in indices]
        items = (request_points(batch, user_agent, dates) if run is None
                 else request_points(batch, user_agent, run=run))
        for i, item in zip(indices, items):
            try:
                result[i] = extract(points[i], item, expected)
                failures.pop(i, None)
            except (ValueError, TypeError) as exc:
                failures[i] = str(exc)

    collect(list(range(len(points))))
    if failures and run is None:
        # Bypass the original batched query shape. Replace whole cell series,
        # never stitch hours together or borrow rain from another location/model.
        dates = (expected[0].date().isoformat(), expected[-1].date().isoformat())
        indices = list(failures)
        print(f"ECMWF: retrying {len(indices)} incomplete cells "
              f"({', '.join(points[i]['cell_id'] for i in indices[:8])})", flush=True)
        for offset in range(0, len(indices), 10):
            collect(indices[offset:offset + 10], dates)
        # A point can still fail inside a multi-location response. Keep bounded
        # retries to avoid turning a provider-wide outage into many requests.
        if 0 < len(failures) <= 4:
            for i in list(failures):
                collect([i], dates)
    if failures:
        detail = "; ".join(f"{points[i]['cell_id']}: {failures[i]}" for i in sorted(failures)[:8])
        raise IncompleteGridError(
            f"ECMWF incomplete: {len(failures)} cell(s); {detail}. No zero filling.",
            [points[i] for i in sorted(failures)],
        )
    return [result[i] for i in range(len(points))]


def fetch_complete_grid(cells, start, horizon_hours, batch_size, user_agent):
    """If the live grid fails, try one intact earlier IFS run for the whole grid."""
    def pull(run=None):
        out = []
        for i in range(0, len(cells), batch_size):
            out.extend(fetch_complete_batch(cells[i:i + batch_size], start, horizon_hours, user_agent, run))
            if i + batch_size < len(cells):
                time.sleep(0.25)
        return out

    try:
        return pull(), None
    except IncompleteGridError as live_error:
        print(f"Live IFS incomplete: {live_error}", flush=True)
        # Skip cycles that might not yet be publicly available. The UTC issue
        # time below is explicitly requested, never inferred from retrieval.
        ready_by = start - timedelta(hours=8)
        latest = ready_by.replace(hour=(ready_by.hour // 6) * 6, minute=0, second=0)
        last = live_error
        for offset in (0, 6, 12):
            run = (latest - timedelta(hours=offset)).strftime("%Y-%m-%dT%H:%M")
            try:
                fetch_complete_batch(live_error.points[:10], start, horizon_hours, user_agent, run)
                data = pull(run)
            except RuntimeError as exc:
                last = exc
                print(f"IFS run {run}Z not usable: {exc}", flush=True)
            else:
                print(f"Using complete earlier IFS run {run}Z for all {len(data)} cells", flush=True)
                return data, run + ":00Z"
        raise RuntimeError(f"No complete IFS grid; no publication. Last result: {last}") from last
