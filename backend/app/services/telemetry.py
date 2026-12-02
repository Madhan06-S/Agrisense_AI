import logging
from typing import Dict, Any, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc

from app.models.farm import Farm
from app.models.satellite_data import SatelliteData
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

    # 3. Latest measured NDVI stored for this farm (written at claim analysis).
    sat_res = await db.execute(
        select(SatelliteData)
        .where(SatelliteData.farm_id == farm_id, SatelliteData.ndvi.isnot(None))
        .order_by(desc(SatelliteData.acquisition_date))
        .limit(1)
    )
    sat_row = sat_res.scalars().first()

    if sat_row is not None:
        ndvi_val: Optional[float] = round(float(sat_row.ndvi), 2)
        acq_date: Optional[str] = sat_row.acquisition_date.strftime("%Y-%m-%d") if sat_row.acquisition_date else None
        sat_source: Optional[str] = sat_row.source or "Sentinel-2 L2A"
        sat_provenance = "measured"
        # VCI is a separate measurement; it is never derived from a single NDVI.
        vci_val: Optional[float] = round(float(sat_row.vci), 1) if sat_row.vci is not None else None
    else:
        ndvi_val = None
        vci_val = None
        acq_date = None
        sat_source = None
        sat_provenance = "unavailable"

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
