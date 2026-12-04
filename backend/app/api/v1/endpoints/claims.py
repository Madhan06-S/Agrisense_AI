import os
import shutil
import uuid
import hashlib
import logging
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from PIL import Image
import imagehash
import io

from app.core.database import get_db
from app.core.security import require_farmer, get_current_user
from app.core.config import settings
from app.models.claim import Claim, ClaimStatus, ClaimType, PayoutRecord, FieldAgentDispatch
from app.models.farm import Farm
from app.models.claim_image import ClaimImage
from app.models.user import User
from app.models.damage_assessment import DamageAssessment
from app.schemas.claim import ClaimCreate, ClaimOut, ClaimDetailOut
from app.compliance.audit_chain import AuditChainEngine
from app.ml.fusion_engine import run_fusion_pipeline
from app.ml.image_validator import validate_farmer_photo, ImageValidationError, check_photo_authenticity
from app.integrations.gee_service import generate_ndvi_image_bytes, ndvi_damage_score
from app.decision.engine import apply_traffic_light_decision

router = APIRouter(prefix="/claims", tags=["Claims"])

logger = logging.getLogger(__name__)

MEDIA_DIR = getattr(settings, "MEDIA_DIR", "media")


async def analyze_claim(claim_id: int) -> None:
    """Run the claim analysis outside the submission request.

    The first Sentinel-2 NDVI read for a farm can take around half a minute, so
    the submission returns as soon as the claim is stored and the assessment is
    written here, in its own database session.
    """
    from app.core.database import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Claim).where(Claim.id == claim_id))
        claim = result.scalar_one_or_none()
        if claim is None:
            logger.warning("Claim %s disappeared before analysis", claim_id)
            return

        claim.analysis_status = "running"
        await db.commit()

        try:
            await run_fusion_pipeline(claim_id, db)
            await apply_traffic_light_decision(claim_id, db)
            claim.analysis_status = "completed"
            claim.analysis_error_reason = None
        except Exception as e:
            logger.exception("Claim %s analysis failed", claim_id)
            claim.analysis_status = "failed"
            claim.analysis_error_reason = str(e)
        await db.commit()


def _save_file_locally(data: bytes, filename: str) -> str:
    """Save uploaded file to local disk and return URL."""
    os.makedirs(MEDIA_DIR, exist_ok=True)
    path = os.path.join(MEDIA_DIR, filename)
    with open(path, "wb") as f:
        f.write(data)
    return f"/media/{filename}"


def _extract_exif_gps(data: bytes):
    """Extract GPS from EXIF data. Returns (lat, lng, captured_at) or (None, None, None)."""
    try:
        img = Image.open(io.BytesIO(data))
        exif = img._getexif()
        if not exif:
            return None, None, None

        # GPS IFD tag
        gps_info = exif.get(34853)
        captured_at = None

        # DateTime original
        dt_str = exif.get(36867)
        if dt_str:
            try:
                captured_at = datetime.strptime(dt_str, "%Y:%m:%d %H:%M:%S").replace(tzinfo=timezone.utc)
            except Exception:
                pass

        if not gps_info:
            return None, None, captured_at

        def _to_decimal(dms, ref):
            d, m, s = dms
            decimal = float(d) + float(m) / 60 + float(s) / 3600
            return -decimal if ref in ["S", "W"] else decimal

        lat = _to_decimal(gps_info.get(2, (0, 0, 0)), gps_info.get(1, "N"))
        lng = _to_decimal(gps_info.get(4, (0, 0, 0)), gps_info.get(3, "E"))
        return lat, lng, captured_at
    except Exception:
        return None, None, None


def _compute_phash(data: bytes) -> str:
    """Compute perceptual hash of image for fraud detection."""
    try:
        img = Image.open(io.BytesIO(data))
        return str(imagehash.phash(img))
    except Exception:
        return hashlib.md5(data).hexdigest()


# ── Claims ────────────────────────────────────────────────────

@router.post("", status_code=201)
async def create_claim(
    payload: ClaimCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_farmer),
):
    # Verify the farm exists and belongs to this farmer
    result = await db.execute(
        select(Farm).where(Farm.id == payload.farm_id)
    )
    farm = result.scalar_one_or_none()
    if not farm:
        raise HTTPException(status_code=404, detail="Farm not found. Register the farm before filing a claim.")
    if farm.farmer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Farm belongs to another user")

    # Abuse guard: a farm may only have one active (submitted/under_review) claim
    # at a time. Mirrors the OTP resend cooldown to stop duplicate submissions.
    active_statuses = (ClaimStatus.submitted, ClaimStatus.under_review, ClaimStatus.pending_evidence, ClaimStatus.field_visit_required)
    existing = await db.execute(
        select(Claim).where(
            Claim.farm_id == payload.farm_id,
            Claim.farmer_id == current_user.id,
            Claim.status.in_(active_statuses),
        )
    )
    if existing.scalars().first() is not None:
        raise HTTPException(
            status_code=409,
            detail="An active claim already exists for this farm. Wait for it to be resolved before filing another.",
        )

    now_time = datetime.now(timezone.utc)
    claim = Claim(
        farm_id=payload.farm_id,
        farmer_id=current_user.id,
        claim_type=payload.claim_type,
        description=payload.description,
        status=ClaimStatus.submitted,
        analysis_status="pending",
        analysis_error_reason=None,
        submitted_at=now_time,
        created_at=now_time,
        coverage_type=getattr(payload, "coverage_type", None) or "Standing Crop / Yield Loss",
        damage_type=getattr(payload, "damage_type", None) or payload.claim_type,
        insured_snapshot_id=getattr(payload, "insured_snapshot_id", None) or f"SNAP-FARM{payload.farm_id}-V1",
        insured_boundary_version=getattr(payload, "insured_boundary_version", 1) or 1
    )
    db.add(claim)
    await db.commit()
    await db.refresh(claim)
    
    try:
        await AuditChainEngine.add_block(
            claim_id=claim.id,
            action="SUBMITTED",
            actor_id=current_user.id,
            actor_role="Farmer",
            actor_name=current_user.full_name,
            db=db,
        )
        from app.ledger.chain import append_ledger_entry
        await append_ledger_entry(
            db=db,
            claim_id=claim.id,
            decision="submitted",
            payload_details={"farmer_id": current_user.id, "claim_type": payload.claim_type, "farm_id": payload.farm_id}
        )
    except Exception as e:
        print(f"Audit chain note: {e}")

    # Analysis runs after the response: the first Sentinel-2 NDVI read can take
    # ~30 s and must not hold up the farmer's submission.
    background_tasks.add_task(analyze_claim, claim.id)

    return {
        "claim_id": claim.id,
        "status": claim.status,
        "analysis_status": claim.analysis_status,
        "analysis_error_reason": None,
        "recommended_payout_amount": getattr(claim, "recommended_payout_amount", None),
        "ai_score": claim.ai_damage_score,
        "message": "Claim submitted. Analysis is running and will appear on the claim page."
    }


@router.get("")
async def get_my_claims(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if current_user.role != "farmer":
        raise HTTPException(status_code=403, detail="Only farmers can view their claims")
    
    result_claims = await db.execute(
        select(Claim)
        .where(Claim.farmer_id == current_user.id)
        .order_by(Claim.id.desc())
    )
    claims = result_claims.scalars().all()
    
    result = []
    for claim in claims:
        stmt_da = select(DamageAssessment).where(DamageAssessment.claim_id == claim.id)
        res_da = await db.execute(stmt_da)
        assessment = res_da.scalars().first()
        
        payout_record = None
        if claim.payout_record_id:
            pr_stmt = select(PayoutRecord).where(PayoutRecord.id == claim.payout_record_id)
            pr_res = await db.execute(pr_stmt)
            pr_row = pr_res.scalar_one_or_none()
            if pr_row is not None:
                payout_record = {
                    "id": pr_row.id,
                    "transaction_id": pr_row.transaction_id,
                    "amount_inr": pr_row.amount_inr,
                    "status": pr_row.status,
                    "trigger_source": pr_row.trigger_source,
                    "dispatched_at": pr_row.dispatched_at.isoformat() if pr_row.dispatched_at else None,
                }

        field_agent_dispatch = None
        if claim.field_agent_dispatch_id:
            fd_stmt = select(FieldAgentDispatch).where(FieldAgentDispatch.id == claim.field_agent_dispatch_id)
            fd_res = await db.execute(fd_stmt)
            fd_row = fd_res.scalar_one_or_none()
            if fd_row is not None:
                field_agent_dispatch = {
                    "id": fd_row.id,
                    "agent_name": fd_row.agent_name,
                    "agent_phone": fd_row.agent_phone,
                    "latitude": fd_row.latitude,
                    "longitude": fd_row.longitude,
                    "status": fd_row.status,
                    "dispatched_at": fd_row.dispatched_at.isoformat() if fd_row.dispatched_at else None,
                }

        result.append({
            "id": claim.id,
            "farm_id": claim.farm_id,
            "claim_type": claim.claim_type,
            "description": claim.description,
            "status": claim.status,
            "analysis_status": getattr(claim, "analysis_status", "completed"),
            "analysis_error_reason": getattr(claim, "analysis_error_reason", None),
            "submitted_at": claim.submitted_at.isoformat() if claim.submitted_at else None,
            "ai_score": claim.ai_damage_score,
            "officer_remarks": claim.officer_remarks,
            "recommended_payout_amount": getattr(claim, "recommended_payout_amount", None),
            "payout_amount": claim.payout_amount,
            "damage_percent": getattr(claim, "damage_percent", None),
            "farm_area": getattr(claim, "farm_area", None),
            "sum_insured": getattr(claim, "sum_insured", None),
            "payout_record": payout_record,
            "field_agent_dispatch": field_agent_dispatch,
        })
    
    return result




@router.get("/{claim_id}")
async def get_claim(
    claim_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await db.execute(select(Claim).where(Claim.id == claim_id))
    claim = result.scalar_one_or_none()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")

    if current_user.role == "farmer" and claim.farmer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")

    # Fetch farmer name
    result_user = await db.execute(select(User).where(User.id == claim.farmer_id))
    farmer = result_user.scalar_one_or_none()

    # Fetch farm name
    result_farm = await db.execute(select(Farm).where(Farm.id == claim.farm_id))
    farm = result_farm.scalar_one_or_none()

    # Fetch images
    result_images = await db.execute(select(ClaimImage).where(ClaimImage.claim_id == claim_id))
    images = result_images.scalars().all()

    image_objs = [
        {
            "id": img.id,
            "url": img.image_url if img.image_url.startswith("/uploads/") else f"/uploads/claims/{claim_id}/{img.image_url.split('/')[-1]}",
            "image_url": img.image_url if img.image_url.startswith("/uploads/") else f"/uploads/claims/{claim_id}/{img.image_url.split('/')[-1]}",
            "latitude": img.latitude,
            "longitude": img.longitude,
            "captured_at": img.captured_at.isoformat() if img.captured_at else None,
            "authenticity_flags": img.authenticity_flags or [],
            "verified": img.verified if img.verified is not None else (len(img.authenticity_flags or []) == 0),
            "uploaded_by_role": getattr(img, "uploaded_by_role", "farmer") or "farmer"
        }
        for img in images
    ]

    # Satellite reading stored when the claim was analysed. The card, the badge
    # and the response all read these same values, so they cannot disagree.
    result_da = await db.execute(select(DamageAssessment).where(DamageAssessment.claim_id == claim_id))
    assessment = result_da.scalar_one_or_none()
    explanation = (assessment.explanation_json if assessment and assessment.explanation_json else {}) or {}
    satellite_img = explanation.get("satellite_image_path")
    ndvi_mean_val = explanation.get("ndvi_mean")
    gee_status = explanation.get("gee_status")
    ndvi_acquisition_date = explanation.get("ndvi_acquisition_date")
    ndvi_scene_id = explanation.get("ndvi_scene_id")

    weather_data = explanation.get("weather")

    payout_record = None
    if claim.payout_record_id:
        pr_stmt = select(PayoutRecord).where(PayoutRecord.id == claim.payout_record_id)
        pr_res = await db.execute(pr_stmt)
        pr_row = pr_res.scalar_one_or_none()
        if pr_row is not None:
            payout_record = {
                "id": pr_row.id,
                "transaction_id": pr_row.transaction_id,
                "amount_inr": pr_row.amount_inr,
                "status": pr_row.status,
                "trigger_source": pr_row.trigger_source,
                "dispatched_at": pr_row.dispatched_at.isoformat() if pr_row.dispatched_at else None,
            }

    field_agent_dispatch = None
    if claim.field_agent_dispatch_id:
        fd_stmt = select(FieldAgentDispatch).where(FieldAgentDispatch.id == claim.field_agent_dispatch_id)
        fd_res = await db.execute(fd_stmt)
        fd_row = fd_res.scalar_one_or_none()
        if fd_row is not None:
            field_agent_dispatch = {
                "id": fd_row.id,
                "agent_name": fd_row.agent_name,
                "agent_phone": fd_row.agent_phone,
                "latitude": fd_row.latitude,
                "longitude": fd_row.longitude,
                "status": fd_row.status,
                "dispatched_at": fd_row.dispatched_at.isoformat() if fd_row.dispatched_at else None,
            }

    return {
        "id": claim.id,
        "farmer_name": farmer.full_name if farmer else "Unknown",
        "farm_name": farm.name if farm else "Unknown Farm",
        "claim_type": claim.claim_type,
        "description": claim.description,
        "status": claim.status,
        "submitted_at": claim.submitted_at.isoformat() if claim.submitted_at else None,
        "officer_remarks": claim.officer_remarks,
        "ai_damage_score": claim.ai_damage_score,
        "analysis_status": claim.analysis_status,
        "analysis_error_reason": claim.analysis_error_reason,
        "ai_decision": getattr(claim, "ai_decision", None),
        "images": image_objs,
        "farmer_id": claim.farmer_id,
        "satellite_image": satellite_img,
        "ndvi_mean": ndvi_mean_val,
        "gee_status": gee_status,
        "ndvi_acquisition_date": ndvi_acquisition_date,
        "ndvi_scene_id": ndvi_scene_id,
        "farm_id": claim.farm_id,
        "weather": weather_data,
        "payout_amount": getattr(claim, "payout_amount", None) or (25000.0 if str(claim.status) in ["approved", "payout_processed"] else None),
        "payout_record": payout_record,
        "field_agent_dispatch": field_agent_dispatch,
    }


@router.get("/{claim_id}/satellite-image")
async def get_claim_satellite_image(
    claim_id: int,
    db: AsyncSession = Depends(get_db)
):
    """
    Return the claim's stored NDVI measurement as a PNG card.

    Only the values recorded when the claim was analysed are rendered, so the
    card matches the claim's NDVI badge and date and viewing a claim never
    triggers a live Sentinel-2 fetch.
    """
    result = await db.execute(select(Claim).where(Claim.id == claim_id))
    claim = result.scalar_one_or_none()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")

    res_assessment = await db.execute(
        select(DamageAssessment).where(DamageAssessment.claim_id == claim_id)
    )
    assessment = res_assessment.scalar_one_or_none()
    explanation = (assessment.explanation_json if assessment and assessment.explanation_json else {}) or {}
    ndvi_mean = explanation.get("ndvi_mean")
    if ndvi_mean is None:
        raise HTTPException(
            status_code=404,
            detail="No Sentinel-2 NDVI reading stored for this claim",
        )

    res_farm = await db.execute(select(Farm).where(Farm.id == claim.farm_id))
    farm = res_farm.scalar_one_or_none()

    score = assessment.satellite_score if assessment else None
    if score is None:
        score = ndvi_damage_score(float(ndvi_mean))

    image_bytes = generate_ndvi_image_bytes(
        ndvi_score=int(score),
        ndvi_mean=float(ndvi_mean),
        farm_name=farm.name if farm else "Farm",
        acquisition_date=explanation.get("ndvi_acquisition_date"),
        scene_id=explanation.get("ndvi_scene_id"),
    )

    return Response(content=image_bytes, media_type="image/png")


@router.post("/verify-image")
async def verify_image_preupload(
    file: UploadFile = File(...),
    farm_id: Optional[int] = Form(None),
    claim_id: Optional[int] = Form(None),
    client_lat: Optional[float] = Form(None),
    client_lng: Optional[float] = Form(None),
    db: AsyncSession = Depends(get_db)
):
    """
    Instant pre-upload photo authenticity check for farmer UI.
    Optionally persists ClaimImage record if claim_id is provided.
    """
    data = await file.read()
    
    farm_location = None
    if farm_id:
        stmt = select(Farm).where(Farm.id == farm_id)
        res = await db.execute(stmt)
        farm = res.scalars().first()
        if farm and getattr(farm, "boundary", None):
            try:
                if isinstance(farm.boundary, dict):
                    from shapely.geometry import shape
                    poly = shape(farm.boundary)
                elif isinstance(farm.boundary, str):
                    import json
                    try:
                        from shapely.geometry import shape
                        poly = shape(json.loads(farm.boundary))
                    except Exception:
                        from shapely.wkt import loads
                        poly = loads(farm.boundary)
                else:
                    from geoalchemy2.shape import to_shape
                    poly = to_shape(farm.boundary)
                farm_location = (poly.centroid.y, poly.centroid.x)
            except Exception:
                pass
        # No fallback coordinates: if the farm has no boundary, skip the distance check.

    client_loc = (client_lat, client_lng) if (client_lat and client_lng) else None

    # Fetch existing hashes
    res_hashes = await db.execute(select(ClaimImage.sha256_hash).where(ClaimImage.sha256_hash.isnot(None)))
    existing_hashes = set(res_hashes.scalars().all())

    auth_result = check_photo_authenticity(
        file_bytes=data,
        farm_location=farm_location,
        client_location=client_loc,
        existing_hashes=existing_hashes
    )

    if claim_id:
        # Check claim exists
        claim_res = await db.execute(select(Claim).where(Claim.id == claim_id))
        claim = claim_res.scalar_one_or_none()
        if claim:
            claim_dir = os.path.join("data", "uploads", "claims", str(claim_id))
            os.makedirs(claim_dir, exist_ok=True)
            file_path = os.path.join(claim_dir, file.filename)
            with open(file_path, "wb") as buffer:
                buffer.write(data)

            url = f"/uploads/claims/{claim_id}/{file.filename}"

            taken_at_val = auth_result.get("taken_at")
            if isinstance(taken_at_val, datetime):
                cap_at = taken_at_val
            elif isinstance(taken_at_val, str):
                try:
                    cap_at = datetime.fromisoformat(taken_at_val)
                except Exception:
                    cap_at = datetime.now(timezone.utc)
            else:
                cap_at = datetime.now(timezone.utc)

            img_record = ClaimImage(
                claim_id=claim_id,
                image_url=url,
                image_hash=_compute_phash(data),
                sha256_hash=auth_result["sha256"],
                latitude=auth_result["latitude"],
                longitude=auth_result["longitude"],
                is_geo_tagged=auth_result["latitude"] is not None,
                captured_at=cap_at,
                camera_model=auth_result["camera_model"],
                authenticity_flags=auth_result["authenticity_flags"],
                verified=auth_result["verified"],
                uploaded_by_role="farmer",
                file_size_bytes=len(data),
                original_filename=file.filename,
            )
            db.add(img_record)
            await db.commit()

    return {
        "filename": file.filename,
        "verified": auth_result["verified"],
        "authenticity_flags": auth_result["authenticity_flags"],
        "latitude": auth_result["latitude"],
        "longitude": auth_result["longitude"],
        "taken_at": auth_result["taken_at"],
        "camera_model": auth_result["camera_model"],
        "sha256": auth_result["sha256"]
    }


@router.post("/{claim_id}/images", status_code=201)
async def upload_images(
    claim_id: int,
    files: List[UploadFile] = File(...),
    client_lat: Optional[float] = Form(None),
    client_lng: Optional[float] = Form(None),
    uploaded_by_role: Optional[str] = Form("farmer"),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Upload photos for a claim with 5 strict authenticity checks."""
    result = await db.execute(select(Claim).where(Claim.id == claim_id))
    claim = result.scalar_one_or_none()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")

    if current_user.role == "farmer" and claim.farmer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied")

    if len(files) > 10:
        raise HTTPException(status_code=400, detail="Maximum 10 images allowed")

    # Save to data/uploads/claims/{claim_id}
    claim_dir = os.path.join("data", "uploads", "claims", str(claim_id))
    os.makedirs(claim_dir, exist_ok=True)

    # Get farm location for distance check
    stmt_farm = select(Farm).where(Farm.id == claim.farm_id)
    res_farm = await db.execute(stmt_farm)
    farm = res_farm.scalars().first()
    farm_location = None
    if farm and getattr(farm, "boundary", None):
        try:
            if isinstance(farm.boundary, dict):
                from shapely.geometry import shape
                poly = shape(farm.boundary)
            elif isinstance(farm.boundary, str):
                import json
                try:
                    from shapely.geometry import shape
                    poly = shape(json.loads(farm.boundary))
                except Exception:
                    from shapely.wkt import loads
                    poly = loads(farm.boundary)
            else:
                from geoalchemy2.shape import to_shape
                poly = to_shape(farm.boundary)
            farm_location = (poly.centroid.y, poly.centroid.x)
        except Exception:
            pass
    # No fallback coordinates: if the farm has no boundary, skip the distance check.

    # Fetch existing SHA-256 hashes for duplicate detection
    res_hashes = await db.execute(select(ClaimImage.sha256_hash).where(ClaimImage.sha256_hash.isnot(None)))
    existing_hashes = set(res_hashes.scalars().all())

    client_loc = (client_lat, client_lng) if (client_lat and client_lng) else None
    role = uploaded_by_role or current_user.role

    saved_images = []
    for f in files:
        data = await f.read()
        if len(data) > 10 * 1024 * 1024:
            raise HTTPException(status_code=400, detail=f"{f.filename} exceeds 10MB limit")

        # Run 5 authenticity checks
        auth = check_photo_authenticity(
            file_bytes=data,
            farm_location=farm_location,
            client_location=client_loc,
            existing_hashes=existing_hashes
        )
        existing_hashes.add(auth["sha256"])

        # Write image file
        file_path = os.path.join(claim_dir, f.filename)
        with open(file_path, "wb") as buffer:
            buffer.write(data)

        url = f"/uploads/claims/{claim_id}/{f.filename}"

        taken_at_val = auth.get("taken_at")
        if isinstance(taken_at_val, datetime):
            cap_at = taken_at_val
        elif isinstance(taken_at_val, str):
            try:
                cap_at = datetime.fromisoformat(taken_at_val)
            except Exception:
                cap_at = datetime.now(timezone.utc)
        else:
            cap_at = datetime.now(timezone.utc)

        img_record = ClaimImage(
            claim_id=claim_id,
            image_url=url,
            image_hash=_compute_phash(data),
            sha256_hash=auth["sha256"],
            latitude=auth["latitude"],
            longitude=auth["longitude"],
            is_geo_tagged=auth["latitude"] is not None,
            captured_at=cap_at,
            camera_model=auth["camera_model"],
            authenticity_flags=auth["authenticity_flags"],
            verified=auth["verified"],
            uploaded_by_role=role,
            file_size_bytes=len(data),
            original_filename=f.filename,
        )
        db.add(img_record)
        await db.flush()

        # Compliance Audit Trail entry per verification event
        audit_action = "PHOTO_VERIFIED" if auth["verified"] else "PHOTO_FLAGGED"
        try:
            await AuditChainEngine.add_block(
                claim_id=claim_id,
                action=audit_action,
                actor_id=current_user.id,
                actor_role=role.capitalize(),
                actor_name=current_user.full_name,
                db=db
            )
        except Exception as e:
            print(f"Audit log exception: {e}")

        saved_images.append({
            "id": img_record.id,
            "filename": f.filename,
            "url": url,
            "latitude": auth["latitude"],
            "longitude": auth["longitude"],
            "captured_at": auth["taken_at"],
            "authenticity_flags": auth["authenticity_flags"],
            "verified": auth["verified"],
            "uploaded_by_role": role
        })

    # Update claim status
    if claim.status == ClaimStatus.submitted:
        claim.status = ClaimStatus.under_review
    await db.commit()

    return {
        "status": "success",
        "uploaded": len(saved_images),
        "files": saved_images
    }


@router.get("/{claim_id}/weather")
async def get_weather(
    claim_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return mock weather data for the farm location."""
    from app.ml.weather_validator import WeatherValidator
    validator = WeatherValidator()
    return await validator.get_current_weather_mock()
