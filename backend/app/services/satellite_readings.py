"""Persist measured satellite readings for a farm.

A claim analysis is the point where a real Sentinel-2 NDVI measurement is
obtained. Storing it here lets the claim record and the farm telemetry payload
report the same measurement instead of one of them refetching or guessing.
"""
import logging
from datetime import date
from typing import Any, Dict, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.satellite_data import SatelliteData

logger = logging.getLogger(__name__)


def _acquisition_date(raw: Any) -> Optional[date]:
    if isinstance(raw, date):
        return raw
    if not raw:
        return None
    try:
        return date.fromisoformat(str(raw)[:10])
    except ValueError:
        return None


async def record_farm_ndvi(
    db: AsyncSession, farm_id: int, reading: Dict[str, Any]
) -> Optional[SatelliteData]:
    """Store one real NDVI measurement, replacing any earlier row for that date."""
    ndvi = reading.get("ndvi_mean")
    acquired = _acquisition_date(reading.get("acquisition_date"))
    if ndvi is None or acquired is None:
        return None

    result = await db.execute(
        select(SatelliteData).where(
            SatelliteData.farm_id == farm_id,
            SatelliteData.acquisition_date == acquired,
        )
    )
    row = result.scalars().first()
    if row is None:
        row = SatelliteData(farm_id=farm_id, acquisition_date=acquired)
        db.add(row)

    row.ndvi = float(ndvi)
    row.source = reading.get("source") or "Sentinel-2 L2A"
    if reading.get("cloud_cover_pct") is not None:
        row.cloud_cover = float(reading["cloud_cover_pct"])

    await db.flush()
    return row
