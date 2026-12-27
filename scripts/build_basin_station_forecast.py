"""Build the basin-wide station forecast feed used by the PREVINE map.

The public page is static, so the map reads one reviewed JSON snapshot instead
of making one weather request per browser visitor. A chained GitHub Actions
job targets five-minute cycles; runner queues and source latency can delay it.

This is a research-screening surface. It keeps observed rain, forecast model
output, river telemetry and experimental level forecasts in separate fields.
Missing observations are represented as null/unavailable and are never
converted to zero.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlencode
from urllib.request import Request, urlopen

try:
    from scripts.basin_station_catalog import augment_station_catalog
except ModuleNotFoundError:  # direct ``python scripts/build_...py`` execution
    from basin_station_catalog import augment_station_catalog


ROOT = Path(__file__).resolve().parents[1]
FLOW_CATALOG = ROOT / "assets/data/estudo_bacia_taquari_antas/postos_g040.geojson"
RAIN_CATALOG = ROOT / "assets/data/estudo_bacia_taquari_antas/pluviometria_g040.geojson"
OBSERVED_CSV = ROOT / "assets/data/chuvas_horarias.csv"
LIVE_FEEDS = (
    ROOT / "previsao_ao_vivo.json",
    ROOT / "previsao_ao_vivo_mucum.json",
)
DEFAULT_OUTPUT = ROOT / "assets/data/basin_station_forecast_latest.json"
DEFAULT_STATUS_OUTPUT = ROOT / "assets/data/basin_station_status_latest.json"

BRT = timezone(timedelta(hours=-3))
UTC = timezone.utc

# These are global/seamless model families that Open-Meteo currently exposes
# for southern Brazil. The labels are deliberately explicit in the UI.
MODEL_SPECS = (
    {
        "id": "ecmwf_ifs025",
        "label": "ECMWF IFS",
        "provider": "ECMWF",
        "resolution": "0,25°",
        "color": "#1769aa",
    },
    {
        "id": "gfs_seamless",
        "label": "GFS",
        "provider": "NOAA",
        "resolution": "global seamless",
        "color": "#d97706",
    },
    {
        "id": "icon_seamless",
        "label": "ICON",
        "provider": "DWD",
        "resolution": "global seamless",
        "color": "#7c3aed",
    },
    {
        "id": "gem_seamless",
        "label": "GEM",
        "provider": "Environment Canada",
        "resolution": "global seamless",
        "color": "#059669",
    },
    {
        "id": "meteofrance_seamless",
        "label": "Météo-France",
        "provider": "Météo-France",
        "resolution": "global seamless",
        "color": "#dc2626",
    },
)

FORECAST_VARIABLES = (
    "precipitation",
    "temperature_2m",
    "relative_humidity_2m",
    "pressure_msl",
    "wind_speed_10m",
    "wind_gusts_10m",
    "cloud_cover",
    "precipitation_probability",
    "soil_moisture_0_to_7cm",
)
REQUIRED_FORECAST_VARIABLES = (
    "precipitation",
    "temperature_2m",
    "relative_humidity_2m",
    "wind_speed_10m",
)

# Six calendar days leave enough buffer for a complete +72 h window even
# when the first usable forecast timestamp is late in the current UTC day.
FORECAST_DAYS = 6
FORECAST_STEP_HOURS = 3
PRECIPITATION_WINDOW_HOURS = (3, 6, 12, 24, 48, 72)
MIN_PRECIPITATION_WINDOW_MODELS = 3
OBSERVED_HOURS = 72
OBSERVED_WINDOW_HOURS = (1, 3, 6, 12, 24, 48, 72)
BATCH_SIZE = 100
BATCH_PAUSE_SECONDS = 15.0
REFRESH_INTERVAL_MINUTES = 5
LEVEL_OBSERVED_HOURS = 72
MAX_PLAUSIBLE_RIVER_LEVEL_CM = 5000
# Live RNA products are currently published only for the two response targets.
# Other river stations may have observed level but no RNA product by design.
RNA_LEVEL_STATIONS = {"86472600", "86510000"}

LEVEL_FORECAST_LABELS = {
    "2h": "RNA 2h",
    "2h_versao_b": "RNA 2h B",
    "4h": "RNA 4h",
    "4h_versao_b": "RNA 4h B",
    "8h": "RNA 8h",
    "8h_v002": "RNA 8h V002",
    "8h_versao_b": "RNA 8h B",
}

LEVEL_FORECAST_COLORS = {
    "2h": "#1769aa",
    "2h_versao_b": "#7c3aed",
    "4h": "#d97706",
    "4h_versao_b": "#dc2626",
    "8h": "#059669",
    "8h_v002": "#9333ea",
    "8h_versao_b": "#be123c",
}

# The CSV is intentionally not treated as a complete basin network. These
# are the six columns that the existing ANA/INMET/CEMADEN robot publishes.
OBSERVED_COLUMNS = {
    "86472600": "chuva_86472600",
    "86472000": "chuva_86472000",
    "02851044": "chuva_02851044",
    "2851044": "chuva_02851044",
    "02851072": "chuva_02851072",
    "2851072": "chuva_02851072",
    "A894": "chuva_inmet_A894",
    "432040401A": "chuva_cemaden_4320404010A",
    "4320404010A": "chuva_cemaden_4320404010A",
}

OBSERVED_SOURCE_LABELS = {
    "chuva_86472600": "ANA · telemetria horária",
    "chuva_86472000": "ANA · telemetria horária",
    "chuva_02851044": "ANA · coluna legada (não é entrada ativa do robô)",
    "chuva_02851072": "ANA · telemetria horária",
    "chuva_inmet_A894": "INMET · estação A894",
    "chuva_cemaden_4320404010A": "CEMADEN · estação 432040401A",
}


def finite(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def parse_iso(value: Any, *, default_timezone: timezone = UTC) -> datetime | None:
    if value in (None, ""):
        return None
    try:
        text = str(value).strip().replace("Z", "+00:00")
        parsed = datetime.fromisoformat(text)
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=default_timezone)
    return parsed.astimezone(UTC)


def iso_utc(value: datetime | None) -> str | None:
    if value is None:
        return None
    return value.astimezone(UTC).isoformat(timespec="minutes").replace("+00:00", "Z")


def station_code(value: Any) -> str:
    text = str(value or "").strip()
    if text.endswith(".0"):
        text = text[:-2]
    return text


def observed_rain_source(code: Any) -> str:
    """Describe the specific network behind the existing hourly-rain column."""

    column = OBSERVED_COLUMNS.get(station_code(code))
    label = OBSERVED_SOURCE_LABELS.get(column, "rede não identificada")
    return f"{label} · assets/data/chuvas_horarias.csv"


def json_load(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as handle:
        value = json.load(handle)
    if not isinstance(value, dict):
        raise ValueError(f"JSON raiz inválida: {path}")
    return value


def valid_coordinates(properties: dict[str, Any], geometry: dict[str, Any]) -> tuple[float, float] | None:
    latitude = finite(properties.get("lat"))
    longitude = finite(properties.get("lon"))
    if latitude is None or longitude is None:
        coordinates = geometry.get("coordinates") if isinstance(geometry, dict) else None
        if isinstance(coordinates, list) and len(coordinates) >= 2:
            longitude = finite(coordinates[0])
            latitude = finite(coordinates[1])
    if latitude is None or longitude is None:
        return None
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        return None
    return round(latitude, 6), round(longitude, 6)


def _append_unique(values: list[Any], value: Any) -> None:
    if value in (None, ""):
        return
    if value not in values:
        values.append(value)


def public_asset_path(path: Path) -> str:
    """Return a repository-relative path suitable for the public JSON feed."""

    try:
        return path.resolve().relative_to(ROOT.resolve()).as_posix()
    except ValueError:
        # Test fixtures may live in a temporary directory. Keep their
        # provenance inspectable without leaking the machine's absolute path.
        return path.name


def load_station_catalog(
    flow_path: Path = FLOW_CATALOG,
    rain_path: Path = RAIN_CATALOG,
    *,
    include_external: bool = False,
    external_strict: bool = True,
    return_metadata: bool = False,
) -> list[dict[str, Any]] | tuple[list[dict[str, Any]], dict[str, Any]]:
    """Merge the G040 flow and rain inventories by network/code."""

    registry: dict[str, dict[str, Any]] = {}
    inputs = (
        (flow_path, "fluviometria"),
        (rain_path, "pluviometria"),
    )
    for path, catalog_kind in inputs:
        raw = json_load(path)
        features = raw.get("features")
        if not isinstance(features, list):
            raise ValueError(f"catálogo sem features: {path}")
        for feature in features:
            properties = feature.get("properties") if isinstance(feature, dict) else {}
            properties = properties if isinstance(properties, dict) else {}
            code = station_code(properties.get("codigo"))
            coordinates = valid_coordinates(
                properties,
                feature.get("geometry") if isinstance(feature, dict) else {},
            )
            if not code or coordinates is None:
                continue
            network = station_code(properties.get("rede")) or "ANA"
            key = f"{network}:{code}"
            item = registry.get(key)
            if item is None:
                item = {
                    "id": key,
                    "code": code,
                    "name": str(properties.get("nome") or f"Estação {code}").strip(),
                    "network": network,
                    "latitude": coordinates[0],
                    "longitude": coordinates[1],
                    "types": [],
                    "upgs": [],
                    "catalog_sources": [],
                    "drainage_area_km2": None,
                    "operating": None,
                    "source_networks": [network],
                    "source_roles": [
                        "inventário ANA/HidroWeb"
                        if network == "ANA"
                        else f"inventário {network}"
                    ],
                    "source_observations": [],
                }
                registry[key] = item
            name = str(properties.get("nome") or "").strip()
            if name and item["name"] == f"Estação {code}":
                item["name"] = name
            item["latitude"], item["longitude"] = coordinates
            _append_unique(item["types"], properties.get("tipo") or catalog_kind)
            _append_unique(item["upgs"], properties.get("upg"))
            _append_unique(item["catalog_sources"], public_asset_path(path))
            area = finite(properties.get("area_drenagem_km2"))
            if area is not None and item["drainage_area_km2"] is None:
                item["drainage_area_km2"] = round(area, 3)
            if properties.get("operando") not in (None, ""):
                item["operating"] = str(properties["operando"])
            if properties.get("situacao") not in (None, ""):
                item["operating"] = str(properties["situacao"])

    stations = list(registry.values())
    stations.sort(key=lambda item: (item["network"], item["name"].casefold(), item["code"]))
    for item in stations:
        item["type_label"] = " + ".join(item["types"])
        item["upg_label"] = " · ".join(item["upgs"]) or "UPG não informada"
    metadata = {
        "basin_mask": None,
        "sources": {},
        "complete": True,
        "message": "Catálogo base ANA/INMET carregado.",
    }
    if include_external:
        stations, metadata = augment_station_catalog(
            stations,
            strict=external_strict,
        )
    if return_metadata:
        return stations, metadata
    return stations


def _csv_timestamp(row: dict[str, Any]) -> datetime | None:
    raw = str(row.get("COD_SEQUENCIAL") or "").strip()
    try:
        local = datetime.strptime(raw, "%Y%m%d%H%M").replace(tzinfo=BRT)
    except ValueError:
        return None
    return local.astimezone(UTC)


def load_observed_rain(
    csv_path: Path = OBSERVED_CSV,
    *,
    now: datetime | None = None,
    hours: int = OBSERVED_HOURS,
) -> dict[str, dict[str, Any]]:
    """Read start-labelled hourly rain; only closed hours enter totals.

    The collector aligns ANA/CEMADEN and INMET to interval-start labels.
    A current-hour numeric value can be partial, including an observed zero.
    Retain that row for inspection, never count it as a completed hour.
    """

    now = (now or datetime.now(UTC)).astimezone(UTC)
    records: dict[str, list[tuple[datetime, float | None]]] = {
        code: [] for code in OBSERVED_COLUMNS
    }
    all_times: set[datetime] = set()
    if not csv_path.exists():
        return {
            code: {
                "state": "unavailable",
                "source": observed_rain_source(code),
                "unit": "mm",
                "timestamp_role": "interval_start",
                "rows": [],
                "available_points": 0,
                "expected_points": 0,
                "last_observed_at_utc": None,
                "observed_age_minutes": None,
                "last_closed_interval_end_utc": None,
                "closed_interval_age_minutes": None,
                "windows": _observed_window_stats(
                    [], latest_observed=None, windows=OBSERVED_WINDOW_HOURS
                ),
                "message": "Arquivo de chuva observada não publicado.",
            }
            for code in OBSERVED_COLUMNS
        }

    with csv_path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            timestamp = _csv_timestamp(row)
            if timestamp is None or timestamp > now:
                continue
            all_times.add(timestamp)
            for code, column in OBSERVED_COLUMNS.items():
                if column not in row:
                    continue
                raw_value = row.get(column)
                value = finite(raw_value) if raw_value not in (None, "") else None
                records[code].append((timestamp, value if value is None or value >= 0 else None))

    # A retained current-hour value must not become final just because the
    # clock advances. A capture after interval end confirms only that the
    # published hourly value was consulted after closure, not sensor coverage.
    provenance_cells: dict[str, Any] = {}
    try:
        metadata = json.loads(Path(str(csv_path) + ".provenance.json").read_text(encoding="utf-8"))
        if metadata.get("schema_version") == 1 and metadata.get("csv_sha256") == hashlib.sha256(csv_path.read_bytes()).hexdigest():
            candidate = metadata.get("cells")
            if isinstance(candidate, dict):
                provenance_cells = candidate
    except (OSError, ValueError, TypeError, AttributeError):
        pass

    window_start = now - timedelta(hours=hours)
    window = sorted(timestamp for timestamp in all_times if timestamp >= window_start)
    if len(window) > hours + 1:
        window = window[-(hours + 1) :]

    result: dict[str, dict[str, Any]] = {}
    for code, rows in records.items():
        values = {timestamp: value for timestamp, value in rows}
        captures = provenance_cells.get(OBSERVED_COLUMNS[code], {})
        if not isinstance(captures, dict):
            captures = {}
        captured = {
            timestamp: parse_iso(captures.get(timestamp.astimezone(BRT).strftime("%Y%m%d%H%M")), default_timezone=UTC)
            for timestamp, _value in rows
        }
        unconfirmed = {timestamp for timestamp, stamp in captured.items() if stamp is None or stamp > now}
        retained_partial = {
            timestamp for timestamp, stamp in captured.items()
            if stamp is not None and stamp < timestamp + timedelta(hours=1)
        }
        selected = [
            {
                "time": iso_utc(timestamp),
                "mm": values.get(timestamp),
                "interval_end_utc": iso_utc(timestamp + timedelta(hours=1)),
                "partial": timestamp + timedelta(hours=1) > now or timestamp in retained_partial,
                "confirmation": "unknown" if timestamp in unconfirmed else "captured_during_interval" if timestamp in retained_partial else "consulted_after_interval",
                "captured_at_utc": iso_utc(captured.get(timestamp)),
            }
            for timestamp in window
        ]
        known = [row["mm"] for row in selected if row["mm"] is not None]
        latest_observed = max(
            (timestamp for timestamp, value in rows if value is not None),
            default=None,
        )
        latest_closed = max(
            (
                timestamp
                for timestamp, value in rows
                if value is not None and timestamp + timedelta(hours=1) <= now and timestamp not in retained_partial
            ),
            default=None,
        )
        closed_end = latest_closed + timedelta(hours=1) if latest_closed else None
        result[code] = {
            "state": "available" if known else "unavailable",
            "source": observed_rain_source(code),
            "unit": "mm",
            "timestamp_role": "interval_start",
            "timezone": "America/Sao_Paulo",
            "rows": selected,
            "available_points": len(known),
            "expected_points": len(window),
            "last_observed_at_utc": iso_utc(latest_observed),
            "observed_age_minutes": round((now - latest_observed).total_seconds() / 60) if latest_observed else None,
            "last_closed_interval_end_utc": iso_utc(closed_end),
            "closed_interval_age_minutes": round((now - closed_end).total_seconds() / 60) if closed_end else None,
            "windows": _observed_window_stats(
                [(timestamp, None if timestamp in retained_partial else value) for timestamp, value in rows],
                latest_observed=latest_closed,
                windows=OBSERVED_WINDOW_HOURS,
                unconfirmed_times=unconfirmed,
            ),
            "message": (
                "Série observada com carimbo no início da hora. Valores consultados durante a hora permanecem parciais até nova consulta após o término e não entram nos acumulados. Sem proveniência da consulta, a cobertura não é marcada como confirmada; isso não comprova cobertura de todas as leituras sub-horárias."
                if known
                else "Não há série observada publicada para este código."
            ),
        }
    return result


def has_cemaden_rain_24h(station: dict[str, Any]) -> bool:
    """A CEMADEN 24 h total is an observation, not an hourly rain series."""
    return any(
        item.get("source") == "CEMADEN"
        and item.get("metric") == "chuva_acumulada_24h_mm"
        and item.get("source_status") in (0, "0")
        and (value := finite(item.get("value"))) is not None
        and value >= 0
        for item in station.get("source_observations", [])
        if isinstance(item, dict)
    )


def has_defesa_civil_rain_24h(station: dict[str, Any]) -> bool:
    """Recent, valid 24 h total from the Defesa Civil RS hydrometeorological network."""
    return any(
        item.get("source") == "Defesa Civil RS"
        and item.get("metric") == "chuva_acumulada_24h_mm"
        and item.get("source_status") in (0, "0")
        and (value := finite(item.get("value"))) is not None
        and value >= 0
        for item in station.get("source_observations", [])
        if isinstance(item, dict)
    )


def has_valid_source_observation(station: dict[str, Any]) -> bool:
    return any(
        item.get("source_status") in (0, "0")
        and (value := finite(item.get("value"))) is not None
        and (not str(item.get("metric") or "").startswith("chuva_acumulada_") or value >= 0)
        for item in station.get("source_observations", [])
        if isinstance(item, dict)
    )


def _observed_window_stats(
    rows: list[tuple[datetime, float | None]],
    *,
    latest_observed: datetime | None,
    windows: tuple[int, ...],
    unconfirmed_times: set[datetime] | None = None,
) -> dict[str, dict[str, Any]]:
    """Summarize closed hours, anchored on their latest interval-start label.

    The caller supplies the latest *closed* valid hour. Completeness refers
    to hourly values, not to availability of every sub-hour sensor reading.
    """

    if latest_observed is None:
        return {
            f"{hours}h": {
                "mm": None,
                "valid_points": 0,
                "expected_points": hours,
                "coverage_ratio": 0.0,
                "complete": False,
                "unconfirmed_points": 0,
                "start_utc": None,
                "end_utc": None,
            }
            for hours in windows
        }

    by_time = {timestamp: value for timestamp, value in rows}
    result: dict[str, dict[str, Any]] = {}
    for hours in windows:
        # Each row is one hourly accumulation. A 24 h window therefore has
        # exactly 24 hourly intervals (and a 72 h window exactly 72).
        start = latest_observed - timedelta(hours=max(0, hours - 1))
        expected_points = hours
        selected = [by_time.get(start + timedelta(hours=offset)) for offset in range(hours)]
        valid = [value for value in selected if value is not None]
        unconfirmed_count = sum(
            start + timedelta(hours=offset) in (unconfirmed_times or set()) and value is not None
            for offset, value in enumerate(selected)
        )
        coverage_ratio = len(valid) / expected_points
        result[f"{hours}h"] = {
            "mm": round(sum(valid), 3) if valid else None,
            "valid_points": len(valid),
            "expected_points": expected_points,
            "coverage_ratio": round(coverage_ratio, 4),
            "complete": len(valid) == expected_points and unconfirmed_count == 0,
            "unconfirmed_points": unconfirmed_count,
            # A collector row labelled 14:00 represents 14:00–15:00.
            "start_utc": iso_utc(start),
            "end_utc": iso_utc(latest_observed + timedelta(hours=1)),
        }
    return result


def _level_record(raw: dict[str, Any], code: str) -> dict[str, Any] | None:
    observed_at = parse_iso(
        raw.get("telemetria_ultima_em_utc")
        or raw.get("nivel_rio_agora_em_utc")
        or raw.get("telemetria_ultima_em")
        or raw.get("nivel_rio_agora_em"),
        default_timezone=BRT,
    )
    level = finite(
        raw.get("telemetria_ultima_nivel_cm", raw.get("nivel_rio_agora_cm"))
    )
    forecast = finite(
        raw.get("nivel_previsto_cm", raw.get("nivel_modelo_cm"))
    )
    forecast_at = parse_iso(
        raw.get("hora_alvo_utc")
        or raw.get("hora_alvo")
        or raw.get("nivel_previsto_em_utc")
        or raw.get("nivel_previsto_em"),
        default_timezone=BRT,
    )
    observed_series = _level_observed_series(raw)
    forecast_series = _level_forecast_series(raw)
    # Uma previsão de nível só é "prevista" enquanto o horário-alvo ainda
    # estiver à frente da última observação publicada. Horizontes vencidos
    # continuam no feed RNA original para auditoria, mas não entram no
    # snapshot atual nem no gráfico público como se fossem futuros.
    if observed_at is not None:
        forecast_series = [
            item
            for item in forecast_series
            if (target := parse_iso(item.get("time"), default_timezone=UTC)) is not None
            and target > observed_at
        ]
    top_forecast_current = (
        forecast is not None
        and forecast_at is not None
        and (observed_at is None or forecast_at > observed_at)
    )
    forecast_applicable = station_code(code) in RNA_LEVEL_STATIONS
    forecast_available = top_forecast_current or bool(forecast_series)
    if level is None and forecast is None and observed_at is None:
        return None
    return {
        "state": "available" if level is not None else "partial",
        "current_cm": level,
        "observed_at_utc": iso_utc(observed_at),
        "forecast_cm": forecast if top_forecast_current else None,
        "forecast_at_utc": iso_utc(forecast_at) if top_forecast_current else None,
        "forecast_applicable": forecast_applicable,
        "forecast_status": (
            "available"
            if forecast_available
            else "unavailable"
            if forecast_applicable
            else "not_applicable"
        ),
        "threshold_cm": finite(raw.get("bankfull_cm")),
        "unit": "cm",
        "series": observed_series,
        "forecasts": forecast_series,
        "source": f"feed ao vivo · estação {code}",
        "quality": raw.get("status_dados"),
        "message": str(raw.get("aviso") or raw.get("status_dados") or "").strip(),
    }


def _decorate_level_snapshot(
    level: dict[str, Any], *, now: datetime
) -> dict[str, Any]:
    """Add freshness and trend diagnostics without changing the source values."""

    observed_at = parse_iso(level.get("observed_at_utc"), default_timezone=UTC)
    age_minutes = None
    if observed_at is not None:
        age_minutes = round(max(0.0, (now - observed_at).total_seconds() / 60.0), 1)

    _expire_level_forecasts(level, now=now)
    _level_series_diagnostics(level)
    level["observed_age_minutes"] = age_minutes
    return level


def _expire_level_forecasts(level: dict[str, Any], *, now: datetime) -> None:
    """Remove forecasts whose target time is already in the past.

    ``_level_record`` only compares targets with the last reading. When a live
    feed stops, that reading stops too, and old targets would stay published as
    if they were still ahead.
    """

    def ahead(value: Any) -> bool:
        target = parse_iso(value, default_timezone=UTC)
        return target is not None and target > now

    if isinstance(level.get("forecasts"), list):
        level["forecasts"] = [
            item for item in level["forecasts"]
            if isinstance(item, dict) and ahead(item.get("time"))
        ]
    if level.get("forecast_at_utc") is not None and not ahead(level["forecast_at_utc"]):
        level["forecast_cm"] = level["forecast_at_utc"] = None
    if (
        level.get("forecast_status") == "available"
        and level.get("forecast_cm") is None
        and not level.get("forecasts")
    ):
        level["forecast_status"] = (
            "unavailable" if level.get("forecast_applicable") else "not_applicable"
        )


def _level_series_diagnostics(level: dict[str, Any]) -> None:
    """Count and derive trends only from usable stage measurements."""
    series = level.get("series") if isinstance(level.get("series"), list) else []
    parsed_series = []
    for item in series:
        if not isinstance(item, dict):
            continue
        timestamp = parse_iso(item.get("time"), default_timezone=UTC)
        value = finite(item.get("cm"))
        if timestamp is not None and value is not None and 0 <= value <= MAX_PLAUSIBLE_RIVER_LEVEL_CM:
            parsed_series.append((timestamp, value))
    trend = None
    current = finite(level.get("current_cm"))
    if len(parsed_series) >= 2 and current is not None and 0 <= current <= MAX_PLAUSIBLE_RIVER_LEVEL_CM:
        first_time, first_value = parsed_series[-2]
        last_time, last_value = parsed_series[-1]
        elapsed_hours = (last_time - first_time).total_seconds() / 3600.0
        if elapsed_hours > 0:
            trend = round((last_value - first_value) / elapsed_hours, 3)

    level["series_valid_points"] = len(parsed_series)
    level["trend_cm_per_hour"] = trend
    level["trend_label"] = (
        "subindo" if trend is not None and trend > 0.01
        else "descendo" if trend is not None and trend < -0.01
        else "estável" if trend is not None
        else None
    )


def _level_observed_series(
    raw: dict[str, Any], *, hours: int = LEVEL_OBSERVED_HOURS
) -> list[dict[str, Any]]:
    """Normalize the published ANA/SGB level series to the last 72 hours."""

    values: list[tuple[datetime, float]] = []
    for item in raw.get("serie_observada_ana") or []:
        if not isinstance(item, dict):
            continue
        timestamp = parse_iso(
            item.get("hora") or item.get("time") or item.get("timestamp"),
            default_timezone=BRT,
        )
        value = finite(item.get("nivel_cm", item.get("cm", item.get("value"))))
        if timestamp is None or value is None:
            continue
        values.append((timestamp, value))
    if not values:
        return []
    values.sort(key=lambda pair: pair[0])
    start = values[-1][0] - timedelta(hours=hours)
    return [
        {"time": iso_utc(timestamp), "cm": value}
        for timestamp, value in values
        if timestamp >= start
    ]


def _level_forecast_series(raw: dict[str, Any]) -> list[dict[str, Any]]:
    """Keep the live RNA level forecasts as separate, labelled points."""

    horizons = raw.get("horizontes")
    if not isinstance(horizons, dict):
        horizons = {}
    result: list[dict[str, Any]] = []
    for horizon_id, item in horizons.items():
        if not isinstance(item, dict):
            continue
        # Alguns robôs preservam o último valor numérico mesmo quando a rodada
        # corrente está explicitamente indisponível (por base atrasada ou inputs
        # incompletos). Esses números continuam úteis no feed original para
        # auditoria, mas não podem aparecer no mapa como previsão futura válida.
        status_text = str(item.get("status") or item.get("estado") or "").strip().casefold()
        if status_text and any(
            token in status_text
            for token in ("indispon", "incomplet", "sem previs", "aguardando", "falha")
        ):
            continue
        value = finite(item.get("nivel_previsto_cm", item.get("nivel_modelo_cm")))
        target = parse_iso(
            item.get("hora_alvo_utc")
            or item.get("hora_alvo")
            or item.get("hora_modelo_utc")
            or item.get("hora_modelo"),
            default_timezone=BRT,
        )
        if value is None or target is None:
            continue
        horizon_text = str(item.get("rotulo") or item.get("horizonte") or horizon_id)
        result.append(
            {
                "id": "rna_" + str(horizon_id),
                "label": LEVEL_FORECAST_LABELS.get(
                    str(horizon_id), "RNA " + horizon_text
                ),
                "horizon_h": finite(item.get("horizonte_h")),
                "time": iso_utc(target),
                "cm": value,
                "color": LEVEL_FORECAST_COLORS.get(str(horizon_id), "#64748b"),
                "model": item.get("modelo"),
                "source": "feed ao vivo · previsão experimental de nível",
            }
        )
    result.sort(key=lambda item: (item.get("time") or "", item.get("id") or ""))
    return result


def _unavailable_level(code: str) -> dict[str, Any]:
    return {
        "state": "unavailable",
        "current_cm": None,
        "observed_at_utc": None,
        "forecast_cm": None,
        "forecast_at_utc": None,
        "forecast_applicable": station_code(code) in RNA_LEVEL_STATIONS,
        "forecast_status": (
            "unavailable"
            if station_code(code) in RNA_LEVEL_STATIONS
            else "not_applicable"
        ),
        "threshold_cm": None,
        "unit": "cm",
        "series": [],
        "forecasts": [],
        "source": f"feed ao vivo · estação {code}",
        "quality": None,
        "message": "Telemetria de nível não publicada para esta estação.",
    }


def load_level_snapshots(paths: tuple[Path, ...] = LIVE_FEEDS) -> dict[str, dict[str, Any]]:
    """Extract the current level evidence already published by the live feeds."""

    result: dict[str, dict[str, Any]] = {}
    for path in paths:
        if not path.exists():
            continue
        try:
            raw = json_load(path)
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            continue
        top_code = station_code(raw.get("estacao"))
        if top_code:
            record = _level_record(raw, top_code)
            if record:
                result[top_code] = record
        for item in raw.get("estacoes_status") or []:
            if not isinstance(item, dict):
                continue
            code = station_code(item.get("estacao"))
            if not code:
                continue
            # Nível 0 é leitura válida: só a falta de valor passa para a última
            # hora do modelo, e o horário acompanha o valor escolhido.
            for prefix in ("ultima_leitura_bruta", "ultima_hora_modelo"):
                level = finite(item.get(prefix + "_nivel_cm"))
                if level is not None:
                    observed_at = parse_iso(item.get(prefix), default_timezone=BRT)
                    break
            else:
                continue
            result.setdefault(
                code,
                {
                    "state": "available",
                    "current_cm": level,
                    "observed_at_utc": iso_utc(observed_at),
                    "forecast_cm": None,
                    "forecast_at_utc": None,
                    "forecast_applicable": code in RNA_LEVEL_STATIONS,
                    "forecast_status": (
                        "unavailable" if code in RNA_LEVEL_STATIONS else "not_applicable"
                    ),
                    "threshold_cm": None,
                    "unit": "cm",
                    "series": [],
                    "forecasts": [],
                    "source": f"telemetria ANA/SGB · estação {code}",
                    "quality": item.get("qc_status"),
                    "message": item.get("fonte") or "Leitura de nível publicada.",
                },
            )
    return result



def normalize_level_measurement(level: dict[str, Any]) -> dict[str, Any]:
    """Separate river stage from values that are clearly another vertical datum."""

    # Apply the same scale gate to every plotted point, not just the card's
    # latest value. Preserve the original measurement rather than converting
    # an unknown vertical reference or replacing it with a fabricated zero.
    for key in ("series", "forecasts"):
        rows = level.get(key)
        if not isinstance(rows, list):
            continue
        normalized = []
        for row in rows:
            if isinstance(row, dict):
                value = finite(row.get("cm"))
                if value is not None and not 0 <= value <= MAX_PLAUSIBLE_RIVER_LEVEL_CM:
                    row = dict(row)
                    row.update(cm=None, raw_cm=value, quality="SUSPECT_SCALE",
                               measurement_classification="cota_or_incompatible_scale")
            normalized.append(row)
        level[key] = normalized
    predicted = finite(level.get("forecast_cm"))
    if predicted is not None and not 0 <= predicted <= MAX_PLAUSIBLE_RIVER_LEVEL_CM:
        level["raw_forecast_cm"] = predicted
        level["forecast_cm"] = None
        if not any(isinstance(row, dict) and finite(row.get("cm")) is not None
                   for row in level.get("forecasts") or []):
            level["forecast_status"] = "unavailable" if level.get("forecast_applicable") else "not_applicable"
    _level_series_diagnostics(level)
    raw = finite(level.get("current_cm"))
    if raw is None:
        level.setdefault("measurement_classification", "unavailable")
        return level
    if 0 <= raw <= MAX_PLAUSIBLE_RIVER_LEVEL_CM:
        level["measurement_classification"] = "river_stage"
        return level

    level["raw_current_cm"] = raw
    level["current_cm"] = None
    level["state"] = "suspect_scale"
    level["measurement_classification"] = "cota_or_incompatible_scale"
    level["quality"] = "SUSPECT_SCALE"
    level["message"] = (
        f"Valor bruto {raw / 100:.2f} m preservado para auditoria, "
        "mas excluído do nível hidrométrico por escala/cota incompatível."
    )
    return level

def build_open_meteo_url(stations: list[dict[str, Any]]) -> str:
    params = {
        "latitude": ",".join(str(item["latitude"]) for item in stations),
        "longitude": ",".join(str(item["longitude"]) for item in stations),
        "models": ",".join(spec["id"] for spec in MODEL_SPECS),
        "hourly": ",".join(FORECAST_VARIABLES),
        "forecast_days": str(FORECAST_DAYS),
        "timezone": "UTC",
    }
    return "https://api.open-meteo.com/v1/forecast?" + urlencode(params)


def _coordinate_key(station: dict[str, Any]) -> tuple[float, float]:
    return (round(float(station["latitude"]), 6), round(float(station["longitude"]), 6))


def _unique_forecast_locations(stations: list[dict[str, Any]]) -> list[dict[str, float]]:
    locations: dict[tuple[float, float], dict[str, float]] = {}
    for station in stations:
        key = _coordinate_key(station)
        locations.setdefault(
            key,
            {"latitude": key[0], "longitude": key[1]},
        )
    return list(locations.values())


def _daily_limit_reached(exc: Any) -> bool:
    try:
        return "daily" in exc.read().decode("utf-8", "replace").lower()
    except Exception:
        return False


def fetch_json(url: str, *, attempts: int = 4, timeout: int = 20) -> Any:
    last_error: Exception | None = None
    for attempt in range(attempts):
        try:
            request = Request(url, headers={"User-Agent": "PREVINE-basin-stations/1.0"})
            with urlopen(request, timeout=timeout) as response:
                return json.load(response)
        except Exception as exc:  # pragma: no cover - network dependent
            last_error = exc
            if getattr(exc, "code", None) == 429 and _daily_limit_reached(exc):
                # A cota diária só volta no dia seguinte: insistir não adianta.
                raise RuntimeError(f"Open-Meteo: cota diária esgotada ({exc})") from exc
            if attempt + 1 < attempts:
                delay = float(2 ** attempt)
                retry_after = getattr(getattr(exc, "headers", None), "get", lambda *_: None)(
                    "Retry-After"
                )
                try:
                    if retry_after:
                        delay = max(delay, float(retry_after))
                except (TypeError, ValueError):
                    pass
                if "429" in str(exc):
                    # Open-Meteo can rate-limit a GitHub runner between large
                    # multi-location requests. Give the provider time to
                    # release the window before abandoning the whole batch.
                    delay = max(delay, 30.0 * (attempt + 1))
                delay = min(delay, 45.0)
                time.sleep(delay)
    raise RuntimeError(f"Open-Meteo indisponível: {last_error}")


def _sample_indices(times: list[Any], step_hours: int) -> list[int]:
    if not times:
        return []
    indices = list(range(0, len(times), step_hours))
    if indices[-1] != len(times) - 1:
        indices.append(len(times) - 1)
    return indices


# Alguns modelos (ex.: ECMWF IFS via Open-Meteo) devolvem chuva horária levemente
# negativa (-0,09 mm) por arredondamento numérico. Chuva não é negativa: resíduo
# pequeno vira 0; valor muito negativo é tratado como dado inválido (None).
NEGATIVE_PRECIPITATION_TOLERANCE_MM = 0.5


def _precipitation_value(value: Any) -> float | None:
    number = finite(value)
    if number is None or number >= 0:
        return number
    return 0.0 if number >= -NEGATIVE_PRECIPITATION_TOLERANCE_MM else None


def _forward_window_sums(
    values: list[Any], indices: list[int], window_hours: int
) -> list[float | None]:
    """Sum complete hourly precipitation windows after each sampled time.

    Open-Meteo's precipitation value at timestamp ``t`` is the preceding
    hour. Starting at ``t + 1`` keeps a forward window from accidentally
    including an hour that has already ended at the sampled timestamp.
    Missing or incomplete windows remain unavailable instead of becoming zero.
    """

    result: list[float | None] = []
    for index in indices:
        window = values[index + 1 : index + 1 + window_hours]
        if len(window) != window_hours:
            result.append(None)
            continue
        numeric = [_precipitation_value(value) for value in window]
        result.append(round(sum(numeric), 3) if all(value is not None for value in numeric) else None)
    return result


def extract_forecast_payload(
    payload: dict[str, Any],
    *,
    step_hours: int = FORECAST_STEP_HOURS,
    fetched_at_utc: str | None = None,
) -> dict[str, Any]:
    hourly = payload.get("hourly") if isinstance(payload, dict) else None
    if not isinstance(hourly, dict):
        return {
            "state": "unavailable",
            "times": [],
            "models": {},
            "fetched_at_utc": fetched_at_utc,
            "message": "Resposta sem bloco hourly.",
        }
    raw_times = hourly.get("time") or []
    indices = _sample_indices(list(raw_times), step_hours)
    times = []
    for index in indices:
        parsed = parse_iso(raw_times[index], default_timezone=UTC)
        if parsed is not None:
            times.append(iso_utc(parsed))

    models: dict[str, dict[str, Any]] = {}
    for spec in MODEL_SPECS:
        model_id = spec["id"]
        model_payload: dict[str, Any] = {}
        for variable in FORECAST_VARIABLES:
            values = hourly.get(f"{variable}_{model_id}") or []
            clean = _precipitation_value if variable == "precipitation" else finite
            model_payload[variable] = [
                clean(values[index]) if index < len(values) else None
                for index in indices
            ]
        precipitation_values = hourly.get(f"precipitation_{model_id}") or []
        model_payload["precipitation_windows"] = {
            f"{hours}h": _forward_window_sums(precipitation_values, indices, hours)
            for hours in PRECIPITATION_WINDOW_HOURS
        }
        if any(
            any(value is not None for value in model_payload[variable])
            for variable in FORECAST_VARIABLES
        ):
            models[model_id] = model_payload
    if not times or not models:
        return {
            "state": "unavailable",
            "times": [],
            "models": {},
            "fetched_at_utc": fetched_at_utc,
            "message": "Nenhum modelo retornou série utilizável.",
        }
    return {
        "state": "available",
        "times": times,
        "models": models,
        "fetched_at_utc": fetched_at_utc,
        "source_metadata": {
            key: payload[key]
            for key in ("timezone", "timezone_abbreviation", "utc_offset_seconds", "generationtime_ms")
            if key in payload
        },
        "model_run_at_utc": None,
        "message": "Previsão horária amostrada para leitura comparativa.",
    }


def _unavailable_forecast(message: str) -> dict[str, Any]:
    return {
        "state": "unavailable",
        "times": [],
        "models": {},
        "fetched_at_utc": None,
        "source_metadata": {},
        "model_run_at_utc": None,
        "message": message,
    }


def _next_cycle(now: datetime) -> datetime:
    current = now.astimezone(UTC)
    candidate = current.replace(second=0, microsecond=0)
    remainder = candidate.minute % REFRESH_INTERVAL_MINUTES
    if remainder or candidate <= current:
        candidate += timedelta(minutes=REFRESH_INTERVAL_MINUTES - remainder)
    return candidate


def _metric_coverage(stations: list[dict[str, Any]]) -> dict[str, Any]:
    """Count real values by metric, model and station for the public contract."""

    coverage: dict[str, Any] = {}
    for variable in FORECAST_VARIABLES:
        by_model: dict[str, Any] = {}
        for spec in MODEL_SPECS:
            model_id = spec["id"]
            station_count = 0
            valid_points = 0
            total_points = 0
            for station in stations:
                forecast = station.get("forecast") or {}
                model = (forecast.get("models") or {}).get(model_id) or {}
                values = model.get(variable)
                if not isinstance(values, list):
                    continue
                total_points += len(values)
                valid = sum(finite(value) is not None for value in values)
                valid_points += valid
                if valid:
                    station_count += 1
            by_model[model_id] = {
                "station_count": station_count,
                "valid_points": valid_points,
                "total_points": total_points,
                "coverage_ratio": round(valid_points / total_points, 4)
                if total_points
                else 0.0,
            }
        coverage[variable] = {"models": by_model}
    return coverage


def _coordinate_coverage(stations: list[dict[str, Any]]) -> dict[str, int]:
    groups: dict[tuple[float, float], int] = {}
    for station in stations:
        key = _coordinate_key(station)
        groups[key] = groups.get(key, 0) + 1
    duplicated = [count for count in groups.values() if count > 1]
    return {
        "unique_location_count": len(groups),
        "duplicate_location_group_count": len(duplicated),
        "stations_in_duplicate_locations": sum(duplicated),
    }


def fetch_forecast_batch(
    locations: list[dict[str, float]],
    *,
    fetcher=fetch_json,
    fetched_at_utc: str | None = None,
    depth: int = 0,
) -> dict[tuple[float, float], dict[str, Any]]:
    """Recover healthy coordinates when a large multi-location request fails.

    A 400/timeout or malformed batch must not hide every valid location.
    Rate limits (429) are not retried by splitting: that would amplify load.
    Invalid/missing replies are kept explicitly unavailable, never zero-filled.
    """
    if not locations:
        return {}
    try:
        response = fetcher(build_open_meteo_url(locations))
        payloads = response if isinstance(response, list) else [response]
        if len(payloads) != len(locations):
            raise ValueError(
                f"Open-Meteo retornou {len(payloads)} locais para {len(locations)} pedidos"
            )
        return {
            _coordinate_key(location): extract_forecast_payload(
                payload, fetched_at_utc=fetched_at_utc
            )
            for location, payload in zip(locations, payloads)
        }
    except Exception as exc:
        if len(locations) > 12 and depth < 3 and "429" not in str(exc):
            midpoint = len(locations) // 2
            left = fetch_forecast_batch(
                locations[:midpoint], fetcher=fetcher,
                fetched_at_utc=fetched_at_utc, depth=depth + 1,
            )
            right = fetch_forecast_batch(
                locations[midpoint:], fetcher=fetcher,
                fetched_at_utc=fetched_at_utc, depth=depth + 1,
            )
            return {**left, **right}
        return {
            _coordinate_key(location): _unavailable_forecast(
                f"Rodada não disponível para este lote: {exc}"
            )
            for location in locations
        }


def _has_current_observation(station: dict[str, Any]) -> bool:
    level = station.get("level") or {}
    return (
        (level.get("state") in {"available", "partial"} and finite(level.get("current_cm")) is not None)
        or (station.get("observed_rain") or {}).get("state") == "available"
        or has_valid_source_observation(station)
    )


def prepare_publishable_feed(feed: dict[str, Any]) -> None:
    """Publish valid partial coverage, without turning missing data into forecasts.

    The legacy complete-only validator remains available for strict QA. The
    public operational feed needs honest DEGRADED snapshots whenever one
    provider/batch fails, rather than freezing all telemetry and all stations.
    """
    stations = feed.get("stations") or []
    if not stations:
        raise RuntimeError("Catálogo vazio; snapshot anterior preservado.")
    generated_at = parse_iso(feed.get("generated_at_utc"), default_timezone=UTC)
    valid_count = 0
    for station in stations:
        forecast = station.get("forecast") or {}
        if forecast.get("state") != "available":
            continue
        times = forecast.get("times") or []
        future_index = next(
            (i for i, raw in enumerate(times)
             if (dt := parse_iso(raw, default_timezone=UTC)) is not None
             and generated_at is not None and dt >= generated_at),
            None,
        )
        models = forecast.get("models") or {}
        good_models = 0
        if future_index is not None:
            for spec in MODEL_SPECS:
                model = models.get(spec["id"]) or {}
                required_series_ok = all(
                    isinstance(model.get(variable), list)
                    and len(model[variable]) == len(times)
                    and any(finite(v) is not None for v in model[variable])
                    for variable in REQUIRED_FORECAST_VARIABLES
                )
                windows = model.get("precipitation_windows") or {}
                windows_ok = all(
                    isinstance(windows.get(f"{h}h"), list)
                    and len(windows[f"{h}h"]) == len(times)
                    and finite(windows[f"{h}h"][future_index]) is not None
                    for h in PRECIPITATION_WINDOW_HOURS
                )
                if required_series_ok and windows_ok:
                    good_models += 1
        if good_models < MIN_PRECIPITATION_WINDOW_MODELS:
            station["forecast"] = _unavailable_forecast(
                "Menos de três modelos com séries e janelas futuras válidas nesta rodada."
            )
        else:
            valid_count += 1

    # Sem nenhuma previsão válida (cota do Open-Meteo esgotada, por exemplo), nível e
    # chuva observada continuam saindo e a previsão fica indisponível. Só se não houver
    # nem previsão nem observação o snapshot anterior é preservado.
    if valid_count == 0 and not any(_has_current_observation(station) for station in stations):
        raise RuntimeError(
            "Nenhuma estação com três modelos válidos nem observação; snapshot anterior preservado."
        )

    scope = feed.setdefault("scope", {})
    scope["forecast_station_count"] = valid_count
    coverage = feed.setdefault("coverage", {})
    coverage["forecast_missing_station_count"] = len(stations) - valid_count
    strict_complete = valid_count == len(stations)
    if strict_complete:
        try:
            validate_complete_feed(feed)
        except RuntimeError:
            strict_complete = False
    coverage["forecast_complete"] = strict_complete
    coverage["message"] = (
        "Cobertura completa e validada da rodada meteorológica."
        if strict_complete else
        "Previsão de chuva indisponível nesta rodada; nível e chuva observada seguem atualizados."
        if valid_count == 0 else
        f"Cobertura degradada: {valid_count}/{len(stations)} estações com "
        "três modelos válidos. Estações sem previsão permanecem indisponíveis."
    )
    feed["status"] = "RESEARCH_SCREENING" if strict_complete else "RESEARCH_SCREENING_DEGRADED"
    feed["metric_coverage"] = _metric_coverage(stations)


# A reconstrução após um push rejeitado (o nível ao vivo muda a cada ~5 min)
# reaproveita a previsão meteorológica baixada na mesma rodada, em vez de
# consultar de novo centenas de coordenadas. Observação e nível são sempre
# relidos; o carimbo fetched_at_utc de cada previsão continua o original.
FORECAST_CACHE_MAX_MINUTES = 20
# Entre rodadas: os modelos globais saem de hora em hora (ou de 6 em 6 h), mas o
# robô roda a cada ~5 min. Rebaixar ~450 coordenadas a cada ciclo estoura o limite
# do Open-Meteo (429) e a rodada inteira falhava, congelando também observação e
# nível. A previsão já publicada é reaproveitada enquanto tiver menos de
# FORECAST_REFRESH_MINUTES; se a nova consulta falhar, a última previsão válida
# segue publicada (com o seu fetched_at_utc original) por até
# FORECAST_FALLBACK_MAX_MINUTES.
#
# Cota gratuita do Open-Meteo: por dia e por IP, dividida com os outros robôs do
# mesmo computador. Em 23/12/2026, com atualização de hora em hora, ela acabou
# depois de cinco rodadas completas e parte da sexta (~06h45 UTC), e derrubou
# também a meteorologia de Muçum e Santa Tereza. Seis horas = quatro rodadas por dia.
FORECAST_REFRESH_MINUTES = 360
FORECAST_FALLBACK_MAX_MINUTES = 720


def load_forecast_cache(
    path: Path | None, *, now: datetime
) -> dict[tuple[float, float], dict[str, Any]]:
    if path is None or not path.is_file():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    saved = parse_iso(raw.get("saved_at_utc")) if isinstance(raw, dict) else None
    if saved is None or (now - saved).total_seconds() > FORECAST_CACHE_MAX_MINUTES * 60 or saved > now + timedelta(minutes=1):
        return {}
    cache: dict[tuple[float, float], dict[str, Any]] = {}
    for item in raw.get("forecasts") or []:
        if not isinstance(item, dict) or not isinstance(item.get("forecast"), dict):
            continue
        if item["forecast"].get("state") != "available":
            continue
        # saved_at_utc é renovado a cada rodada; quem diz a idade da previsão é o
        # fetched_at_utc dela. Sem esta conferência, um robô que roda a cada ~5 min
        # regravava o cache antes de ele vencer e nunca mais consultava o Open-Meteo.
        age = _forecast_age_minutes(item["forecast"], now)
        if age is None or age < -1 or age >= FORECAST_REFRESH_MINUTES:
            continue
        try:
            key = (round(float(item["latitude"]), 6), round(float(item["longitude"]), 6))
        except (KeyError, TypeError, ValueError):
            continue
        cache[key] = item["forecast"]
    return cache


def load_previous_forecasts(
    path: Path | None, *, now: datetime
) -> dict[tuple[float, float], dict[str, Any]]:
    """Previsões válidas do feed publicado, com até FORECAST_FALLBACK_MAX_MINUTES."""
    if path is None or not path.is_file():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    previous: dict[tuple[float, float], dict[str, Any]] = {}
    for station in (raw.get("stations") or []) if isinstance(raw, dict) else []:
        forecast = station.get("forecast") if isinstance(station, dict) else None
        if not isinstance(forecast, dict) or forecast.get("state") != "available":
            continue
        fetched = parse_iso(forecast.get("fetched_at_utc"), default_timezone=UTC)
        if fetched is None or fetched > now + timedelta(minutes=1):
            continue
        if (now - fetched).total_seconds() > FORECAST_FALLBACK_MAX_MINUTES * 60:
            continue
        try:
            key = _coordinate_key(station)
        except (KeyError, TypeError, ValueError):
            continue
        previous.setdefault(key, forecast)
    return previous


def _forecast_age_minutes(forecast: dict[str, Any], now: datetime) -> float | None:
    fetched = parse_iso(forecast.get("fetched_at_utc"), default_timezone=UTC)
    return None if fetched is None else (now - fetched).total_seconds() / 60


def save_forecast_cache(path: Path, feed: dict[str, Any], *, now: datetime) -> None:
    seen: set[tuple[float, float]] = set()
    forecasts = []
    for station in feed.get("stations") or []:
        forecast = station.get("forecast")
        if not isinstance(forecast, dict) or forecast.get("state") != "available":
            continue
        key = _coordinate_key(station)
        if key in seen:
            continue
        seen.add(key)
        forecasts.append({"latitude": key[0], "longitude": key[1], "forecast": forecast})
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"saved_at_utc": iso_utc(now), "forecasts": forecasts}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )


def build_feed(
    *,
    now: datetime | None = None,
    flow_catalog: Path = FLOW_CATALOG,
    rain_catalog: Path = RAIN_CATALOG,
    observed_csv: Path = OBSERVED_CSV,
    live_feeds: tuple[Path, ...] = LIVE_FEEDS,
    fetcher=fetch_json,
    batch_size: int = BATCH_SIZE,
    include_external: bool = False,
    forecast_cache: dict[tuple[float, float], dict[str, Any]] | None = None,
    previous_forecasts: dict[tuple[float, float], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    now = (now or datetime.now(UTC)).astimezone(UTC)
    forecast_cache = forecast_cache or {}
    previous_forecasts = previous_forecasts or {}
    stations, catalog_metadata = load_station_catalog(
        flow_catalog,
        rain_catalog,
        include_external=include_external,
        # O catálogo SGB/CEMADEN é complementar. Uma indisponibilidade
        # transitória dele deve ficar registrada em catalog.sources, mas não
        # pode congelar toda a rodada meteorológica nem o nível já publicado.
        external_strict=False if include_external else True,
        return_metadata=True,
    )
    observed = load_observed_rain(observed_csv, now=now)
    levels = load_level_snapshots(live_feeds)

    for item in stations:
        item["observed_rain"] = observed.get(
            item["code"],
            {
                "state": "unavailable",
                "source": "chuva horária sem coluna associada · assets/data/chuvas_horarias.csv",
                "unit": "mm",
                "timestamp_role": "interval_start",
                "rows": [],
                "available_points": 0,
                "expected_points": 0,
                "last_observed_at_utc": None,
                "observed_age_minutes": None,
                "last_closed_interval_end_utc": None,
                "closed_interval_age_minutes": None,
                "windows": _observed_window_stats(
                    [], latest_observed=None, windows=OBSERVED_WINDOW_HOURS
                ),
                "message": "Não há coluna observada publicada para esta estação.",
            },
        )
        item["level"] = normalize_level_measurement(
            _decorate_level_snapshot(
                levels.get(item["code"], _unavailable_level(item["code"])),
                now=now,
            )
        )
        item["forecast"] = _unavailable_forecast("Aguardando a rodada meteorológica.")

    forecasts_by_coordinate: dict[tuple[float, float], dict[str, Any]] = {}
    forecast_locations = []
    all_forecast_locations = _unique_forecast_locations(stations)
    reused_previous = 0
    for location in all_forecast_locations:
        key = _coordinate_key(location)
        cached = forecast_cache.get(key)
        previous = previous_forecasts.get(key)
        previous_age = _forecast_age_minutes(previous, now) if previous is not None else None
        if cached is not None:
            forecasts_by_coordinate[key] = cached
        elif previous_age is not None and previous_age < FORECAST_REFRESH_MINUTES:
            forecasts_by_coordinate[key] = previous
            reused_previous += 1
        else:
            forecast_locations.append(location)
    rate_limited = False
    for start in range(0, len(forecast_locations), batch_size):
        batch = forecast_locations[start : start + batch_size]
        if rate_limited:
            # Depois de um 429, insistir só prolonga o bloqueio e atrasa a rodada.
            forecasts_by_coordinate.update({
                _coordinate_key(location): _unavailable_forecast(
                    "Open-Meteo limitou as consultas nesta rodada (429)."
                )
                for location in batch
            })
            continue
        result = fetch_forecast_batch(batch, fetcher=fetcher, fetched_at_utc=iso_utc(now))
        forecasts_by_coordinate.update(result)
        if result and all(
            item.get("state") != "available" and "429" in str(item.get("message") or "")
            for item in result.values()
        ):
            rate_limited = True
            continue
        if start + batch_size < len(forecast_locations):
            # Avoid bursting the public endpoint when the catalog is large.
            time.sleep(BATCH_PAUSE_SECONDS)
    fallback_previous = 0
    for location in forecast_locations:
        key = _coordinate_key(location)
        fresh = forecasts_by_coordinate.get(key)
        if (fresh is None or fresh.get("state") != "available") and key in previous_forecasts:
            forecasts_by_coordinate[key] = previous_forecasts[key]
            fallback_previous += 1

    for item in stations:
        item["forecast"] = forecasts_by_coordinate.get(
            _coordinate_key(item),
            _unavailable_forecast("A coordenada não retornou previsão nesta rodada."),
        )

    available_forecasts = sum(item["forecast"]["state"] == "available" for item in stations)
    available_hourly_observations = sum(item["observed_rain"]["state"] == "available" for item in stations)
    available_cemaden_24h = sum(has_cemaden_rain_24h(item) for item in stations)
    available_defesa_civil_24h = sum(has_defesa_civil_rain_24h(item) for item in stations)
    available_observations = sum(
        item["observed_rain"]["state"] == "available"
        or has_cemaden_rain_24h(item)
        or has_defesa_civil_rain_24h(item)
        for item in stations
    )
    available_levels = sum(
        item["level"]["state"] in {"available", "partial"}
        and finite(item["level"].get("current_cm")) is not None for item in stations
    )
    available_cemaden_hydro = sum(
        any(
            source.get("source") == "CEMADEN"
            and source.get("metric") == "nivel_cemaden"
            and source.get("source_status") in (0, "0")
            and finite(source.get("value")) is not None
            for source in item.get("source_observations", [])
            if isinstance(source, dict)
        )
        for item in stations
    )
    available_source_observation_stations = sum(
        has_valid_source_observation(item) for item in stations
    )
    available_any_observed = sum(
        item["observed_rain"]["state"] == "available"
        or (item["level"]["state"] in {"available", "partial"}
            and finite(item["level"].get("current_cm")) is not None)
        or has_valid_source_observation(item)
        for item in stations
    )
    rain_ages = [
        finite(item["observed_rain"].get("closed_interval_age_minutes"))
        for item in stations
        if item["observed_rain"]["state"] == "available"
    ]
    rain_ages = [value for value in rain_ages if value is not None]
    level_ages = [
        finite(item["level"].get("observed_age_minutes"))
        for item in stations
        if item["level"]["state"] in {"available", "partial"}
    ]
    level_ages = [value for value in level_ages if value is not None]
    complete_forecast = available_forecasts == len(stations)
    return {
        "schema_version": 1,
        "feed_type": "basin_station_multi_model_forecast",
        "status": "RESEARCH_SCREENING" if complete_forecast else "RESEARCH_SCREENING_DEGRADED",
        "research_only": True,
        "official_alert": False,
        "generated_at_utc": iso_utc(now),
        "next_cycle_utc": iso_utc(_next_cycle(now)),
        "refresh_contract": {
            "scheduled_every_minutes": 5,
            "next_cycle_is_nominal": True,
            "mode": "chained_repository_dispatch",
            "nominal_cycle_from_job_start_minutes": 5,
            "bootstrap_cron_minute": 31,
            "schedule_note": (
                "Meta nominal de cinco minutos, encadeada desde o início de cada rodada; "
                "next_cycle_utc é referência nominal, não hora garantida. Filas, duração "
                "da consulta, testes e indisponibilidade das fontes podem causar atraso."
            ),
        },
        "scope": {
            "basin": "Taquari–Antas · G040",
            "station_count": len(stations),
            "forecast_location_count": len(all_forecast_locations),
            "forecast_cache_location_count": len(all_forecast_locations) - len(forecast_locations),
            "forecast_reused_previous_location_count": reused_previous,
            "forecast_fallback_previous_location_count": fallback_previous,
            "forecast_rate_limited": rate_limited,
            "forecast_station_count": available_forecasts,
            "observed_rain_station_count": available_observations,
            "observed_rain_hourly_station_count": available_hourly_observations,
            "observed_rain_cemaden_24h_station_count": available_cemaden_24h,
            "observed_rain_defesa_civil_24h_station_count": available_defesa_civil_24h,
            "level_station_count": available_levels,
            "cemaden_hydro_station_count": available_cemaden_hydro,
            "source_observation_station_count": available_source_observation_stations,
            "observed_any_station_count": available_any_observed,
            **_coordinate_coverage(stations),
            "catalogs": [
                "assets/data/estudo_bacia_taquari_antas/postos_g040.geojson",
                "assets/data/estudo_bacia_taquari_antas/pluviometria_g040.geojson",
                "assets/data/estudo_bacia_taquari_antas/ugs_g040.geojson",
                "https://resources.cemaden.gov.br/dados/311_24.json",
                "https://resources.cemaden.gov.br/dados/327mi_24.json",
                "https://sace.sgb.gov.br/estacoes_mapa.php?bacia=taquari",
                "https://redehidrometeorologica.defesacivil.rs.gov.br/graphql",
            ],
        },
        "catalog": catalog_metadata,
        "source_counts": {
            network: sum(
                network in (station.get("source_networks") or [])
                for station in stations
            )
            for network in ("ANA/HidroWeb", "INMET", "CEMADEN", "SGB/SACE", "Defesa Civil RS")
        },
        "coverage": {
            "forecast_complete": complete_forecast,
            "forecast_missing_station_count": len(stations) - available_forecasts,
            "message": (
                "Cobertura completa da rodada meteorológica."
                if complete_forecast
                else "Cobertura parcial: estações sem resposta permanecem como indisponíveis."
            ),
        },
        "freshness": {
            "hourly_rain_max_age_minutes": max(rain_ages) if rain_ages else None,
            "hourly_rain_over_60min_count": sum(value > 60 for value in rain_ages),
            "hourly_rain_age_count": len(rain_ages),
            "level_max_age_minutes": max(level_ages) if level_ages else None,
            "level_over_60min_count": sum(value > 60 for value in level_ages),
            "level_age_count": len(level_ages),
            "note": (
                "Na chuva horária, idade do término do último intervalo encerrado no calendário; "
                "isso não comprova leitura individual recente nem cobertura sub-horária. "
                "A proveniência da consulta condiciona a confirmação da janela. O nível usa o "
                "horário individual publicado. CEMADEN 24h mantém a hora do painel separada."
            ),
        },
        "models": list(MODEL_SPECS),
        "metric_coverage": _metric_coverage(stations),
        "metrics": [
            {"id": "precipitation", "label": "Chuva", "unit": "mm", "source_state": "forecast", "sampling": "ponto horário do modelo exibido a cada 3 h; acumulados de 3 h, 6 h, 12 h, 24 h, 48 h e 72 h somente com série horária completa"},
            {"id": "level_cm", "label": "Nível", "unit": "cm", "source_state": "observed_and_experimental_forecast", "sampling": "observação publicada em até 72 h; previsão RNA por horizonte"},
            {"id": "temperature_2m", "label": "Temperatura", "unit": "°C", "source_state": "forecast"},
            {"id": "relative_humidity_2m", "label": "Umidade relativa", "unit": "%", "source_state": "forecast"},
            {"id": "pressure_msl", "label": "Pressão ao nível do mar", "unit": "hPa", "source_state": "forecast"},
            {"id": "wind_speed_10m", "label": "Vento", "unit": "km/h", "source_state": "forecast"},
            {"id": "wind_gusts_10m", "label": "Rajada", "unit": "km/h", "source_state": "forecast"},
            {"id": "cloud_cover", "label": "Nuvens", "unit": "%", "source_state": "forecast"},
            {"id": "precipitation_probability", "label": "Probabilidade de chuva", "unit": "%", "source_state": "forecast"},
            {"id": "soil_moisture_0_to_7cm", "label": "Umidade do solo", "unit": "m³/m³", "source_state": "forecast"},
        ],
        "provenance": {
            "forecast_provider": "Open-Meteo · saída individual de cinco famílias de modelos",
            "forecast_source": "https://api.open-meteo.com/v1/forecast",
            "observed_rain_source": "assets/data/chuvas_horarias.csv",
            "level_sources": [
                "previsao_ao_vivo.json",
                "previsao_ao_vivo_mucum.json",
            ],
            "message": (
                "Previsão meteorológica e telemetria de pesquisa. "
                "Não é alerta oficial, ordem de evacuação ou confirmação de inundação."
            ),
        },
        "stations": stations,
    }


def validate_complete_feed(feed: dict[str, Any]) -> None:
    """Reject partial forecast runs so they cannot replace a complete snapshot."""

    scope = feed.get("scope") or {}
    station_count = int(scope.get("station_count") or 0)
    forecast_count = int(scope.get("forecast_station_count") or 0)
    if station_count and forecast_count != station_count:
        raise RuntimeError(
            f"Rodada incompleta: {forecast_count}/{station_count} estações com previsão; "
            "o snapshot anterior deve ser preservado."
        )

    expected_models = {spec["id"] for spec in MODEL_SPECS}
    generated_at = parse_iso(feed.get("generated_at_utc"), default_timezone=UTC)
    for station in feed.get("stations") or []:
        station_id = station.get("id") or station.get("code") or "estação"
        forecast = station.get("forecast") or {}
        if forecast.get("state") != "available":
            raise RuntimeError(f"Previsão indisponível para {station_id}.")
        times = forecast.get("times") or []
        models = forecast.get("models") or {}
        missing_models = expected_models.difference(models)
        if missing_models:
            raise RuntimeError(
                f"Modelos ausentes para {station_id}: {', '.join(sorted(missing_models))}."
            )
        for model_id in expected_models:
            model = models[model_id]
            for variable in REQUIRED_FORECAST_VARIABLES:
                values = model.get(variable)
                if not isinstance(values, list) or len(values) != len(times):
                    raise RuntimeError(
                        f"Série inválida {station_id}/{model_id}/{variable}: "
                        f"{len(values) if isinstance(values, list) else 'sem série'} "
                        f"pontos para {len(times)} horários."
                    )
                if not any(finite(value) is not None for value in values):
                    raise RuntimeError(
                        f"Série vazia {station_id}/{model_id}/{variable}."
                    )

        # The public dashboard exposes forward accumulated windows through 72 h.
        # Do not publish a new snapshot if the first future timestamp cannot
        # support those cards with at least three independent model families.
        if generated_at is not None:
            future_index = next(
                (
                    index
                    for index, raw_time in enumerate(times)
                    if (parsed := parse_iso(raw_time, default_timezone=UTC)) is not None
                    and parsed >= generated_at
                ),
                None,
            )
            if future_index is None:
                raise RuntimeError(
                    f"Rodada sem horário futuro para {station_id}; "
                    "o snapshot anterior deve ser preservado."
                )
            for hours in PRECIPITATION_WINDOW_HOURS:
                valid_models = 0
                for model_id in expected_models:
                    windows = models[model_id].get("precipitation_windows")
                    series = (
                        windows.get(f"{hours}h")
                        if isinstance(windows, dict)
                        else None
                    )
                    if not isinstance(series, list) or len(series) != len(times):
                        raise RuntimeError(
                            f"Janela {hours} h inválida para "
                            f"{station_id}/{model_id}."
                        )
                    if finite(series[future_index]) is not None:
                        valid_models += 1
                required = min(
                    MIN_PRECIPITATION_WINDOW_MODELS,
                    len(expected_models),
                )
                if valid_models < required:
                    raise RuntimeError(
                        f"Janela {hours} h insuficiente para {station_id}: "
                        f"{valid_models}/{len(expected_models)} modelos com série completa; "
                        f"mínimo exigido {required}."
                    )


def _compact_station_status(
    station: dict[str, Any], *, generated_at: datetime | None
) -> dict[str, Any]:
    """Return the lightweight per-station contract used by the public G040 map.

    The large forecast arrays stay in the full basin forecast JSON. This
    snapshot exposes only current forward accumulations plus observed-data
    metadata so the browser can render all stations without the meteorological
    cube on every refresh.
    """

    forecast = station.get("forecast") if isinstance(station.get("forecast"), dict) else {}
    times = forecast.get("times") if isinstance(forecast.get("times"), list) else []
    future_index = None
    if generated_at is not None and times:
        future_index = next(
            (
                index
                for index, raw_time in enumerate(times)
                if (parsed := parse_iso(raw_time, default_timezone=UTC)) is not None
                and parsed >= generated_at
            ),
            None,
        )

    model_summary: dict[str, Any] = {}
    raw_models = forecast.get("models") if isinstance(forecast.get("models"), dict) else {}
    for spec in MODEL_SPECS:
        model_id = spec["id"]
        model = raw_models.get(model_id)
        windows_out: dict[str, float | None] = {}
        if isinstance(model, dict):
            windows = model.get("precipitation_windows")
            windows = windows if isinstance(windows, dict) else {}
            for hours in PRECIPITATION_WINDOW_HOURS:
                series = windows.get(f"{hours}h")
                value = (
                    finite(series[future_index])
                    if isinstance(series, list) and future_index is not None and future_index < len(series)
                    else None
                )
                windows_out[f"{hours}h"] = round(value, 3) if value is not None else None
        else:
            windows_out = {f"{hours}h": None for hours in PRECIPITATION_WINDOW_HOURS}
        valid_window_count = sum(value is not None for value in windows_out.values())
        window_state = (
            "complete"
            if valid_window_count == len(PRECIPITATION_WINDOW_HOURS)
            else "partial"
            if valid_window_count
            else "unavailable"
        )
        model_summary[model_id] = {
            "available": isinstance(model, dict),
            "precipitation_state": window_state,
            "precipitation_valid_window_count": valid_window_count,
            "precipitation_expected_window_count": len(PRECIPITATION_WINDOW_HOURS),
            "precipitation_windows_mm": windows_out,
        }

    observed_rain = station.get("observed_rain")
    observed_rain = observed_rain if isinstance(observed_rain, dict) else {}
    level = station.get("level")
    level = level if isinstance(level, dict) else {}

    source_observations = []
    for item in station.get("source_observations") or []:
        if not isinstance(item, dict):
            continue
        source_observations.append(
            {
                key: item.get(key)
                for key in (
                    "source",
                    "source_url",
                    "updated_at_utc",
                    "catalog_code",
                    "metric",
                    "value",
                    "unit",
                    "source_status",
                )
            }
        )

    observed_windows = {}
    for key, value in (observed_rain.get("windows") or {}).items():
        if isinstance(value, dict):
            observed_windows[str(key)] = {
                "mm": finite(value.get("mm")),
                "valid_points": value.get("valid_points"),
                "expected_points": value.get("expected_points"),
                "coverage_ratio": finite(value.get("coverage_ratio")),
                "complete": bool(value.get("complete")),
                "unconfirmed_points": value.get("unconfirmed_points"),
                "start_utc": value.get("start_utc"),
                "end_utc": value.get("end_utc"),
            }

    return {
        "id": station.get("id"),
        "code": station.get("code"),
        "name": station.get("name"),
        "network": station.get("network"),
        "latitude": finite(station.get("latitude")),
        "longitude": finite(station.get("longitude")),
        "type_label": station.get("type_label"),
        "upg_label": station.get("upg_label"),
        "drainage_area_km2": finite(station.get("drainage_area_km2")),
        "operating": station.get("operating"),
        "source_networks": list(station.get("source_networks") or []),
        "source_roles": list(station.get("source_roles") or []),
        "source_observations": source_observations,
        "observed_rain": {
            "state": observed_rain.get("state"),
            "source": observed_rain.get("source"),
            "unit": observed_rain.get("unit"),
            "last_observed_at_utc": observed_rain.get("last_observed_at_utc"),
            "observed_age_minutes": finite(observed_rain.get("observed_age_minutes")),
            "timestamp_role": observed_rain.get("timestamp_role"),
            "last_closed_interval_end_utc": observed_rain.get("last_closed_interval_end_utc"),
            "closed_interval_age_minutes": finite(observed_rain.get("closed_interval_age_minutes")),
            "windows": observed_windows,
            "message": observed_rain.get("message"),
        },
        "level": {
            "state": level.get("state"),
            "current_cm": finite(level.get("current_cm")),
            "raw_current_cm": finite(level.get("raw_current_cm")),
            "measurement_classification": level.get("measurement_classification"),
            "observed_at_utc": level.get("observed_at_utc"),
            "observed_age_minutes": finite(level.get("observed_age_minutes")),
            "forecast_applicable": bool(level.get("forecast_applicable")),
            "forecast_status": level.get("forecast_status"),
            "forecast_cm": finite(level.get("forecast_cm")),
            "raw_forecast_cm": finite(level.get("raw_forecast_cm")),
            "forecast_at_utc": level.get("forecast_at_utc"),
            "threshold_cm": finite(level.get("threshold_cm")),
            "unit": level.get("unit"),
            "forecasts": list(level.get("forecasts") or []),
            "source": level.get("source"),
            "quality": level.get("quality"),
            "message": level.get("message"),
        },
        "forecast": {
            "state": forecast.get("state"),
            "fetched_at_utc": forecast.get("fetched_at_utc"),
            "models": model_summary,
        },
    }


def _status_snapshot(feed: dict[str, Any]) -> dict[str, Any]:
    """Audit-friendly summary plus a lightweight per-station map contract."""
    generated_at = parse_iso(feed.get("generated_at_utc"), default_timezone=UTC)
    return {
        "schema_version": 2,
        "feed_type": "basin_station_status",
        "generated_at_utc": feed.get("generated_at_utc"),
        "next_cycle_utc": feed.get("next_cycle_utc"),
        "status": feed.get("status"),
        "research_only": feed.get("research_only"),
        "official_alert": feed.get("official_alert"),
        "scope": feed.get("scope") or {},
        "source_counts": feed.get("source_counts") or {},
        "coverage": feed.get("coverage") or {},
        "freshness": feed.get("freshness") or {},
        "catalog": feed.get("catalog") or {},
        "models": feed.get("models") or [],
        "metric_coverage": feed.get("metric_coverage") or {},
        "refresh_contract": feed.get("refresh_contract") or {},
        "stations": [
            _compact_station_status(station, generated_at=generated_at)
            for station in feed.get("stations") or []
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--status-output", type=Path, default=DEFAULT_STATUS_OUTPUT)
    parser.add_argument(
        "--forecast-cache",
        type=Path,
        default=None,
        help="Arquivo temporário da rodada: reaproveita a previsão baixada há até "
        f"{FORECAST_CACHE_MAX_MINUTES} min e grava a desta execução.",
    )
    args = parser.parse_args()
    now = datetime.now(UTC)
    cache = load_forecast_cache(args.forecast_cache, now=now)
    if args.forecast_cache is not None:
        print("forecast cache reused:", len(cache), "coordinates")
    previous = load_previous_forecasts(args.output, now=now)
    print("previous published forecasts available:", len(previous), "coordinates")
    feed = build_feed(include_external=True, now=now, forecast_cache=cache, previous_forecasts=previous)
    scope = feed.get("scope") or {}
    print(
        "forecast reused (<%d min): %s · fallback after failure: %s · rate limited: %s"
        % (FORECAST_REFRESH_MINUTES, scope.get("forecast_reused_previous_location_count"),
           scope.get("forecast_fallback_previous_location_count"), scope.get("forecast_rate_limited"))
    )
    if args.forecast_cache is not None:
        save_forecast_cache(args.forecast_cache, feed, now=now)
    prepare_publishable_feed(feed)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    # JSON compacto: com indent=2 o feed tinha 38 MB (12 MB sem os espaços), era
    # regravado a cada ciclo e baixado inteiro pela página inicial.
    args.output.write_text(
        json.dumps(feed, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    status_snapshot = _status_snapshot(feed)
    args.status_output.parent.mkdir(parents=True, exist_ok=True)
    args.status_output.write_text(
        json.dumps(status_snapshot, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    rain_ages = [
        finite((item.get("observed_rain") or {}).get("closed_interval_age_minutes"))
        for item in feed.get("stations", [])
        if (item.get("observed_rain") or {}).get("state") == "available"
    ]
    rain_ages = [value for value in rain_ages if value is not None]
    level_ages = [
        finite((item.get("level") or {}).get("observed_age_minutes"))
        for item in feed.get("stations", [])
        if (item.get("level") or {}).get("state") in {"available", "partial"}
    ]
    level_ages = [value for value in level_ages if value is not None]
    source_states = {
        key: (value or {}).get("state")
        for key, value in ((feed.get("catalog") or {}).get("sources") or {}).items()
    }
    print(
        "feed written:",
        args.output,
        "status=",
        args.status_output,
        "stations=",
        feed["scope"]["station_count"],
        "forecast=",
        feed["scope"]["forecast_station_count"],
        "observed_total=",
        feed["scope"]["observed_rain_station_count"],
        "observed_hourly=",
        feed["scope"]["observed_rain_hourly_station_count"],
        "cemaden_24h=",
        feed["scope"]["observed_rain_cemaden_24h_station_count"],
        "levels=",
        feed["scope"]["level_station_count"],
        "cemaden_hydro=",
        feed["scope"].get("cemaden_hydro_station_count"),
        "observed_any=",
        feed["scope"].get("observed_any_station_count"),
        "source_observed_stations=",
        feed["scope"].get("source_observation_station_count"),
        "unique_locations=",
        feed["scope"].get("forecast_location_count"),
        "rain_age_max_min=",
        max(rain_ages) if rain_ages else None,
        "rain_over_60min=",
        sum(value > 60 for value in rain_ages),
        "level_age_max_min=",
        max(level_ages) if level_ages else None,
        "level_over_60min=",
        sum(value > 60 for value in level_ages),
        "sources=",
        feed.get("source_counts"),
        "catalog_sources=",
        source_states,
        "catalog_complete=",
        (feed.get("catalog") or {}).get("complete"),
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
