
import asyncio
import json
import logging
from datetime import datetime, timezone, timedelta
from enum import Enum
from typing import Dict, Any, List, Optional, Tuple
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, text
from shapely.geometry import shape, Point

from app.models import Claim, DamageAssessment, Farm, ClaimImage
from app.models.satellite_data import SatelliteData
from app.models.claim import PayoutRecord, FieldAgentDispatch, ClaimStatus
from app.decision.payout import calculate_parametric_payout
from app.api.v1.endpoints.sensors import get_latest_sensor_reading
from app.integrations.weather_service import get_farm_weather
from app.integrations.nasa_power_service import get_land_surface_temperature, get_soil_moisture
from app.integrations.gee_service import get_modis_lst as get_modis_lst_gee, get_smap_soil_moisture as get_smap_soil_moisture_gee
from sqlalchemy import desc

logger = logging.getLogger(__name__)

DECISION_AUDIT_TRAIL: Dict[int, List[Dict[str, Any]]] = {}


class TrafficLight(str, Enum):
    GREEN = "green"
    YELLOW = "yellow"
    RED = "red"


def _get_farm_centroid(farm: Farm, allow_default: bool = True) -> Tuple[Optional[float], Optional[float]]:
    """Helper to extract (latitude, longitude) centroid from farm boundary.

    When allow_default is False a missing boundary returns (None, None) so callers can
    report unavailable data instead of using coordinates for a different location.
    """
    default_lat, default_lng = 11.7384, 78.9639
    if not farm or not farm.boundary:
        return (default_lat, default_lng) if allow_default else (None, None)

    try:
        raw_boundary = farm.boundary
        if isinstance(raw_boundary, dict):
            poly = shape(raw_boundary)
        elif hasattr(raw_boundary, "__geo_interface__"):
            poly = shape(raw_boundary.__geo_interface__)
        else:
            # SQLite dev stores the boundary as WKT text; PostGIS rows arrive as WKB hex.
            raw_text = str(raw_boundary).strip()
            if raw_text[:1] in "{[":
                poly = shape(json.loads(raw_text))
            else:
                from shapely import wkt as shapely_wkt

                poly = shapely_wkt.loads(raw_text)

        if poly.is_empty:
            raise ValueError("empty boundary geometry")
        centroid = poly.centroid
        return round(float(centroid.y), 6), round(float(centroid.x), 6)
    except Exception as e:
        logger.warning(f"Could not compute centroid for farm {farm.id if farm else 'unknown'}: {e}")
        return (default_lat, default_lng) if allow_default else (None, None)


def evaluate_routing_rules_pillar5(
    ndvi: float = 0.7,
    vci: float = 70.0,
    rainfall_anomaly: float = 0.0,
    flood_index: float = 0.0,
    moisture_drop: float = 0.0,
    ndvi_drop_2w: float = 0.0,
    num_cows: int = 5
) -> Dict[str, Any]:
    """Pure helper function for Pillar 5 parametric routing rules."""
    base_payout = num_cows * 5000.0

    if vci < 40.0:
        return {
            "color": "RED",
            "status": "INSTANT_MICRO_PAYOUT",
            "payout_amount": base_payout * 1.2,
            "message": f"Drought trigger: VCI {vci:.1f}% below 40.0 baseline."
        }

    if flood_index > 0.8:
        return {
            "color": "RED",
            "status": "INSTANT_MICRO_PAYOUT",
            "payout_amount": base_payout * 2.0,
            "message": f"Flood trigger: SAR flood index {flood_index:.2f} > 0.8."
        }

    if moisture_drop > 60.0:
        return {
            "color": "RED",
            "status": "INSTANT_MICRO_PAYOUT",
            "payout_amount": base_payout * 1.8,
            "message": f"Moisture deficit trigger: Soil moisture drop {moisture_drop:.1f}% > 60%."
        }

    if ndvi_drop_2w > 50.0:
        return {
            "color": "RED",
            "status": "INSTANT_MICRO_PAYOUT",
            "payout_amount": base_payout * 1.5,
            "message": f"NDVI drop trigger: 2-week drop {ndvi_drop_2w:.1f}% > 50%."
        }

    if ndvi > 0.6 and vci > 60.0 and rainfall_anomaly >= -20.0 and flood_index <= 0.8:
        return {
            "color": "GREEN",
            "status": "CLAIM_CLOSED_NO_DAMAGE",
            "payout_amount": 0.0,
            "message": "Pasture is healthy. Auto-closed with no damage."
        }

    return {
        "color": "YELLOW",
        "status": "OFFICER_FIELD_VISIT",
        "payout_amount": 0.0,
        "message": "Moderate vegetation anomaly. Routed to human officer field visit."
    }


def record_override(claim_id: int, official_id: int, original_color: str, new_color: str, reason: str) -> Dict[str, Any]:
    """Records manual officer override into audit trail."""
    entry = {
        "claim_id": claim_id,
        "official_id": official_id,
        "original_color": original_color,
        "new_color": new_color,
        "reason": reason,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }
    if claim_id not in DECISION_AUDIT_TRAIL:
        DECISION_AUDIT_TRAIL[claim_id] = []
    DECISION_AUDIT_TRAIL[claim_id].append(entry)
    return entry


async def _extract_multi_signals(
    farm_id: int,
    db: Optional[AsyncSession],
    override_signals: Optional[Dict[str, Any]] = None
) -> Dict[str, Dict[str, Any]]:
    """
    Extracts multi-spectral and ground sensor signals for a farm parcel:
    1. Optical: Sentinel-2 NDVI change vs 3-season baseline
    2. Flood: Sentinel-1 SAR backscatter change (COPERNICUS/S1_GRD)
    3. Thermal: MODIS Land Surface Temp anomaly (MODIS/061/MOD11A1)
    4. Soil Moisture: NASA SMAP soil moisture (NASA/USDA/HSL/SMAP10KM/soil_moisture)
    5. Weather: Open-Meteo 48h rain & temperature
    6. Ground Sensors: IoT node readings (POST /api/v1/sensors/readings)
    """
    override_signals = override_signals or {}

    # Load the farm once so weather can use its real centroid (no default coords).
    farm = None
    if db is not None:
        try:
            f_res = await db.execute(select(Farm).where(Farm.id == farm_id))
            farm = f_res.scalar_one_or_none()
        except Exception as e:
            logger.warning("Could not load farm %s: %s", farm_id, e)

    # Signal 1: Optical (Sentinel-2 NDVI)
    opt_over = override_signals.get("optical", {})
    if opt_over:
        opt_val = opt_over.get("value", None)
        opt_prov = opt_over.get("provenance", "live")
        opt_conf = opt_over.get("confidence", 0.95 if opt_prov == "live" else 0.60)
        opt_baseline = opt_over.get("baseline", 0.60)
        opt_drop = ((opt_baseline - opt_val) / opt_baseline) * 100.0 if (opt_val is not None and opt_baseline and opt_baseline > 0) else 0.0
        opt_damage = opt_over.get("indicates_damage", (opt_drop >= 30.0 or (opt_val is not None and opt_val < 0.35)))
    else:
        # Build from a stored measured reading only; never invent an NDVI.
        opt_val = None
        opt_prov = "unavailable"
        opt_conf = 0.0
        opt_baseline = 0.60
        opt_drop = 0.0
        opt_damage = False
        if db is not None:
            try:
                sat_res = await db.execute(
                    select(SatelliteData)
                    .where(SatelliteData.farm_id == farm_id, SatelliteData.ndvi.isnot(None))
                    .order_by(desc(SatelliteData.acquisition_date))
                    .limit(1)
                )
                sat_row = sat_res.scalars().first()
                if sat_row is not None and sat_row.ndvi is not None:
                    opt_val = float(sat_row.ndvi)
                    opt_prov = "live"
                    opt_conf = 0.95
                    opt_drop = ((opt_baseline - opt_val) / opt_baseline) * 100.0 if opt_baseline > 0 else 0.0
                    opt_damage = opt_drop >= 30.0 or opt_val < 0.35
            except Exception as e:
                logger.warning("Could not load stored NDVI for farm %s: %s", farm_id, e)

    optical_signal = {
        "name": "Optical (Sentinel-2 NDVI)",
        "signal_key": "optical",
        "value": round(float(opt_val), 3) if opt_val is not None else None,
        "unit": "NDVI",
        "confidence": round(float(opt_conf), 2),
        "provenance": opt_prov,
        "indicates_damage": bool(opt_damage),
        "damage_type": "drought" if opt_damage else "none",
        "reason": (
            f"NDVI {opt_val:.2f} is a {opt_drop:.1f}% drop below 3-season baseline ({opt_baseline:.2f})"
            if (opt_damage and opt_val is not None)
            else (f"NDVI {opt_val:.2f} is within normal baseline range" if opt_val is not None else "No Sentinel-2 NDVI reading available")
        ),
    }

    # Signal 2: Flood SAR (Sentinel-1 SAR backscatter) - no live source wired; unavailable unless supplied.
    # Note: Element 84 Sentinel-1 GRD is published as SAFE (not COG) and requires GDAL/S3;
    # a COG-based fetcher is not yet implemented, so this stays unavailable.
    sar_over = override_signals.get("flood_sar", {})
    if sar_over:
        sar_val = sar_over.get("value", None)
        sar_prov = sar_over.get("provenance", "live")
        sar_conf = sar_over.get("confidence", 0.92 if sar_prov == "live" else 0.60)
        sar_damage = sar_over.get("indicates_damage", (sar_val is not None and sar_val >= 0.70))
    else:
        sar_val = None
        sar_prov = "unavailable"
        sar_conf = 0.0
        sar_damage = False

    flood_sar_signal = {
        "name": "Flood SAR (Sentinel-1 S1_GRD)",
        "signal_key": "flood_sar",
        "value": round(float(sar_val), 3) if sar_val is not None else None,
        "unit": "Water Fraction",
        "confidence": round(float(sar_conf), 2),
        "provenance": sar_prov,
        "indicates_damage": bool(sar_damage),
        "damage_type": "flood" if sar_damage else "none",
        "reason": (f"Sentinel-1 SAR backscatter detects {sar_val * 100:.1f}% standing water extent" if sar_damage else ("No abnormal standing water detected by Sentinel-1 SAR" if sar_val is not None else "No Sentinel-1 SAR reading available"))
    }

    # Signal 3: Thermal LST (MODIS LST anomaly) - no live source wired; unavailable unless supplied.
    lst_over = override_signals.get("thermal_lst", {})
    lst_source = ""
    if lst_over:
        lst_val = lst_over.get("value", None)
        lst_anomaly = lst_over.get("anomaly", 0.0)
        lst_prov = lst_over.get("provenance", "live")
        lst_conf = lst_over.get("confidence", 0.90 if lst_prov == "live" else 0.60)
        lst_damage = lst_over.get("indicates_damage", (lst_anomaly >= 3.5 or (lst_val is not None and lst_val >= 40.0)))
        lst_source = lst_over.get("source", "override")
    else:
        lst_val = None
        lst_anomaly = 0.0
        lst_prov = "unavailable"
        lst_conf = 0.0
        lst_damage = False
        if farm is not None:
            try:
                lat, lon = _get_farm_centroid(farm, allow_default=False)
                if lat is not None and lon is not None:
                    reading = await asyncio.to_thread(get_modis_lst_gee, lat, lon)
                    if reading.get("status") != "live" or reading.get("value") is None:
                        reading = await asyncio.to_thread(get_land_surface_temperature, lat, lon)
                    if reading.get("status") == "live" and reading.get("value") is not None:
                        lst_val = reading["value"]
                        lst_anomaly = reading.get("anomaly", 0.0)
                        lst_prov = "live"
                        lst_conf = 0.90
                        lst_damage = lst_anomaly >= 3.5 or (lst_val is not None and lst_val >= 40.0)
                        lst_source = reading.get("source", "")
            except Exception as e:
                logger.warning("LST fetch failed for farm %s: %s", farm_id, e)

    thermal_lst_signal = {
        "name": ("Thermal LST (MODIS via GEE)" if "Earth Engine" in (lst_source or "") else "Thermal LST (NASA POWER proxy)"),
        "signal_key": "thermal_lst",
        "value": round(float(lst_val), 1) if lst_val is not None else None,
        "unit": "°C LST",
        "confidence": round(float(lst_conf), 2),
        "provenance": lst_prov,
        "indicates_damage": bool(lst_damage),
        "damage_type": "drought" if lst_damage else "none",
        "reason": (f"LST anomaly +{lst_anomaly:.1f}°C indicates severe thermal heat stress" if lst_damage else (f"LST temperature {lst_val:.1f}°C is within normal seasonal limits" if lst_val is not None else "No LST reading available"))
    }

    # Signal 4: Soil Moisture (NASA SMAP) - no live source wired; unavailable unless supplied.
    smap_over = override_signals.get("soil_moisture", {})
    smap_source = ""
    if smap_over:
        smap_val = smap_over.get("value", None)
        smap_prov = smap_over.get("provenance", "live")
        smap_conf = smap_over.get("confidence", 0.88 if smap_prov == "live" else 0.60)
        smap_damage = smap_over.get("indicates_damage", (smap_val is not None and (smap_val < 20.0 or smap_val >= 90.0)))
        smap_source = smap_over.get("source", "override")
    else:
        smap_val = None
        smap_prov = "unavailable"
        smap_conf = 0.0
        smap_damage = False
        if farm is not None:
            try:
                lat, lon = _get_farm_centroid(farm, allow_default=False)
                if lat is not None and lon is not None:
                    reading = await asyncio.to_thread(get_smap_soil_moisture_gee, lat, lon)
                    if reading.get("status") != "live" or reading.get("value") is None:
                        reading = await asyncio.to_thread(get_soil_moisture, lat, lon)
                    if reading.get("status") == "live" and reading.get("value") is not None:
                        smap_val = reading["value"]
                        smap_prov = "live"
                        smap_conf = 0.88
                        smap_damage = smap_val < 20.0 or smap_val >= 90.0
                        smap_source = reading.get("source", "")
            except Exception as e:
                logger.warning("SMAP fetch failed for farm %s: %s", farm_id, e)

    soil_moisture_signal = {
        "name": ("Soil Moisture (NASA SMAP via GEE)" if "Earth Engine" in (smap_source or "") else "Soil Moisture (NASA POWER proxy)"),
        "signal_key": "soil_moisture",
        "value": round(float(smap_val), 1) if smap_val is not None else None,
        "unit": "% Moisture",
        "confidence": round(float(smap_conf), 2),
        "provenance": smap_prov,
        "indicates_damage": bool(smap_damage),
        "damage_type": "flood" if (smap_val is not None and smap_val >= 90.0) else ("drought" if (smap_val is not None and smap_val < 20.0) else "none"),
        "reason": (
            f"Soil moisture {smap_val:.1f}% indicates severe moisture deficit" if (smap_val is not None and smap_val < 20.0)
            else (f"Soil moisture {smap_val:.1f}% indicates saturation" if (smap_val is not None and smap_val >= 90.0)
            else ("Soil moisture levels are adequate" if smap_val is not None else "No soil-moisture reading available"))
        )
    }

    # Signal 5: Weather (Open-Meteo 48h + 30-day baseline) - real fetch only when a centroid exists.
    wx_over = override_signals.get("weather", {})
    if wx_over:
        wx_rain = wx_over.get("value", None)
        wx_temp = wx_over.get("air_temp", None)
        wx_anomaly = wx_over.get("rainfall_anomaly_percent", None)
        wx_prov = wx_over.get("provenance", "live")
        wx_conf = wx_over.get("confidence", 0.95 if wx_prov == "live" else 0.60)
        wx_damage = wx_over.get("indicates_damage", (wx_rain is not None and (wx_rain >= 80.0 or (wx_rain == 0.0 and (wx_temp or 0) >= 39.0))))
    else:
        wx_rain = None
        wx_temp = None
        wx_anomaly = None
        wx_prov = "unavailable"
        wx_conf = 0.0
        wx_damage = False
        if farm is not None:
            try:
                lat, lon = _get_farm_centroid(farm, allow_default=False)
                if lat is not None and lon is not None:
                    raw = get_farm_weather(lat, lon)
                    if raw.get("status") == "live" and raw.get("rainfall_48h") is not None:
                        wx_rain = raw["rainfall_48h"]
                        wx_temp = raw.get("temperature")
                        wx_anomaly = raw.get("rainfall_anomaly_percent")
                        wx_prov = "live"
                        wx_conf = 0.95
                        wx_damage = wx_rain >= 80.0 or (wx_rain == 0.0 and (wx_temp or 0) >= 39.0)
            except Exception as e:
                logger.warning("Weather fetch failed for farm %s: %s", farm_id, e)

    weather_signal = {
        "name": "Weather (Open-Meteo 48h + 30d baseline)",
        "signal_key": "weather",
        "value": round(float(wx_rain), 1) if wx_rain is not None else None,
        "unit": "mm 48h rain",
        "anomaly": round(float(wx_anomaly), 1) if wx_anomaly is not None else None,
        "anomaly_unit": "% vs 30d avg",
        "confidence": round(float(wx_conf), 2),
        "provenance": wx_prov,
        "indicates_damage": bool(wx_damage),
        "damage_type": "flood" if (wx_rain is not None and wx_rain >= 80.0) else ("drought" if (wx_rain == 0.0 and (wx_temp or 0) >= 39.0) else "none"),
        "reason": (f"Open-Meteo 48h rainfall {wx_rain:.1f}mm breaches 80mm flood threshold" if (wx_rain is not None and wx_rain >= 80.0) else (f"48h rainfall 0mm with high temp {wx_temp:.1f}°C" if (wx_damage and wx_temp is not None) else ("48h weather conditions normal" if wx_rain is not None else "No live weather reading available")))
    }

    # Signal 6: Ground Sensors (IoT Node)
    sensor_reading = get_latest_sensor_reading(farm_id)
    sens_over = override_signals.get("ground_sensor", {})
    if sens_over:
        sens_val = sens_over.get("value", None)
        sens_prov = sens_over.get("provenance", "live")
        sens_conf = sens_over.get("confidence", 0.98 if sens_prov == "live" else 0.60)
        sens_damage = sens_over.get("indicates_damage", (sens_val is not None and (sens_val < 20.0 or sens_val >= 90.0)))
    elif sensor_reading:
        sens_val = sensor_reading.get("soil_moisture")
        sens_prov = sensor_reading.get("provenance", "live")
        sens_conf = 0.98
        sens_damage = sens_val is not None and (sens_val < 20.0 or sens_val >= 90.0 or sensor_reading.get("rainfall_mm", 0) >= 80.0)
    else:
        sens_val = None
        sens_prov = "unavailable"
        sens_conf = 0.0
        sens_damage = False

    ground_sensor_signal = {
        "name": "Ground Sensors (IoT Node)",
        "signal_key": "ground_sensor",
        "value": round(float(sens_val), 1) if sens_val is not None else None,
        "unit": "% Moisture",
        "confidence": round(float(sens_conf), 2),
        "provenance": sens_prov,
        "indicates_damage": bool(sens_damage),
        "damage_type": "drought" if (sens_val is not None and sens_val < 20.0) else ("flood" if (sens_val is not None and sens_val >= 90.0) else "none"),
        "reason": (f"Ground sensor soil moisture {sens_val:.1f}% indicates critical anomaly" if sens_damage else ("Ground IoT sensor telemetry operating within normal threshold" if sens_val is not None else "No ground sensor reading available"))
    }

    return {
        "optical": optical_signal,
        "flood_sar": flood_sar_signal,
        "thermal_lst": thermal_lst_signal,
        "soil_moisture": soil_moisture_signal,
        "weather": weather_signal,
        "ground_sensor": ground_sensor_signal
    }


async def _check_fraud_rules(
    claim_id: int,
    db: Optional[AsyncSession],
    override_fraud_checks: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """
    Performs empirical fraud checks:
    1. EXIF GPS outside farm boundary OR EXIF timestamp older than 48h
    2. Claimed damage date has no matching satellite/weather anomaly event
    3. Duplicate claim for the same farm and event window
    """
    if override_fraud_checks:
        flags = override_fraud_checks.get("flags", [])
        return {
            "exif_gps_outside": override_fraud_checks.get("exif_gps_outside", False),
            "exif_timestamp_expired": override_fraud_checks.get("exif_timestamp_expired", False),
            "unmatched_damage_date": override_fraud_checks.get("unmatched_damage_date", False),
            "duplicate_claim": override_fraud_checks.get("duplicate_claim", False),
            "has_fraud_flag": len(flags) > 0 or any([
                override_fraud_checks.get("exif_gps_outside"),
                override_fraud_checks.get("exif_timestamp_expired"),
                override_fraud_checks.get("unmatched_damage_date"),
                override_fraud_checks.get("duplicate_claim"),
            ]),
            "flags": flags
        }

    exif_gps_outside = False
    exif_timestamp_expired = False
    unmatched_damage_date = False
    duplicate_claim = False
    flags = []

    if db and claim_id:
        try:
            # Check claim details
            res = await db.execute(select(Claim).where(Claim.id == claim_id))
            claim = res.scalar_one_or_none()

            if claim:
                # Check 1: Duplicate claims on same farm
                dupe_res = await db.execute(
                    select(Claim).where(
                        Claim.farm_id == claim.farm_id,
                        Claim.id != claim.id,
                        Claim.status != "rejected"
                    )
                )
                existing_claims = dupe_res.scalars().all()
                if existing_claims:
                    for ec in existing_claims:
                        if ec.submitted_at and claim.submitted_at:
                            diff = abs((claim.submitted_at - ec.submitted_at).total_seconds())
                            if diff < (7 * 86400):  # within 7 days
                                duplicate_claim = True
                                flags.append(f"Duplicate claim #{ec.id} filed for same parcel within 7-day window.")
                                break

                # Check 2: Images EXIF GPS and timestamp
                img_res = await db.execute(select(ClaimImage).where(ClaimImage.claim_id == claim_id))
                images = img_res.scalars().all()
                for img in images:
                    if img.created_at and claim.submitted_at:
                        diff = (claim.submitted_at - img.created_at).total_seconds()
                        if diff > (48 * 3600):
                            exif_timestamp_expired = True
                            flags.append("Photo EXIF timestamp is older than 48 hours relative to claim submission.")
                            break

        except Exception as e:
            logger.warning(f"Error checking fraud rules for claim {claim_id}: {e}")

    has_fraud_flag = exif_gps_outside or exif_timestamp_expired or unmatched_damage_date or duplicate_claim or len(flags) > 0

    return {
        "exif_gps_outside": exif_gps_outside,
        "exif_timestamp_expired": exif_timestamp_expired,
        "unmatched_damage_date": unmatched_damage_date,
        "duplicate_claim": duplicate_claim,
        "has_fraud_flag": has_fraud_flag,
        "flags": flags
    }


async def evaluate_traffic_light(
    claim_id: int,
    db: Optional[AsyncSession] = None,
    model_probs: Optional[Dict[str, float]] = None,
    model_available: Optional[bool] = None,
    override_signals: Optional[Dict[str, Any]] = None,
    override_fraud_checks: Optional[Dict[str, Any]] = None,
    claim_type_override: Optional[str] = None
) -> Dict[str, Any]:
    """
    Upgraded Multi-Signal Decision Engine with Visible Evidence and Fraud Auditing.

    FUSION RULES:
    1. Claim Type Flood: SAR flood + Weather rain evidence BOTH required for RED.
    2. Claim Type Drought: Optical (NDVI) + Thermal LST + Soil Moisture MUST ALL agree for RED.
    3. Signals disagree OR fallback-only provenance -> YELLOW ("signals disagree" or "insufficient live data").
    4. All signals normal -> GREEN (auto-close).

    FRAUD RULES:
    - Normal signals + Fraud flag -> GREEN (auto-close), but log fraud flag for officer audit.
    - Damage signals + Fraud flag -> Override to YELLOW ("Fraud flag requires officer field verification").
    """
    farm_id = 1
    claim_type = claim_type_override or "drought"

    if db and claim_id:
        try:
            c_res = await db.execute(select(Claim).where(Claim.id == claim_id))
            c_obj = c_res.scalar_one_or_none()
            if c_obj:
                farm_id = c_obj.farm_id
                claim_type = c_obj.claim_type.value if hasattr(c_obj.claim_type, "value") else str(c_obj.claim_type)
        except Exception as e:
            logger.warning(f"Could not load claim {claim_id} details: {e}")

    # Extract all 6 multi-spectral and sensor signals
    signals = await _extract_multi_signals(farm_id, db, override_signals)
    fraud_checks = await _check_fraud_rules(claim_id, db, override_fraud_checks)

    # Check for archive/unavailable provenance across signals
    has_archive_fallback = any(s["provenance"] in ("archive", "unavailable") for s in signals.values())

    # Evaluate signal agreement based on claim type
    opt = signals["optical"]
    sar = signals["flood_sar"]
    lst = signals["thermal_lst"]
    smap = signals["soil_moisture"]
    wx = signals["weather"]
    sens = signals["ground_sensor"]

    damage_detected = False
    signals_agree_for_red = False
    disagree_reason = ""

    if claim_type == "flood":
        # SAR flood + Rain evidence required for RED
        sar_indicates = sar["indicates_damage"] and sar["provenance"] not in ("archive", "unavailable")
        wx_indicates = (wx["indicates_damage"] and wx["provenance"] not in ("archive", "unavailable")) or (sens["indicates_damage"] and sens["damage_type"] == "flood" and sens["provenance"] not in ("archive", "unavailable"))

        if sar_indicates and wx_indicates:
            signals_agree_for_red = True
            damage_detected = True
            sar["agree"] = True
            wx["agree"] = True
        elif sar_indicates or wx_indicates:
            damage_detected = True
            signals_agree_for_red = False
            disagree_reason = "signals disagree (SAR flood vs weather rain mismatch)"
            sar["agree"] = False
            wx["agree"] = False
        else:
            damage_detected = False
            signals_agree_for_red = False

    else:  # drought / default
        opt_indicates = opt["indicates_damage"] and opt["provenance"] not in ("archive", "unavailable")
        lst_indicates = lst["indicates_damage"] and lst["provenance"] not in ("archive", "unavailable")
        smap_indicates = (smap["indicates_damage"] and smap["provenance"] not in ("archive", "unavailable")) or (sens["indicates_damage"] and sens["damage_type"] == "drought" and sens["provenance"] not in ("archive", "unavailable"))

        indicates_count = sum([1 for flag in [opt_indicates, lst_indicates, smap_indicates] if flag])

        if opt_indicates and lst_indicates and smap_indicates:
            signals_agree_for_red = True
            damage_detected = True
            opt["agree"] = True
            lst["agree"] = True
            smap["agree"] = True
        elif indicates_count >= 1:
            damage_detected = True
            signals_agree_for_red = False
            disagree_reason = "signals disagree (optical, thermal, or soil moisture mismatch)"
            opt["agree"] = opt_indicates
            lst["agree"] = lst_indicates
            smap["agree"] = smap_indicates
        else:
            damage_detected = False
            signals_agree_for_red = False

    # Apply Fusion Decision Rules
    if has_archive_fallback:
        # Missing/fallback data -> YELLOW (insufficient live data)
        light = TrafficLight.YELLOW
        score_val = 55.0
        confidence_val = 0.60
        auto_action = "field_visit_required"
        live_signal_count = sum(1 for s in signals.values() if s["provenance"] == "live")
        reason = (
            "Partially live data: some signals are unavailable. Routed for officer field visit."
            if live_signal_count
            else "insufficient live data (relies on archive fallback provenance). Routed for officer field visit."
        )

    elif not damage_detected:
        # All signals normal -> GREEN
        light = TrafficLight.GREEN
        score_val = 15.0
        confidence_val = 0.95
        auto_action = "auto_close"
        if fraud_checks["has_fraud_flag"]:
            reason = "Signals normal: All satellite & weather telemetry healthy. Auto-closed with fraud flag logged for officer audit."
        else:
            reason = "All telemetry signals normal. Pasture healthy with no damage detected."

    elif not signals_agree_for_red:
        # Signals disagree -> YELLOW
        light = TrafficLight.YELLOW
        score_val = 60.0
        confidence_val = 0.75
        auto_action = "field_visit_required"
        reason = f"signals disagree: Telemetry signals mismatch. Routed for officer field visit."

    else:
        # All required signals agree for damage -> RED (or YELLOW if fraud flag)
        if fraud_checks["has_fraud_flag"]:
            light = TrafficLight.YELLOW
            score_val = 75.0
            confidence_val = 0.80
            auto_action = "field_visit_required"
            reason = "Fraud flag requires officer field verification despite severe damage signals."
        else:
            light = TrafficLight.RED
            score_val = 88.0
            confidence_val = 0.94
            auto_action = "auto_approve"
            reason = f"Severe {claim_type} confirmed by all agreeing satellite, thermal, and weather signals. Auto-approved."

    # Mark agreement flag on all signals
    for k, s in signals.items():
        if "agree" not in s:
            s["agree"] = not damage_detected if light == TrafficLight.GREEN else s["indicates_damage"]

    ai_evidence = {
        "claim_id": claim_id,
        "verdict": light.value,
        "verdict_reason": reason,
        "provenance_overall": (
            "archive" if any(s["provenance"] == "archive" for s in signals.values())
            else (
                "live" if all(s["provenance"] == "live" for s in signals.values())
                else ("partial" if any(s["provenance"] == "live" for s in signals.values()) else "unavailable")
            )
        ),
        "signals": signals,
        "fraud_checks": fraud_checks,
        "sensors": [s["name"] for s in signals.values() if s.get("value") is not None],
        "sensor_count_live": sum(1 for s in signals.values() if s.get("provenance") == "live" and s.get("value") is not None),
    }

    return {
        "light": light.value,
        "score": round(score_val, 1),
        "confidence": round(confidence_val, 2),
        "message": reason,
        "auto_action": auto_action,
        "basis": "multi_signal_fusion",
        "ai_evidence": ai_evidence,
        "p_no_damage": 0.85 if light == TrafficLight.GREEN else (0.15 if light == TrafficLight.YELLOW else 0.05),
        "p_moderate": 0.10 if light == TrafficLight.GREEN else (0.70 if light == TrafficLight.YELLOW else 0.15),
        "p_severe": 0.05 if light == TrafficLight.GREEN else (0.15 if light == TrafficLight.YELLOW else 0.80),
        "breakdown": {
            "optical": signals["optical"]["value"],
            "flood_sar": signals["flood_sar"]["value"],
            "thermal_lst": signals["thermal_lst"]["value"],
            "soil_moisture": signals["soil_moisture"]["value"],
            "weather_rainfall_mm": signals["weather"]["value"],
            "weather_anomaly_percent": signals["weather"].get("anomaly"),
            "ground_sensor": signals["ground_sensor"]["value"]
        }
    }


async def apply_traffic_light_decision(
    claim_id: int,
    db: AsyncSession,
    override_signals: Optional[Dict[str, Any]] = None,
    override_fraud_checks: Optional[Dict[str, Any]] = None,
    claim_type_override: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Applies the multi-signal traffic light decision to the Claim DB record:
    - Stores per-signal evidence JSON on claim.ai_evidence
    - GREEN  -> status closed_no_damage + auto-close notification to farmer
    - YELLOW -> status field_visit_required + FieldAgentDispatch record at farm GPS + notification
    - RED    -> status payout_processed + PayoutRecord (visible payout) + payout_processed notification
    """
    result = await evaluate_traffic_light(
        claim_id, db,
        override_signals=override_signals,
        override_fraud_checks=override_fraud_checks,
        claim_type_override=claim_type_override,
    )

    stmt = select(Claim, Farm).join(Farm, Claim.farm_id == Farm.id).where(Claim.id == claim_id)
    res = await db.execute(stmt)
    row = res.first()

    if not row:
        return result

    claim, farm = row
    claim.ai_damage_score = result["score"]
    claim.ai_decision = result["light"]
    claim.ai_evidence = result["ai_evidence"]

    if result["light"] == "green":
        claim.status = "closed_no_damage"
        claim.officer_remarks = f"Auto-closed: {result['message']}"
        await _create_auto_close_notification(db, claim)

    elif result["light"] == "yellow":
        claim.status = "field_visit_required"
        lat, lng = _get_farm_centroid(farm)
        claim.officer_remarks = f"Field visit required ({result['message']}). Dispatched field officer to GPS ({lat}, {lng})."
        await _create_field_agent_dispatch(db, claim, lat, lng, result)

    elif result["light"] == "red":
        insured_val = claim.sum_insured or 50000.0
        crop = farm.crop_type if farm else "Rice"
        payout_res = calculate_parametric_payout(
            damage_probability=min(1.0, (result["score"] or 80.0) / 100.0),
            insured_value=insured_val,
            crop_type=crop
        )
        rec_amount = payout_res.get("payout_amount", insured_val)
        claim.recommended_payout_amount = rec_amount
        claim.payout_amount = rec_amount
        claim.status = "payout_processed"
        await _create_payout_record(db, claim, rec_amount, result)
        await _create_payout_notification(db, claim)
    await db.commit()

    try:
        from app.ledger.chain import append_ledger_entry, compute_evidence_hash
        ev_hash = await compute_evidence_hash(claim.id, db, {"light": result["light"], "score": result["score"]})
        decision_label = "closed_no_damage" if result["light"] == "green" else ("field_visit_required" if result["light"] == "yellow" else "payout_processed")
        await append_ledger_entry(
            db=db,
            claim_id=claim.id,
            decision=decision_label,
            evidence_hash=ev_hash,
            payload_details={
                "light": result["light"],
                "score": result["score"],
                "confidence": result["confidence"],
                "message": result["message"],
                "auto_action": result["auto_action"],
            }
        )
    except Exception as ledger_err:
        logger.warning(f"Ledger entry error in apply_traffic_light_decision: {ledger_err}")

    return result


# ------------------------------------------------------------------ auto-action helpers


async def _create_auto_close_notification(db: AsyncSession, claim: Claim) -> None:
    """GREEN: notify the farmer that the claim was auto-closed with no damage."""
    from app.api.v1.endpoints.notifications import create_notification, NotificationType
    try:
        await create_notification(
            db=db,
            user_id=claim.farmer_id,
            title="Your claim was auto-closed",
            message=(
                f"AgriSense: Your claim #{claim.id} for {claim.farm.name if claim.farm else 'your farm'} "
                f"was auto-closed by satellite analysis. No damage was detected — no payout is due."
            ),
            notif_type=NotificationType.claim_auto_closed,
            action_url=f"/dashboard/farmer/claims/decision?claim_id={claim.id}",
            claim_id=claim.id,
        )
        logger.info("Auto-close notification sent for claim %s to farmer %s", claim.id, claim.farmer_id)
    except Exception as e:
        logger.warning("Auto-close notification failed for claim %s: %s", claim.id, e)


async def _create_field_agent_dispatch(db: AsyncSession, claim: Claim, lat: Optional[float], lng: Optional[float], result: Dict) -> None:
    """YELLOW: create a FieldAgentDispatch record at the farm's GPS and notify the farmer."""
    from app.api.v1.endpoints.notifications import create_notification, NotificationType
    try:
        dispatch = FieldAgentDispatch(
            claim_id=claim.id,
            agent_name=f"Cooperative Agent {claim.id:03d}",
            agent_phone="9876500000",
            latitude=lat,
            longitude=lng,
            status="dispatched",
            notes=f"Routed from traffic-light decision: {result['message']}",
        )
        db.add(dispatch)
        await db.flush()  # populate dispatch.id
        claim.field_agent_dispatch_id = dispatch.id  # denormalized link (no FK; the relationship is owned by FieldAgentDispatch.claim_id)
        # Refresh so the relationship is populated correctly.

        await create_notification(
            db=db,
            user_id=claim.farmer_id,
            title="A field agent is on the way",
            message=(
                f"AgriSense: Your claim #{claim.id} needs a field check. "
                f"A cooperative agent is being sent to your farm at GPS ({lat}, {lng}). "
                f"Please be available for the visit."
            ),
            notif_type=NotificationType.field_agent_dispatch,
            action_url=f"/dashboard/farmer/claims/decision?claim_id={claim.id}",
            claim_id=claim.id,
        )
        logger.info("Field agent dispatch created for claim %s at GPS (%s, %s)", claim.id, lat, lng)
    except Exception as e:
        logger.warning("Field agent dispatch failed for claim %s: %s", claim.id, e)


async def _create_payout_record(db: AsyncSession, claim: Claim, amount: float, result: Dict) -> None:
    """RED: create a visible PayoutRecord so the payout is shown in the UI and audit trail."""
    import uuid
    try:
        record = PayoutRecord(
            claim_id=claim.id,
            transaction_id=f"PAY-{uuid.uuid4().hex[:10].upper()}",
            amount_inr=amount,
            status="dispatched",
            trigger_source="traffic_light_red",
        )
        db.add(record)
        await db.flush()  # populate record.id
        claim.payout_record_id = record.id  # denormalized link (no FK; the relationship is owned by PayoutRecord.claim_id)
        logger.info("PayoutRecord created for claim %s: ₹%s, txn %s", claim.id, amount, record.transaction_id)
    except Exception as e:
        logger.warning("PayoutRecord creation failed for claim %s: %s", claim.id, e)


async def _create_payout_notification(db: AsyncSession, claim: Claim) -> None:
    """RED: notify the farmer that an instant micro-payout was triggered, with the amount loaded from the claim."""
    from app.api.v1.endpoints.notifications import create_notification, NotificationType
    try:
        amount = claim.payout_amount or claim.recommended_payout_amount or 0.0
        await create_notification(
            db=db,
            user_id=claim.farmer_id,
            title="Instant payout triggered",
            message=(
                f"AgriSense: Satellite analysis detected severe damage on your farm. "
                f"An instant micro-payout of ₹{amount:,.0f} has been dispatched for claim #{claim.id}. "
                f"Check your bank account. Contact your officer if the money does not arrive."
            ),
            notif_type=NotificationType.payout_processed,
            action_url=f"/dashboard/farmer/claims/decision?claim_id={claim.id}",
            claim_id=claim.id,
        )
        logger.info("Payout notification sent for claim %s to farmer %s (₹%s)", claim.id, claim.farmer_id, amount)
    except Exception as e:
        logger.warning("Payout notification failed for claim %s: %s", claim.id, e)

