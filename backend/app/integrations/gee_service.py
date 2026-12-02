import io
import logging
from typing import Any, Dict, Optional

import anyio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.farm import Farm
from app.services.sentinel_ndvi import boundary_to_geojson, fetch_ndvi_for_geometry

logger = logging.getLogger(__name__)

# Try GEE
GEE_AVAILABLE = False
try:
    import ee
    ee.Initialize()
    GEE_AVAILABLE = True
except Exception as e:
    print(f"GEE not available: {e}")


def ndvi_damage_score(ndvi_mean: float) -> int:
    """Damage-oriented score: higher means more vegetation stress."""
    return int(max(0, min(100, (0.6 - ndvi_mean) * 200)))


def _load_font(size: int):
    from PIL import ImageFont

    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ):
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            continue
    return ImageFont.load_default()


def generate_ndvi_image_bytes(
    ndvi_score: int,
    ndvi_mean: float,
    farm_name: str = "Farm",
    acquisition_date: Optional[str] = None,
    scene_id: Optional[str] = None,
) -> bytes:
    """Render a card for one real Sentinel-2 NDVI measurement.

    This is a summary of the measurement's numbers, not satellite imagery: no
    synthetic field patterns are drawn.
    """
    from PIL import Image, ImageDraw

    width, height = 800, 320
    img = Image.new("RGB", (width, height), color=(19, 26, 21))
    draw = ImageDraw.Draw(img)

    muted = (150, 170, 155)
    paper = (238, 242, 236)
    accent = (126, 200, 140)

    draw.text((32, 30), "SENTINEL-2 L2A NDVI MEASUREMENT", fill=muted, font=_load_font(14))
    draw.text((32, 58), farm_name, fill=paper, font=_load_font(22))
    draw.text((32, 120), f"{ndvi_mean:.3f}", fill=accent, font=_load_font(52))
    draw.text((32, 186), "NDVI mean over farm boundary", fill=muted, font=_load_font(14))

    draw.line([(32, 232), (width - 32, 232)], fill=(48, 62, 52), width=1)
    draw.text((32, 248), f"Vegetation stress score: {ndvi_score}/100", fill=paper, font=_load_font(14))
    draw.text((32, 272), f"Acquired: {acquisition_date or 'unknown'}", fill=muted, font=_load_font(14))
    if scene_id:
        draw.text((420, 272), f"Scene: {scene_id}", fill=muted, font=_load_font(14))

    buffer = io.BytesIO()
    img.save(buffer, format="PNG")
    buffer.seek(0)
    return buffer.getvalue()


async def get_farm_ndvi_data(farm_id: int, db: AsyncSession) -> Dict[str, Any]:
    """Real NDVI for the farm boundary, or an explicit unavailable result.

    Source order: the public Sentinel-2 L2A archive (no credentials needed) and
    then Earth Engine when it is authenticated. When neither yields a reading the
    NDVI fields are None with status/provenance "unavailable"; no value is invented.
    """
    result = await db.execute(select(Farm).where(Farm.id == farm_id))
    farm = result.scalar_one_or_none()
    farm_name = getattr(farm, "name", "Farm")

    unavailable = {
        "ndvi_score": None,
        "ndvi_mean": None,
        "status": "unavailable",
        "provenance": "unavailable",
        "farm_name": farm_name,
    }
    if farm is None:
        return unavailable

    geometry = boundary_to_geojson(getattr(farm, "boundary", None))

    # 1. Real Sentinel-2 measurements from the public archive.
    if geometry is not None:
        try:
            reading = await anyio.to_thread.run_sync(fetch_ndvi_for_geometry, geometry)
        except Exception as e:
            logger.warning("Sentinel-2 archive NDVI failed for farm %s: %s", farm_id, e)
            reading = None

        if reading and reading.get("ndvi_mean") is not None:
            ndvi_mean = float(reading["ndvi_mean"])
            return {
                "ndvi_score": ndvi_damage_score(ndvi_mean),
                "ndvi_mean": round(ndvi_mean, 3),
                "acquisition_date": reading.get("acquisition_date"),
                "scene_id": reading.get("scene_id"),
                "cloud_cover_pct": reading.get("cloud_cover_pct"),
                "status": "success",
                "provenance": "live",
                "source": reading.get("source", "Sentinel-2 L2A"),
                "farm_name": farm_name,
            }

    # 2. Earth Engine, only when it is authenticated and the farm has a geometry.
    if GEE_AVAILABLE and geometry is not None:
        try:
            from shapely.geometry import shape

            centroid = shape(geometry).centroid
            point = ee.Geometry.Point([centroid.x, centroid.y])
            region = point.buffer(500)
            collection = (
                ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
                .filterBounds(region)
                .filterDate("2024-01-01", "2026-12-31")
                .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 20))
                .sort("system:time_start", False)
            )
            image = collection.first()
            if image is not None and image.getInfo() is not None:
                ndvi = image.normalizedDifference(["B8", "B4"]).rename("NDVI")
                mean_ndvi = (
                    ndvi.reduceRegion(
                        reducer=ee.Reducer.mean(), geometry=region, scale=10, maxPixels=1e9
                    )
                    .get("NDVI")
                    .getInfo()
                )
                if mean_ndvi is not None:
                    return {
                        "ndvi_score": ndvi_damage_score(mean_ndvi),
                        "ndvi_mean": round(mean_ndvi, 3),
                        "status": "success",
                        "provenance": "live",
                        "source": "Google Earth Engine",
                        "farm_name": farm_name,
                    }
        except Exception as e:
            logger.warning("GEE NDVI read failed for farm %s: %s", farm_id, e)

    return unavailable
