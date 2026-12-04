"""District-level weather history for risk scoring and parametric triggers.

IMD's public API is a partner-only service, so the history consumed by farm risk
scoring and RWBCIS trigger evaluation comes from Open-Meteo (ERA5 archive + IFS
forecast endpoints, no API key). District centroids come from the table below and
fall back to Open-Meteo's geocoder.

Contract
--------
* ``ENVIRONMENT`` is not ``production`` (``DEMO_MODE``): the pre-coded demo
  scenarios are returned, so the seeded demo farms keep their flood / drought /
  cyclone behaviour without a network dependency.
* Production: a real reading is returned, or :class:`IMDUnavailable` is raised.
  That exception carries a 503-ready, tagged payload, so the insurance endpoints
  answer 503 Service Unavailable instead of a 500. No value is ever invented.

The readings below use blocking HTTP. Async callers (the API endpoints and the
parametric engine) must await the ``*_async`` wrappers at the end of this module,
which run the blocking call in a worker thread; Celery tasks and scripts use the
synchronous functions directly.
"""

import functools
import logging
import re
from datetime import date, timedelta
from typing import Any, Callable, Dict, List, Optional, Tuple

import anyio
import requests

from app.core.config import settings

logger = logging.getLogger(__name__)

SOURCE = "Open-Meteo (ERA5 / IFS)"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
DAILY_VARS = "precipitation_sum,temperature_2m_max,wind_speed_10m_max"
REQUEST_TIMEOUT = 15

# The forecast endpoint also carries the last ~92 days of observations, which
# covers every short evaluation window; longer ranges must come from the archive.
RECENT_WINDOW_DAYS = 92
# ERA5 has a ~5 day lag; a completed window keeps current and baseline periods
# comparable in the drought index.
ARCHIVE_LAG_DAYS = 5
SPI_WINDOW_DAYS = 90
SPI_BASELINE_YEARS = 10
MIN_COVERAGE_RATIO = 0.5

# District centroids (lat, lon) for the districts the platform seeds and for the
# major agricultural districts farmers register with. Anything else is geocoded.
DISTRICT_COORDS: Dict[str, Tuple[float, float]] = {
    "warangal": (17.9689, 79.5941),
    "khammam": (17.2473, 80.1514),
    "puri": (19.8135, 85.8312),
    "marathwada": (19.8762, 75.3433),
    "mumbai": (19.0760, 72.8777),
    "kallakurichi": (11.7385, 78.9600),
    "pune": (18.5204, 73.8567),
    "nagpur": (21.1458, 79.0882),
    "nashik": (19.9975, 73.7898),
    "hyderabad": (17.3850, 78.4867),
    "guntur": (16.3067, 80.4365),
    "kurnool": (15.8281, 78.0373),
    "latur": (18.4088, 76.5604),
    "solapur": (17.6599, 75.9064),
    "bhubaneswar": (20.2961, 85.8245),
    "cuttack": (20.4625, 85.8828),
    "balasore": (21.4934, 86.9335),
    "koraput": (18.8135, 82.7120),
    "patna": (25.5941, 85.1376),
    "lucknow": (26.8467, 80.9462),
    "jaipur": (26.9124, 75.7873),
    "bhopal": (23.2599, 77.4126),
    "raipur": (21.2514, 81.6296),
    "ahmedabad": (23.0225, 72.5714),
    "nagapattinam": (10.7658, 79.8449),
    "thanjavur": (10.7870, 79.1378),
    "coimbatore": (11.0168, 76.9558),
    "madurai": (9.9252, 78.1198),
    "vijayawada": (16.5062, 80.6480),
    "visakhapatnam": (17.6868, 83.2185),
    "srikakulam": (18.2949, 83.8938),
}

_GEOCODE_CACHE: Dict[str, Optional[Tuple[float, float]]] = {}


class IMDUnavailable(Exception):
    """No live district weather reading could be produced.

    Carries an HTTP 503 payload with the source, parameter and reason, so a
    caller can answer ``503 Service Unavailable`` with provenance instead of
    failing with an unhandled 500.
    """

    status_code = 503
    tag = "IMD_DATA_UNAVAILABLE"

    def __init__(self, parameter: str, district: str, reason: str):
        self.parameter = parameter
        self.district = district
        self.reason = reason
        super().__init__(f"{self.tag}: {parameter} for {district} unavailable ({reason})")

    def as_detail(self) -> Dict[str, Any]:
        return {
            "tag": self.tag,
            "status": "unavailable",
            "provenance": "unavailable",
            "source": SOURCE,
            "parameter": self.parameter,
            "district": self.district,
            "reason": self.reason,
            "message": (
                f"Live {self.parameter} history for {self.district} is unavailable, "
                "so no trigger or risk value was produced. Retry once the weather "
                "data source responds."
            ),
        }


# ------------------------------------------------------------------ demo scenarios


def _demo_mode() -> bool:
    """Demo scenarios are used outside production; production must read live data."""
    return settings.DEMO_MODE


def _demo_rainfall(district: str) -> float:
    if _key(district) in ("mumbai", "warangal"):
        return 350.0  # Flood trigger (350mm)
    return 25.0


def _demo_temperature(district: str) -> float:
    if _key(district) in ("khammam", "marathwada"):
        return 43.5  # Drought trigger (>40C)
    return 33.0


def _demo_wind(district: str) -> float:
    if _key(district) == "puri":
        return 145.0  # Cyclone trigger (>80km/h)
    return 20.0


def _demo_drought(district: str) -> float:
    if _key(district) == "marathwada":
        return -2.1  # Severe drought index
    return 0.4


# ------------------------------------------------------------------ helpers


def _key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (name or "").lower())


def _resolve_coordinates(district: str) -> Optional[Tuple[float, float]]:
    """District centroid: local table first, Open-Meteo geocoder as a fallback."""
    key = _key(district)
    if not key:
        return None
    if key in DISTRICT_COORDS:
        return DISTRICT_COORDS[key]
    if key in _GEOCODE_CACHE:
        return _GEOCODE_CACHE[key]

    coords: Optional[Tuple[float, float]] = None
    try:
        res = requests.get(
            GEOCODE_URL,
            params={"name": district, "count": 1, "countryCode": "IN", "language": "en"},
            timeout=REQUEST_TIMEOUT,
        )
        res.raise_for_status()
        results = res.json().get("results") or []
        if results:
            coords = (float(results[0]["latitude"]), float(results[0]["longitude"]))
    except Exception as exc:
        logger.warning("Open-Meteo geocoding failed for %r: %s", district, exc)

    _GEOCODE_CACHE[key] = coords
    return coords


def _shift_year(day: date, delta: int) -> date:
    try:
        return day.replace(year=day.year + delta)
    except ValueError:  # 29 February in a non-leap year
        return day.replace(year=day.year + delta, day=28)


def _fetch_daily(
    district: str,
    start: date,
    end: date,
    variables: str = DAILY_VARS,
) -> Optional[Dict[date, Dict[str, Optional[float]]]]:
    """Daily values by date for one district, or None when nothing usable came back."""
    coords = _resolve_coordinates(district)
    if coords is None:
        logger.warning("No coordinates for district %r", district)
        return None

    lat, lon = coords
    today = date.today()
    end = min(end, today)
    if start > end:
        return None

    params: Dict[str, Any] = {
        "latitude": round(lat, 4),
        "longitude": round(lon, 4),
        "daily": variables,
        "timezone": "Asia/Kolkata",
    }
    # past_days counts today too and the forecast endpoint rejects anything above
    # 92, so a window reaching exactly 92 days back comes from the archive.
    history_days = (today - start).days
    if history_days + 1 <= RECENT_WINDOW_DAYS:
        url = FORECAST_URL
        params["past_days"] = history_days + 1
        params["forecast_days"] = 1
    else:
        url = ARCHIVE_URL
        params["start_date"] = start.isoformat()
        params["end_date"] = end.isoformat()

    try:
        res = requests.get(url, params=params, timeout=REQUEST_TIMEOUT)
        res.raise_for_status()
        daily = res.json().get("daily") or {}
    except Exception as exc:
        logger.warning("Open-Meteo request failed for %r: %s", district, exc)
        return None

    times = daily.get("time") or []
    series: Dict[date, Dict[str, Optional[float]]] = {}
    for idx, stamp in enumerate(times):
        try:
            day = date.fromisoformat(stamp)
        except (TypeError, ValueError):
            continue
        if day < start or day > end:
            continue
        row: Dict[str, Optional[float]] = {}
        for var in variables.split(","):
            values = daily.get(var) or []
            value = values[idx] if idx < len(values) else None
            row[var] = float(value) if isinstance(value, (int, float)) else None
        series[day] = row

    return series or None


def _values(
    series: Optional[Dict[date, Dict[str, Optional[float]]]],
    variable: str,
) -> List[float]:
    if not series:
        return []
    return [
        row[variable]
        for row in series.values()
        if row.get(variable) is not None
    ]


def _coverage(
    series: Optional[Dict[date, Dict[str, Optional[float]]]],
    variable: str,
    start: date,
    end: date,
) -> float:
    """Fraction of the requested days that carry a non-null value."""
    end = min(end, date.today())
    total_days = (end - start).days + 1
    if total_days <= 0:
        return 0.0
    return len(_values(series, variable)) / total_days


def _reason(
    district: str,
    series: Optional[Dict[date, Dict[str, Optional[float]]]],
) -> str:
    if _resolve_coordinates(district) is None:
        return f"no coordinates known for district {district!r}"
    if not series:
        return "weather source returned no daily records"
    return "weather source returned too few days for the requested period"


def _aggregate_or_raise(
    series: Optional[Dict[date, Dict[str, Optional[float]]]],
    variable: str,
    parameter: str,
    district: str,
    start: date,
    end: date,
    aggregate: Callable[[List[float]], float],
) -> float:
    """Total (``sum``) or peak (``max``) of one variable, or raise when too sparse."""
    if _coverage(series, variable, start, end) < MIN_COVERAGE_RATIO:
        raise IMDUnavailable(parameter, district, _reason(district, series))
    return round(aggregate(_values(series, variable)), 1)


# ------------------------------------------------------------------ public readings


def get_rainfall_history(district: str, start_date: date, end_date: date) -> float:
    """Total rainfall (mm) recorded at the district centroid over the period."""
    if _demo_mode():
        return _demo_rainfall(district)

    series = _fetch_daily(district, start_date, end_date, "precipitation_sum")
    return _aggregate_or_raise(
        series, "precipitation_sum", "rainfall", district, start_date, end_date, sum
    )


def get_temperature_history(district: str, start_date: date, end_date: date) -> float:
    """Maximum daily temperature (°C) recorded over the period."""
    if _demo_mode():
        return _demo_temperature(district)

    series = _fetch_daily(district, start_date, end_date, "temperature_2m_max")
    return _aggregate_or_raise(
        series, "temperature_2m_max", "temperature", district, start_date, end_date, max
    )


def get_wind_speed_history(district: str, start_date: date, end_date: date) -> float:
    """Maximum daily wind speed (km/h) recorded over the period."""
    if _demo_mode():
        return _demo_wind(district)

    series = _fetch_daily(district, start_date, end_date, "wind_speed_10m_max")
    return _aggregate_or_raise(
        series, "wind_speed_10m_max", "wind", district, start_date, end_date, max
    )


def get_drought_index(district: str) -> float:
    """Standardised 90-day precipitation index (SPI-style) for the district.

    The last complete 90-day window is compared with the same calendar window in
    each of the previous 10 years (ERA5 archive). SPI < -1.5 marks severe drought.
    """
    if _demo_mode():
        return _demo_drought(district)

    window_end = date.today() - timedelta(days=ARCHIVE_LAG_DAYS)
    history_start = _shift_year(window_end - timedelta(days=SPI_WINDOW_DAYS), -SPI_BASELINE_YEARS)
    series = _fetch_daily(district, history_start, window_end, "precipitation_sum")
    if not series:
        raise IMDUnavailable("drought", district, _reason(district, series))

    def window_sum(end: date) -> Optional[float]:
        start = end - timedelta(days=SPI_WINDOW_DAYS)
        values = [
            row["precipitation_sum"]
            for day, row in series.items()
            if start < day <= end and row.get("precipitation_sum") is not None
        ]
        if len(values) < SPI_WINDOW_DAYS * MIN_COVERAGE_RATIO:
            return None
        return sum(values)

    current = window_sum(window_end)
    if current is None:
        raise IMDUnavailable("drought", district, "current 90-day window is incomplete")

    baseline = [
        total
        for total in (window_sum(_shift_year(window_end, -k)) for k in range(1, SPI_BASELINE_YEARS + 1))
        if total is not None
    ]
    if len(baseline) < 3:
        raise IMDUnavailable("drought", district, "fewer than 3 usable baseline years")

    mean = sum(baseline) / len(baseline)
    stdev = (sum((total - mean) ** 2 for total in baseline) / len(baseline)) ** 0.5
    if stdev <= 0:
        raise IMDUnavailable("drought", district, "baseline precipitation has no variability")
    return round((current - mean) / stdev, 2)


def get_weather_history(district: str, start_date: date, end_date: date) -> Dict[str, Any]:
    """One district weather reading: rainfall total, max temperature, max wind.

    Returns provenance alongside the values so callers can label the response
    as live or demo. Raises :class:`IMDUnavailable` when no live reading exists.
    """
    if _demo_mode():
        return {
            "rainfall_mm": round(_demo_rainfall(district), 1),
            "temperature_max_c": round(_demo_temperature(district), 1),
            "wind_speed_max_kmh": round(_demo_wind(district), 1),
            "source": "AgriSense demo scenarios",
            "status": "demo",
            "provenance": "demo",
            "as_of": min(end_date, date.today()).isoformat(),
        }

    series = _fetch_daily(district, start_date, end_date)
    return {
        "rainfall_mm": _aggregate_or_raise(
            series, "precipitation_sum", "weather_history", district, start_date, end_date, sum
        ),
        "temperature_max_c": _aggregate_or_raise(
            series, "temperature_2m_max", "temperature", district, start_date, end_date, max
        ),
        "wind_speed_max_kmh": _aggregate_or_raise(
            series, "wind_speed_10m_max", "wind", district, start_date, end_date, max
        ),
        "source": SOURCE,
        "status": "live",
        "provenance": "live",
        "as_of": max(series).isoformat(),
    }


# ------------------------------------------------------------------ async wrappers


async def _in_thread(func: Callable[..., Any], *args: Any) -> Any:
    """Run one blocking reading in a worker thread so the event loop keeps serving."""
    return await anyio.to_thread.run_sync(functools.partial(func, *args))


async def get_rainfall_history_async(
    district: str, start_date: date, end_date: date
) -> float:
    return await _in_thread(get_rainfall_history, district, start_date, end_date)


async def get_temperature_history_async(
    district: str, start_date: date, end_date: date
) -> float:
    return await _in_thread(get_temperature_history, district, start_date, end_date)


async def get_wind_speed_history_async(
    district: str, start_date: date, end_date: date
) -> float:
    return await _in_thread(get_wind_speed_history, district, start_date, end_date)


async def get_drought_index_async(district: str) -> float:
    return await _in_thread(get_drought_index, district)


async def get_weather_history_async(
    district: str, start_date: date, end_date: date
) -> Dict[str, Any]:
    return await _in_thread(get_weather_history, district, start_date, end_date)
