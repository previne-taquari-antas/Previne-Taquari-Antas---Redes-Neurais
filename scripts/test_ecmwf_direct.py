#!/usr/bin/env python3
"""Regression tests for the direct ECMWF rain reader (no network)."""

from __future__ import annotations

import json
import unittest
from datetime import datetime, timezone
from unittest import mock

try:
    from . import ecmwf_direct
except ImportError:
    import ecmwf_direct


CYCLE = datetime(2026, 12, 26, 6, 0, tzinfo=timezone.utc)
SHORT_STEPS = tuple(range(0, 145, 3))
LONG_STEPS = SHORT_STEPS + tuple(range(150, 241, 6))


def fake_portal(accumulated, steps=SHORT_STEPS, cycle=CYCLE):
    """Portal with one cycle; the "message" of a step is its own number."""
    prefix = ecmwf_direct._cycle_prefix(cycle)
    asked: list[str] = []

    def request(url, *, accept=None, byte_range=None):
        asked.append(url)
        if url == prefix + "/":
            return json.dumps([{"name": ecmwf_direct._step_name(cycle, step)} for step in steps]).encode()
        if not url.startswith(prefix + "/"):
            raise OSError("HTTP 404")
        step = int(url.rsplit("-", 3)[-3].removesuffix("h"))
        if url.endswith(".index"):
            return json.dumps({"param": "tp", "step": str(step), "_offset": 0, "_length": 4}).encode()
        return str(step).encode()

    def decode(payload, *, latitude, longitude):
        return {"rain_mm": accumulated(int(payload)), "grid_latitude": -29.25, "grid_longitude": -51.75}

    return asked, mock.patch.multiple(ecmwf_direct, _request=request, _decode_point=decode)


class EcmwfDirectTests(unittest.TestCase):
    def fetch(self, now, accumulated, steps=SHORT_STEPS):
        asked, patch = fake_portal(accumulated, steps)
        with patch:
            result = ecmwf_direct.fetch_ecmwf_direct(now)
        return asked, result, {row["hours"]: row for row in result["horizons"]}

    def test_rain_before_now_is_not_part_of_the_next_hours(self) -> None:
        # 2 mm/h só nas primeiras 12 h da rodada; às 19h30 essa chuva já passou.
        now = datetime(2026, 12, 26, 19, 30, tzinfo=timezone.utc)
        _, result, rows = self.fetch(now, lambda step: 2.0 * min(step, 12))
        self.assertEqual(result["status"], "available")
        self.assertEqual([rows[h]["rain_point_mm"] for h in (24, 48, 72, 120)], [0.0] * 4)
        self.assertEqual(rows[24]["rain_since_cycle_start_mm"], 24.0)

    def test_window_covers_the_last_hours_of_the_horizon(self) -> None:
        # A chuva cai entre +27 h e +33 h da rodada: dentro de "+24 h" de agora.
        now = datetime(2026, 12, 26, 19, 30, tzinfo=timezone.utc)
        _, _, rows = self.fetch(now, lambda step: 10.0 * max(0, min(step, 33) - 27))
        self.assertEqual(rows[24]["rain_point_mm"], 60.0)
        self.assertEqual(rows[24]["window_start_utc"], "2026-12-26T21:00:00Z")
        self.assertEqual(rows[24]["window_end_utc"], "2026-12-27T21:00:00Z")
        self.assertEqual(rows[24]["source_file"], "20261226060000-39h-oper-fc.grib2")

    def test_fresh_cycle_needs_no_subtraction(self) -> None:
        asked, _, rows = self.fetch(CYCLE, float)
        self.assertEqual([rows[h]["rain_point_mm"] for h in (24, 48, 72, 120)], [24.0, 48.0, 72.0, 120.0])
        self.assertFalse(any("-0h-" in url for url in asked))

    def test_long_horizon_uses_six_hour_steps(self) -> None:
        # Início no passo 15: +168 h cai no 183, que não existe (180 e 186, sim).
        now = datetime(2026, 12, 26, 21, 0, tzinfo=timezone.utc)
        _, _, rows = self.fetch(now, float, LONG_STEPS)
        self.assertEqual(rows[168]["rain_point_mm"], 168.0)
        self.assertEqual(rows[168]["window_end_utc"], "2027-01-02T21:00:00Z")

    def test_horizon_beyond_the_run_is_left_out(self) -> None:
        now = datetime(2026, 12, 26, 19, 30, tzinfo=timezone.utc)
        _, _, rows = self.fetch(now, float)
        self.assertNotIn(168, rows)

    def test_run_that_does_not_reach_the_window_is_refused(self) -> None:
        # Rodada ainda chegando: há +24 a +120 h desde o início, mas não desde agora.
        now = datetime(2026, 12, 26, 19, 30, tzinfo=timezone.utc)
        _, result, _ = self.fetch(now, float, tuple(range(0, 121, 3)))
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["horizons"], [])

    def test_missing_grid_value_stays_missing(self) -> None:
        now = datetime(2026, 12, 26, 19, 30, tzinfo=timezone.utc)
        _, _, rows = self.fetch(now, lambda step: None if step == 39 else float(step))
        self.assertIsNone(rows[24]["rain_point_mm"])
        self.assertEqual(rows[48]["rain_point_mm"], 48.0)

    def test_other_readers_still_get_steps_from_the_cycle_start(self) -> None:
        now = datetime(2026, 12, 26, 19, 30, tzinfo=timezone.utc)
        _, patch = fake_portal(float)
        with patch:
            cycle, prefix, files = ecmwf_direct._find_cycle(now)
        self.assertEqual(cycle, CYCLE)
        self.assertTrue(prefix.endswith("/20261226/06z/ifs/0p25/oper"))
        self.assertEqual(files["24"], "20261226060000-24h-oper-fc.grib2")
        self.assertNotIn("168", files)


if __name__ == "__main__":
    unittest.main()
