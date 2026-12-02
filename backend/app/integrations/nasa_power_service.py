"""Real, keyless land-surface temperature and soil-moisture readings.

NASA's POWER (Prediction Of Worldwide Energy Resources) API is free and needs no
API key. It exposes MERRA-2 reanalysis values that stand in for the MODIS LST
and NASA SMAP signals the decision engine expects:

* ``TS``  - Earth Skin Temperature (°C)  -> MODIS LST proxy
* ``GWETTOP`` - Surface Soil Wetness (0-1) -> SMAP soil moisture proxy (x100%)

Only a complete live response is reported as a reading; missing/fill values
(-999) are reported as unavailable instead of being invented.
"""

import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional

import requests

logger = logging.getLogger(__name__)

NASA_POWER_BASE = "https://power.larc.nasa.gov/api/temporal/daily/point"
FILL_VALUE = -999.0


def _fetch_daily(lat: float, lon: float, days: int = 14) -> Optional[Dict[str, Dict[str, float]]]:
    end = datetime.now(timezone.utc).date()
    start = end - timedelta(days=days)
    params = {
        "parameters": "TS,GWETTOP",
        "community": "AG",
        "longitude": round(lon, 4),
        "latitude": round(lat, 4),
        "start": start.strftime("%Y%m%d"),
        "end": end.strftime("%Y%m%d"),
        "format": "JSON",
    }
    try:
        res = requests.get(NASA_POWER_BASE, params=params, timeout=15)
        res.raise_for_status()
        data = res.json()
        param = (data.get("properties") or {}).get("parameter") or {}
        ts = param.get("TS") or {}
        gw = param.get("GWETTOP") or {}
        if not ts or not gw:
            return None
        return {"TS": ts, "GWETTOP": gw}
    except Exception as e:
        logger.warning("NASA POWER fetch failed for (%s,%s): %s", lat, lon, e)
        return None


def _clean_series(series: Dict[str, float]) -> list:
    out = []
    for k in sorted(series.keys()):
        v = series.get(k)
        if v is None or v == FILL_VALUE:
            continue
        try:
            out.append(float(v))
        except (TypeError, ValueError):
            continue
    return out


def get_land_surface_temperature(lat: float, lon: float) -> Dict:
    """Return a live MODIS-LST-proxy reading (°C) + anomaly (°C)."""
    data = _fetch_daily(lat, lon, days=14)
    if not data:
        return {
            "value": None,
            "anomaly": 0.0,
            "source": "NASA POWER (MERRA-2)",
            "status": "unavailable",
            "provenance": "unavailable",
        }
    ts_series = _clean_series(data["TS"])
    if len(ts_series) < 2:
        return {
            "value": None,
            "anomaly": 0.0,
            "source": "NASA POWER (MERRA-2)",
            "status": "unavailable",
            "provenance": "unavailable",
        }
    current = ts_series[-1]
    baseline = sum(ts_series[:-1]) / len(ts_series[:-1]) if len(ts_series) > 1 else current
    anomaly = round(current - baseline, 2)
    return {
        "value": round(current, 1),
        "anomaly": anomaly,
        "source": "NASA POWER (MERRA-2)",
        "status": "live",
        "provenance": "live",
    }


def get_soil_moisture(lat: float, lon: float) -> Dict:
    """Return a live SMAP-proxy reading (% moisture)."""
    data = _fetch_daily(lat, lon, days=7)
    if not data:
        return {
            "value": None,
            "source": "NASA POWER (MERRA-2)",
            "status": "unavailable",
            "provenance": "unavailable",
        }
    gw_series = _clean_series(data["GWETTOP"])
    if not gw_series:
        return {
            "value": None,
            "source": "NASA POWER (MERRA-2)",
            "status": "unavailable",
            "provenance": "unavailable",
        }
    current = gw_series[-1] * 100.0
    return {
        "value": round(current, 1),
        "source": "NASA POWER (MERRA-2)",
        "status": "live",
        "provenance": "live",
    }
