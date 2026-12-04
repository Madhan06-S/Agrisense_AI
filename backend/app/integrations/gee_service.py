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
from typing import Any, Dict, Optional

from app.core.config import settings, _BASE_DIR
from app.services.sentinel_ndvi import boundary_to_geojson, fetch_ndvi_for_geometry

logger = logging.getLogger(__name__)

_initialized = False
_init_failed_until = 0.0
_RETRY_COOLDOWN_SECONDS = 60.0


def _load_key_json() -> Optional[str]:
    # Settings load backend/.env and root .env; os.getenv alone misses those values.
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
    if (not raw) and path:
        # Resolve relative paths against the backend directory so a portable
        # .env (keys/gee-service-account.json) works regardless of cwd.
        if not os.path.isabs(path):
            path = os.path.join(_BASE_DIR, path)
        if os.path.isfile(path):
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


def _ndvi_unavailable(farm_name: Optional[str] = None) -> Dict[str, Any]:
    return {
        "ndvi_mean": None,
        "ndvi_score": None,
        "acquisition_date": None,
        "scene_id": None,
        "cloud_cover_pct": None,
        "status": "unavailable",
        "provenance": "unavailable",
        "source": None,
        "farm_name": farm_name,
    }


def ndvi_damage_score(ndvi: float) -> int:
    """Return the stored NDVI as a 0-100 health score for the claim card."""
    try:
        value = float(ndvi)
    except (TypeError, ValueError):
        return 0
    return int(round(max(0.0, min(1.0, value)) * 100))


def generate_ndvi_image_bytes(
    ndvi_score: int,
    ndvi_mean: float,
    farm_name: str = "Farm",
    acquisition_date: Optional[str] = None,
    scene_id: Optional[str] = None,
) -> bytes:
    """Render the stored NDVI measurement as a small PNG card."""
    import io

    from PIL import Image, ImageDraw

    width, height = 900, 420
    image = Image.new("RGB", (width, height), (18, 40, 28))
    draw = ImageDraw.Draw(image)

    draw.rectangle([0, 0, width, 8], fill=(46, 160, 88))
    draw.text((40, 42), "Sentinel-2 NDVI", fill=(180, 230, 195))
    draw.text((40, 78), str(farm_name)[:70], fill=(255, 255, 255))
    draw.text((40, 150), f"NDVI  {float(ndvi_mean):.3f}", fill=(120, 220, 150))
    draw.text((40, 205), f"Health score  {int(ndvi_score)}/100", fill=(255, 255, 255))
    if acquisition_date:
        draw.text((40, 270), f"Acquired  {acquisition_date}", fill=(190, 210, 200))
    if scene_id:
        draw.text((40, 310), f"Scene  {str(scene_id)[:60]}", fill=(150, 175, 160))
    draw.text((40, 370), "Measured from Sentinel-2 L2A red/NIR bands", fill=(110, 140, 120))

    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


async def get_farm_ndvi_data(farm_id: int, db) -> Dict[str, Any]:
    """Return a real Sentinel-2 NDVI reading for a farm boundary, or unavailable.

    No boundary or no usable scene means no reading; a fallback NDVI is never
    invented. The Sentinel-2 fetch runs in a worker thread because rasterio is
    blocking.
    """
    import anyio
    from sqlalchemy import select

    from app.models.farm import Farm

    result = await db.execute(select(Farm).where(Farm.id == farm_id))
    farm = result.scalars().first()
    farm_name = getattr(farm, "name", None) if farm is not None else None
    if farm is None:
        return _ndvi_unavailable(farm_name)

    geometry = boundary_to_geojson(getattr(farm, "boundary", None))
    if not geometry:
        return _ndvi_unavailable(farm_name)

    reading = await anyio.to_thread.run_sync(fetch_ndvi_for_geometry, geometry)
    if not reading or reading.get("ndvi_mean") is None:
        return _ndvi_unavailable(farm_name)

    ndvi_mean = float(reading["ndvi_mean"])
    return {
        "ndvi_mean": round(ndvi_mean, 3),
        "ndvi_score": round(ndvi_mean * 100),
        "acquisition_date": reading.get("acquisition_date"),
        "scene_id": reading.get("scene_id"),
        "cloud_cover_pct": reading.get("cloud_cover_pct"),
        "status": "success",
        "provenance": "live",
        "source": reading.get("source") or "Sentinel-2 L2A",
        "farm_name": farm_name,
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
