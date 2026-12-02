"""Live Sentinel-2 NDVI for a farm boundary.

Reads only the parcel window from public Sentinel-2 Level-2A cloud-optimised
GeoTIFFs listed by the Earth Search STAC API (Element 84, no credentials
required) and computes NDVI from the red (B04) and near-infrared (B08) bands.
Pixels the scene classification marks as cloud, cloud shadow, cirrus, snow or
saturated are excluded.

Nothing is returned when no scene gives usable pixels: callers must report the
reading as unavailable instead of inventing one.
"""
import json
import logging
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Tuple

import numpy as np
import os
os.environ.setdefault("AWS_NO_SIGN_REQUEST", "YES")

logger = logging.getLogger(__name__)

EARTH_SEARCH_URL = "https://earth-search.aws.element84.com/v1/search"
SCENE_COLLECTION = "sentinel-2-l2a"
DEFAULT_LOOKBACK_DAYS = 120
MAX_SCENE_CLOUD_PCT = 20.0
MAX_CANDIDATE_SCENES = 3
NEAR_CLEAR_SCENE_CLOUD_PCT = 1.0
MIN_CLEAR_PARCEL_FRACTION = 0.25
MIN_VALID_PIXELS = 4

# Sentinel-2 L2A scene classification classes kept as clear ground:
# 2 dark area, 4 vegetation, 5 not vegetated, 6 water, 7 unclassified.
CLEAR_SCL_CLASSES = (2, 4, 5, 6, 7)

CACHE_TTL_SECONDS = 1800
EMPTY_CACHE_TTL_SECONDS = 60
_CACHE: Dict[str, Tuple[float, Optional[Dict[str, Any]]]] = {}


def boundary_to_geojson(raw_boundary: Any) -> Optional[Dict[str, Any]]:
    """Normalise a stored farm boundary (GeoJSON, WKT or WKB) to a GeoJSON geometry."""
    if raw_boundary is None:
        return None
    try:
        if isinstance(raw_boundary, dict):
            geom = raw_boundary
        elif hasattr(raw_boundary, "__geo_interface__"):
            geom = raw_boundary.__geo_interface__
        else:
            from shapely import wkb as shapely_wkb
            from shapely import wkt as shapely_wkt
            from shapely.geometry import mapping

            text = str(raw_boundary).strip()
            if not text:
                return None
            if text[:1] in "{[":
                geom = json.loads(text)
            elif text[:1].isalpha():
                # SQLite development databases store the boundary as WKT text.
                geom = mapping(shapely_wkt.loads(text))
            else:
                # PostGIS returns WKB hex.
                geom = mapping(shapely_wkb.loads(text, hex=True))

        if geom.get("type") == "Feature":
            geom = geom.get("geometry") or {}
        if geom.get("type") not in ("Polygon", "MultiPolygon") or not geom.get("coordinates"):
            return None
        return geom
    except Exception as e:
        logger.warning("Could not parse stored farm boundary: %s", e)
        return None


def _retry(call, attempts: int = 3, delay: float = 2.0):
    for attempt in range(attempts):
        try:
            return call()
        except Exception as e:
            if attempt == attempts - 1:
                raise
            logger.info("Retrying Sentinel-2 read after error: %s", e)
            time.sleep(delay)


def _search_scenes(geometry: Dict[str, Any], lookback_days: int) -> list:
    import requests

    end = datetime.now(timezone.utc)
    start = end - timedelta(days=lookback_days)
    body = {
        "intersects": geometry,
        "collections": [SCENE_COLLECTION],
        "datetime": f"{start.strftime('%Y-%m-%dT%H:%M:%SZ')}/{end.strftime('%Y-%m-%dT%H:%M:%SZ')}",
        "limit": MAX_CANDIDATE_SCENES + 2,
        "sortby": [{"field": "properties.datetime", "direction": "desc"}],
        "query": {"eo:cloud_cover": {"lt": MAX_SCENE_CLOUD_PCT}},
    }

    def call():
        response = requests.post(EARTH_SEARCH_URL, json=body, timeout=30)
        response.raise_for_status()
        return response.json().get("features", [])

    try:
        return _retry(call)
    except Exception as e:
        logger.warning("Sentinel-2 STAC search failed: %s", e)
        return []


def _open_clip(href: str, geometry: Dict[str, Any]):
    """Read the window covering the parcel, reprojecting the polygon to the raster CRS."""
    import rasterio
    from rasterio.mask import mask as rio_mask
    from rasterio.warp import transform_geom

    def call():
        with rasterio.open(href) as dataset:
            shapes = [transform_geom("EPSG:4326", dataset.crs, geometry)]
            data, transform = rio_mask(dataset, shapes, crop=True, filled=False)
            return data[0], transform, dataset.crs

    return _retry(call)


def _scene_scl_on_grid(href: str, shape: Tuple[int, int], transform, crs, scl_source=None) -> np.ndarray:
    """Align the 20 m scene classification onto the 10 m red/nir grid."""
    import rasterio
    from rasterio.warp import Resampling, reproject

    scl = np.zeros(shape, dtype="uint8")
    if scl_source is not None:
        scl_array, scl_transform, scl_crs = scl_source
        reproject(
            source=np.ma.filled(scl_array, 0),
            destination=scl,
            src_transform=scl_transform,
            src_crs=scl_crs,
            dst_transform=transform,
            dst_crs=crs,
            resampling=Resampling.nearest,
        )
        return scl

    def call():
        with rasterio.open(href) as source:
            reproject(
                source=rasterio.band(source, 1),
                destination=scl,
                src_transform=source.transform,
                src_crs=source.crs,
                dst_transform=transform,
                dst_crs=crs,
                resampling=Resampling.nearest,
            )
            return scl

    return _retry(call)


def _clear_fraction(scl) -> float:
    """Fraction of the parcel that the scene classification marks as clear ground."""
    scl_arr = np.ma.filled(scl, 0)
    inside = ~np.ma.getmaskarray(scl)
    if int(inside.sum()) == 0:
        return 0.0
    clear = inside & np.isin(scl_arr, CLEAR_SCL_CLASSES)
    return float(clear.sum()) / float(inside.sum())


def _scene_ndvi(feature: Dict[str, Any], geometry: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    assets = feature.get("assets") or {}
    if not all(key in assets for key in ("red", "nir", "scl")):
        return None

    properties = feature.get("properties") or {}
    scene_cloud = float(properties.get("eo:cloud_cover", 100.0))

    # One range request per band is the dominant cost. A practically cloud-free
    # tile (Sentinel-2 L2A scene cloud under 1%) needs no classification check,
    # so only cloudy scenes pay for the extra SCL read.
    scl = None
    scl_transform = None
    scl_crs = None
    if scene_cloud >= NEAR_CLEAR_SCENE_CLOUD_PCT:
        scl, scl_transform, scl_crs = _open_clip(assets["scl"]["href"], geometry)
        if _clear_fraction(scl) < MIN_CLEAR_PARCEL_FRACTION:
            logger.info(
                "Sentinel-2 scene %s is cloudy over the parcel; trying an earlier scene",
                feature.get("id"),
            )
            return None

    red, transform, crs = _open_clip(assets["red"]["href"], geometry)
    nir, _, _ = _open_clip(assets["nir"]["href"], geometry)
    if nir.shape != red.shape:
        logger.info("Sentinel-2 band grids differ for %s; skipping scene", feature.get("id"))
        return None

    red_arr = np.ma.filled(red, 0).astype("float32")
    nir_arr = np.ma.filled(nir, 0).astype("float32")
    valid = ~(np.ma.getmaskarray(red) | np.ma.getmaskarray(nir))
    valid &= (red_arr > 0) & (nir_arr > 0)

    if scl is not None:
        scl_on_grid = _scene_scl_on_grid(assets["scl"]["href"], red.shape, transform, crs, (scl, scl_transform, scl_crs) if scl is not None else None)
        valid &= np.isin(scl_on_grid, CLEAR_SCL_CLASSES)

    pixels = int(valid.sum())
    if pixels < MIN_VALID_PIXELS:
        return None

    red_valid = red_arr[valid]
    nir_valid = nir_arr[valid]
    ndvi = (nir_valid - red_valid) / np.maximum(nir_valid + red_valid, 1e-6)
    properties = feature.get("properties") or {}
    acquired = properties.get("datetime") or ""

    return {
        "ndvi_mean": round(float(np.mean(ndvi)), 3),
        "ndvi_median": round(float(np.median(ndvi)), 3),
        "ndvi_pixels": pixels,
        "acquisition_date": acquired[:10] or None,
        "cloud_cover_pct": round(float(properties.get("eo:cloud_cover", 0.0)), 2),
        "scene_id": feature.get("id"),
        "source": "Sentinel-2 L2A",
        "provenance": "live",
    }


def fetch_ndvi_readings_for_geometry(
    geometry: Dict[str, Any],
    lookback_days: int = DEFAULT_LOOKBACK_DAYS,
    max_readings: int = MAX_CANDIDATE_SCENES,
) -> list:
    """Return up to ``max_readings`` real Sentinel-2 NDVI readings for a polygon.

    Unlike :func:`fetch_ndvi_for_geometry` (which returns only the newest usable
    scene), this collects every usable scene in the lookback window so callers
    that need a short NDVI history (e.g. soil-health trend) get real data
    instead of a single point.
    """
    if not geometry:
        return []

    readings: list = []
    seen_dates = set()
    for feature in _search_scenes(geometry, lookback_days)[:max_readings + 2]:
        if len(readings) >= max_readings:
            break
        try:
            reading = _scene_ndvi(feature, geometry)
        except Exception as e:
            logger.warning("Sentinel-2 NDVI read failed for %s: %s", feature.get("id"), e)
            continue
        if not reading:
            continue
        acquired = (reading.get("acquisition_date") or "")[:10]
        if acquired and acquired in seen_dates:
            continue
        if acquired:
            seen_dates.add(acquired)
        readings.append(reading)

    return readings



def fetch_ndvi_for_geometry(
    geometry: Dict[str, Any],
    lookback_days: int = DEFAULT_LOOKBACK_DAYS,
) -> Optional[Dict[str, Any]]:
    """Latest usable Sentinel-2 NDVI for a GeoJSON polygon, or None if there is none.

    Among the most recent low-cloud scenes that cover the parcel, the one with the
    most cloud-free pixels over the boundary is used.
    """
    if not geometry:
        return None

    cache_key = json.dumps(geometry, sort_keys=True)
    cached = _CACHE.get(cache_key)
    if cached is not None:
        saved_at, value = cached
        ttl = CACHE_TTL_SECONDS if value is not None else EMPTY_CACHE_TTL_SECONDS
        if time.time() - saved_at < ttl:
            return value

    readings = fetch_ndvi_readings_for_geometry(geometry, lookback_days, max_readings=1)
    best = readings[0] if readings else None

    _CACHE[cache_key] = (time.time(), best)
    return best
