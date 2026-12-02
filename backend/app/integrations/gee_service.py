"""Real MODIS LST and NASA SMAP readings via Google Earth Engine.

These are OPTIONAL: they only run when a GEE service-account key is available
through ``GEE_SERVICE_ACCOUNT_JSON`` (JSON string or file path) or
``GEE_KEY_FILE``. When credentials are missing or a fetch fails, callers fall
back to the NASA POWER proxy. No fake/demo values are ever returned.
"""

import json
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional

logger = logging.getLogger(__name__)

_initialized = False
_init_failed_until = 0.0
_RETRY_COOLDOWN_SECONDS = 60.0


def _load_key_json() -> Optional[str]:
    # Settings load backend/.env and root .env; os.getenv alone misses those values.
    from app.core.config import settings

    raw = (
        os.getenv("GEE_SERVICE_ACCOUNT_JSON")
        or os.getenv("GEE_KEY_JSON")
        or settings.GEE_KEY_CONTENT
    )
    path = (
        os.getenv("GEE_KEY_FILE")
        or os.getenv("GEE_SERVICE_ACCOUNT_KEY_FILE")
        or settings.GEE_KEY_FILE
    )
    if (not raw) and path and os.path.isfile(path):
        try:
            with open(path, "r", encoding="utf-8") as fh:
                raw = fh.read()
        except Exception as e:
            logger.warning("Could not read GEE key file %s: %s", path, e)
            return None
    return raw


def _initialize() -> bool:
    global _initialized, _init_failed_until
    if _initialized:
        return True
    now = datetime.now(timezone.utc).timestamp()
    if now < _init_failed_until:
        return False
    raw = _load_key_json()
    if not raw:
        _init_failed_until = now + _RETRY_COOLDOWN_SECONDS
        return False
    try:
        import ee

        info = json.loads(raw)
        credentials = ee.ServiceAccountCredentials(info["client_email"], key_data=raw)
        from app.core.config import settings

        project = os.getenv("GEE_PROJECT") or settings.GEE_PROJECT or info.get("project_id")
        ee.Initialize(credentials, project=project)
        _initialized = True
        _init_failed_until = 0.0
        return True
    except Exception as e:
        logger.warning("GEE initialization failed: %s", e)
        _init_failed_until = datetime.now(timezone.utc).timestamp() + _RETRY_COOLDOWN_SECONDS
        return False


def _unavailable(source: str) -> Dict:
    return {
        "value": None,
        "anomaly": 0.0,
        "source": source,
        "status": "unavailable",
        "provenance": "unavailable",
    }


def get_modis_lst(lat: float, lon: float) -> Dict:
    """Return a true MODIS LST reading (°C) + anomaly (°C) via GEE."""
    source = "Google Earth Engine (MODIS/061/MOD11A1)"
    if not _initialize():
        return _unavailable(source)
    try:
        import ee

        point = ee.Geometry.Point([float(lon), float(lat)])
        end = datetime.now(timezone.utc).date()
        start = end - timedelta(days=14)
        coll = (
            ee.ImageCollection("MODIS/061/MOD11A1")
            .filterDate(start.isoformat(), end.isoformat())
            .select("LST_Day_1km")
        )

        def sample(img):
            val = img.reduceRegion(
                reducer=ee.Reducer.first(), geometry=point, scale=1000, bestEffort=True
            ).get("LST_Day_1km")
            return ee.Feature(None, {"date": img.date().format("YYYY-MM-dd"), "lst": val})

        info = coll.map(sample).getInfo()
        features = (info or {}).get("features") or []
        series = []
        for feat in features:
            props = (feat.get("properties") or {})
            raw = props.get("lst")
            if raw is None:
                continue
            try:
                celsius = float(raw) * 0.02 - 273.15
            except (TypeError, ValueError):
                continue
            if celsius < -60.0 or celsius > 80.0:
                continue
            series.append((props.get("date"), celsius))
        series.sort(key=lambda x: (x[0] or ""))
        if len(series) < 2:
            return _unavailable(source)
        current = series[-1][1]
        baseline = sum(v for _, v in series[:-1]) / len(series[:-1])
        anomaly = round(current - baseline, 2)
        return {
            "value": round(current, 1),
            "anomaly": anomaly,
            "source": source,
            "status": "live",
            "provenance": "live",
        }
    except Exception as e:
        logger.warning("GEE MODIS LST fetch failed for (%s,%s): %s", lat, lon, e)
        return _unavailable(source)


def get_smap_soil_moisture(lat: float, lon: float) -> Dict:
    """Return a true SMAP surface soil-moisture reading (%) via GEE."""
    source = "Google Earth Engine (NASA/SMAP/SPL3SMP_E/006)"
    if not _initialize():
        return _unavailable(source)
    try:
        import ee

        # 20 km neighborhood keeps a valid retrieval when the exact 9 km cell is
        # masked by RFI/quality flags, while still representing nearby SMAP data.
        point = ee.Geometry.Point([float(lon), float(lat)]).buffer(20000)
        end = datetime.now(timezone.utc).date()
        start = end - timedelta(days=10)
        coll = (
            ee.ImageCollection("NASA/SMAP/SPL3SMP_E/006")
            .filterDate(start.isoformat(), end.isoformat())
            .select(["soil_moisture_am", "soil_moisture_pm"])
        )

        def read_band(band: str):
            def sample(img):
                val = img.select(band).reduceRegion(
                    reducer=ee.Reducer.mean(),
                    geometry=point,
                    scale=10000,
                    bestEffort=True,
                ).get(band)
                return ee.Feature(None, {"date": img.date().format("YYYY-MM-dd"), "sm": val})

            info = coll.map(sample).getInfo()
            features = (info or {}).get("features") or []
            values = []
            for feat in features:
                props = (feat.get("properties") or {})
                raw = props.get("sm")
                if raw is None:
                    continue
                try:
                    v = float(raw)
                except (TypeError, ValueError):
                    continue
                if 0 <= v <= 1.0:
                    values.append((props.get("date"), v))
            return values

        values = read_band("soil_moisture_am") or read_band("soil_moisture_pm")
        if not values:
            return _unavailable(source)
        values.sort(key=lambda x: (x[0] or ""))
        current = values[-1][1]
        # Convert volumetric water content (m3/m3) to a 0-100% scale (0.5 m3/m3 ~= 100%).
        percent = min(100.0, current * 200.0)
        return {
            "value": round(percent, 1),
            "source": source,
            "status": "live",
            "provenance": "live",
        }
    except Exception as e:
        logger.warning("GEE SMAP fetch failed for (%s,%s): %s", lat, lon, e)
        return _unavailable(source)
