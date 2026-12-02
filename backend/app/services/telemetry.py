import logging
from typing import Dict, Any, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc

from app.models.farm import Farm
from app.models.models import SatelliteImage
from app.integrations.weather_service import get_farm_weather
from app.decision.engine import _get_farm_centroid

logger = logging.getLogger(__name__)


async def get_unified_farm_telemetry(farm_id: int, db: AsyncSession) -> Optional[Dict[str, Any]]:
    """
    Returns the unified telemetry payload (satellite + live Open-Meteo weather)
    for a given farm. Used by both telemetry UI cards and the Agronomy Copilot advisor
    to guarantee 100% data consistency.

    Returns None when the farm does not exist. Satellite and weather fields are None
    whenever no real reading exists; invented NDVI, rainfall or temperature values are
    never returned.
    """
    # 1. Fetch Farm
    res = await db.execute(select(Farm).where(Farm.id == farm_id))
    farm = res.scalars().first()

    if not farm:
        return None

    # 2. Weather for the real parcel centroid only (no default coordinates).
    lat, lon = _get_farm_centroid(farm, allow_default=False)
    if lat is None or lon is None:
        weather_data = {
            "rainfall_48h": None,
            "temperature": None,
            "wind_speed": None,
            "humidity": None,
            "source": "Farm boundary unavailable",
            "status": "unavailable",
            "provenance": "unavailable"
        }
    else:
        raw_weather = get_farm_weather(lat, lon)
        if raw_weather.get("status") == "live":
            weather_data = raw_weather
        else:
            # A modelled fallback is not a reading: expose it as unavailable.
            weather_data = {
                "rainfall_48h": None,
                "temperature": None,
                "wind_speed": None,
                "humidity": None,
                "source": raw_weather.get("source", "Open-Meteo API"),
                "status": "unavailable",
                "provenance": "unavailable"
            }

    # 3. Get Latest Satellite Image
    sat_res = await db.execute(
        select(SatelliteImage)
        .where(SatelliteImage.farm_id == farm_id)
        .order_by(desc(SatelliteImage.acquisition_date))
        .limit(1)
    )
    sat_img = sat_res.scalars().first()

    # Satellite values only exist when a processed image with an NDVI mean exists.
    if sat_img and sat_img.ndvi_mean is not None:
        ndvi_val: Optional[float] = round(float(sat_img.ndvi_mean), 2)
        acq_date: Optional[str] = sat_img.acquisition_date.strftime("%Y-%m-%d") if sat_img.acquisition_date else None
        sat_source: Optional[str] = sat_img.source or "Sentinel-2 L2A"
        from app.services.gee_auth import get_gee_status
        sat_provenance = get_gee_status().get("source") or "archive"
    else:
        ndvi_val = None
        acq_date = None
        sat_source = None
        sat_provenance = "unavailable"

    vci_val = round(ndvi_val * 100 * 0.88, 1) if ndvi_val is not None else None

    return {
        "farm_id": farm.id,
        "farm_name": farm.name,
        "crop_type": farm.crop_type,
        "area_hectares": round(farm.area_hectares, 2) if farm.area_hectares else None,
        "satellite": {
            "ndvi": ndvi_val,
            "vci": vci_val,
            "acquisition_date": acq_date,
            "source": sat_source,
            "provenance": sat_provenance
        },
        "weather": weather_data
    }
