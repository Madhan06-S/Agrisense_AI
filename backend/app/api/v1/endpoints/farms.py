import asyncio
import json
import math
from typing import List, Optional
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from shapely.geometry import shape

from app.core.database import get_db
from app.core.security import require_farmer, get_current_user
from app.models.farm import Farm
from app.models.satellite_data import SatelliteData
from app.models.user import User
from app.schemas.farm import FarmCreate, FarmUpdate, FarmOut, FarmListOut

router = APIRouter(prefix="/farms", tags=["Farms"])


def _calculate_area_hectares(boundary_geojson: dict) -> float:
    """Calculate polygon area in hectares using Shapely with latitude correction."""
    if not boundary_geojson:
        return 0.0
    try:
        poly = shape(boundary_geojson)
        centroid = poly.centroid
        lat_rad = math.radians(centroid.y)
        m_lat = 111132.92
        m_lon = 111412.84 * math.cos(lat_rad)
        area_m2 = poly.area * m_lat * m_lon
        return round(area_m2 / 10000.0, 4)
    except Exception:
        return 0.0


def _parse_boundary_json(boundary_val) -> Optional[dict]:
    """Parse stored boundary value to GeoJSON dict."""
    if not boundary_val:
        return None
    if isinstance(boundary_val, dict):
        return boundary_val
    try:
        from geoalchemy2.shape import to_shape
        from shapely.geometry import mapping
        return mapping(to_shape(boundary_val))
    except Exception:
        pass
    try:
        return json.loads(str(boundary_val))
    except Exception:
        return None


async def _populate_satellite_reading(farm_id: int, boundary: Optional[dict]) -> None:
    """Fetch a real Sentinel-2 NDVI reading for a freshly registered farm.

    Runs outside the request so farm registration stays fast. Nothing is
    invented: when no usable scene exists the farm simply has no reading yet.
    """
    if not boundary:
        return
    try:
        from app.services.sentinel_ndvi import boundary_to_geojson, fetch_ndvi_readings_for_geometry
        from app.services.satellite_readings import record_farm_ndvi
        from app.core.database import AsyncSessionLocal
        import anyio
        import asyncio
        import logging

        geometry = boundary_to_geojson(boundary)
        if not geometry:
            return
        for attempt in range(3):
            try:
                readings = await anyio.to_thread.run_sync(fetch_ndvi_readings_for_geometry, geometry)
                if readings:
                    async with AsyncSessionLocal() as db:
                        for reading in readings:
                            await record_farm_ndvi(db, farm_id, reading)
                        await db.commit()
                    logging.getLogger(__name__).info("Populated %d NDVI readings for farm %d", len(readings), farm_id)
                    return
                logging.getLogger(__name__).warning("No NDVI readings for farm %d (attempt %d/3)", farm_id, attempt + 1)
            except Exception as exc:  # pragma: no cover - best effort background work
                logging.getLogger(__name__).warning("NDVI population failed for farm %d (attempt %d/3): %s", farm_id, attempt + 1, exc)
            if attempt < 2:
                await asyncio.sleep(5 * (attempt + 1))
    except Exception as exc:  # pragma: no cover - best effort background work
        import logging
        logging.getLogger(__name__).warning("NDVI population failed for farm %d: %s", farm_id, exc)


@router.post("", response_model=FarmOut, status_code=201)
@router.post("/", response_model=FarmOut, status_code=201)
async def create_farm(
    payload: FarmCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_farmer),
):
    boundary_geom = None
    if payload.boundary_geojson:
        try:
            from geoalchemy2.shape import from_shape
            poly = shape(payload.boundary_geojson)
            boundary_geom = from_shape(poly, srid=4326)
        except Exception:
            # SQLite/dev or missing geoalchemy2: store the GeoJSON as text so
            # downstream features (centroid, weather, NDVI) still work.
            try:
                boundary_geom = json.dumps(payload.boundary_geojson)
            except Exception:
                boundary_geom = None

    calculated_area = _calculate_area_hectares(payload.boundary_geojson) if payload.boundary_geojson else None

    farm = Farm(
        farmer_id=current_user.id,
        name=payload.name,
        crop_type=payload.crop_type,
        sowing_date=payload.sowing_date,
        insurance_policy_number=payload.insurance_policy_number,
        khasra_number=payload.khasra_number,
        state=payload.state,
        district=payload.district,
        taluka=payload.taluka,
        village=payload.village,
        boundary=boundary_geom,
        area_hectares=calculated_area,
    )

    db.add(farm)
    await db.commit()
    await db.refresh(farm)

    # Kick off a real satellite reading for the new boundary so telemetry,
    # NDVI and credit factors reflect the farm without waiting for a claim.
    background_tasks.add_task(_populate_satellite_reading, farm.id, payload.boundary_geojson)

    out = FarmOut.model_validate(farm)
    out.boundary_geojson = payload.boundary_geojson
    return out


@router.get("", response_model=List[FarmOut])
@router.get("/", response_model=List[FarmOut])
async def get_my_farms(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "farmer":
        raise HTTPException(status_code=403, detail="Only farmers can view farms")

    result = await db.execute(
        select(Farm).where(Farm.farmer_id == current_user.id)
    )
    farms = result.scalars().all()
    
    out_list = []
    for f in farms:
        item = FarmOut.model_validate(f)
        item.boundary_geojson = _parse_boundary_json(f.boundary)
        out_list.append(item)
    return out_list


@router.get("/nearby", response_model=List[FarmOut])
async def get_nearby_farms(
    lat: float,
    lon: float,
    radius_km: float = 10.0,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Farm))
    farms = result.scalars().all()
    out_list = []
    for f in farms:
        item = FarmOut.model_validate(f)
        item.boundary_geojson = _parse_boundary_json(f.boundary)
        out_list.append(item)
    return out_list


@router.get("/{farm_id}", response_model=FarmOut)
async def get_farm(
    farm_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Farm).where(Farm.id == farm_id))
    farm = result.scalar_one_or_none()
    if not farm:
        raise HTTPException(status_code=404, detail="Farm not found")

    if current_user.role == "farmer" and farm.farmer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")

    out = FarmOut.model_validate(farm)
    out.boundary_geojson = _parse_boundary_json(farm.boundary)
    return out


@router.put("/{farm_id}", response_model=FarmOut)
async def update_farm(
    farm_id: int,
    payload: FarmUpdate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_farmer),
):
    result = await db.execute(
        select(Farm).where(Farm.id == farm_id, Farm.farmer_id == current_user.id)
    )
    farm = result.scalar_one_or_none()
    if not farm:
        raise HTTPException(status_code=404, detail="Farm not found")

    for field, value in payload.model_dump(exclude_none=True, exclude={"boundary_geojson"}).items():
        setattr(farm, field, value)

    if payload.boundary_geojson:
        # Store the geometry the same way create_farm does (WKT text on SQLite, PostGIS geometry).
        try:
            from geoalchemy2.shape import from_shape

            farm.boundary = from_shape(shape(payload.boundary_geojson), srid=4326)
        except Exception:
            farm.boundary = json.dumps(payload.boundary_geojson)
        farm.area_hectares = _calculate_area_hectares(payload.boundary_geojson)
        background_tasks.add_task(_populate_satellite_reading, farm.id, payload.boundary_geojson)

    await db.commit()
    await db.refresh(farm)
    out = FarmOut.model_validate(farm)
    out.boundary_geojson = _parse_boundary_json(farm.boundary)
    return out


@router.delete("/{farm_id}", status_code=204)
async def delete_farm(
    farm_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_farmer),
):
    result = await db.execute(
        select(Farm).where(Farm.id == farm_id, Farm.farmer_id == current_user.id)
    )
    farm = result.scalar_one_or_none()
    if not farm:
        raise HTTPException(status_code=404, detail="Farm not found")
    await db.delete(farm)
    await db.commit()


@router.get("/{farm_id}/telemetry")
async def get_farm_telemetry_endpoint(
    farm_id: int,
    db: AsyncSession = Depends(get_db),
):
    from app.services.telemetry import get_unified_farm_telemetry
    telemetry = await get_unified_farm_telemetry(farm_id, db)
    if telemetry is None:
        raise HTTPException(status_code=404, detail="Farm not found")
    return telemetry



@router.post("/{farm_id}/refresh-satellite", status_code=202)
async def refresh_farm_satellite(
    farm_id: int,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_farmer),
):
    """Manually (re)fetch real Sentinel-2 NDVI for a farm, with retry."""
    result = await db.execute(
        select(Farm).where(Farm.id == farm_id, Farm.farmer_id == current_user.id)
    )
    farm = result.scalar_one_or_none()
    if not farm:
        raise HTTPException(status_code=404, detail="Farm not found")
    boundary = _parse_boundary_json(getattr(farm, "boundary", None) or getattr(farm, "boundary_geojson", None))
    background_tasks.add_task(_populate_satellite_reading, farm.id, boundary)
    return {"status": "pending", "farm_id": farm.id}


@router.get("/{farm_id}/ndvi-history")
async def get_farm_ndvi_history(
    farm_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_farmer),
):
    """Return the stored real Sentinel-2 NDVI readings for a farm, newest first."""
    result = await db.execute(
        select(Farm).where(Farm.id == farm_id, Farm.farmer_id == current_user.id)
    )
    farm = result.scalar_one_or_none()
    if not farm:
        raise HTTPException(status_code=404, detail="Farm not found")

    rows = await db.execute(
        select(SatelliteData)
        .where(SatelliteData.farm_id == farm_id)
        .order_by(SatelliteData.acquisition_date.desc())
    )
    items = rows.scalars().all()
    return [
        {
            "acquisition_date": r.acquisition_date,
            "ndvi": r.ndvi,
            "vci": getattr(r, "vci", None),
            "cloud_cover": getattr(r, "cloud_cover", None),
            "source": r.source,
        }
        for r in items
    ]
