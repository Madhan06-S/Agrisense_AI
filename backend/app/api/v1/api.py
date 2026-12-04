import logging
import os

from fastapi import APIRouter, Depends, HTTPException, Request
from app.core.database import engine, create_tables
from app.core.config import settings
from app.core.security import require_officer

from app.api.v1.endpoints import farms, claims, officer, satellite, catalog, quality, pipeline, preprocessing, timeseries, features, ml, decision, insurance, payments, compliance, copilot, credit, agronomy, auth, notifications, afii, sms, sensors, ledger
from app.pipeline.metrics import router as metrics_router

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(claims.router, tags=["claims"])
api_router.include_router(officer.router, tags=["officer"])
api_router.include_router(notifications.router, prefix="/notifications", tags=["notifications"])
api_router.include_router(farms.router, tags=["farms"])
api_router.include_router(satellite.router, prefix="/satellite", tags=["satellite"])
api_router.include_router(catalog.router, prefix="/catalog", tags=["catalog"])
api_router.include_router(quality.router, prefix="/quality", tags=["quality"])
api_router.include_router(pipeline.router, prefix="/pipeline", tags=["pipeline"])
api_router.include_router(preprocessing.router, prefix="/preprocessing", tags=["preprocessing"])
api_router.include_router(timeseries.router, prefix="/timeseries", tags=["timeseries"])
api_router.include_router(features.router, prefix="/features", tags=["features"])
api_router.include_router(ml.router, prefix="/ml", tags=["ml"])
api_router.include_router(decision.router, tags=["Traffic Light"])
api_router.include_router(insurance.router, prefix="/insurance", tags=["insurance"])
api_router.include_router(payments.router, prefix="/payments", tags=["payments"])
api_router.include_router(compliance.router, prefix="/compliance", tags=["compliance"])
api_router.include_router(copilot.router, prefix="/copilot", tags=["copilot"])
api_router.include_router(credit.router, prefix="/credit", tags=["credit"])
api_router.include_router(agronomy.router, prefix="/agronomy", tags=["agronomy"])
api_router.include_router(afii.router, tags=["AFII Forage Insurance"])
api_router.include_router(sms.router, prefix="/sms", tags=["SMS Advisory"])
api_router.include_router(sensors.router, prefix="/sensors", tags=["Ground Sensors"])
api_router.include_router(ledger.router, tags=["Decision Ledger"])
api_router.include_router(metrics_router, tags=["metrics"])


@api_router.post("/reset-db", tags=["system"])
async def reset_database(
    request: Request,
    _officer: dict = Depends(require_officer),
):
    """Drop and recreate the SQLite schema (development only).

    This replaces the raw ``rm agrisense.db`` workflow with a gated API call.
    The route is hidden in production and requires the ``X-Dev-Reset-Key``
    header, so a stray curl cannot wipe the database. It is intentionally
    SQLite-only: PostgreSQL deployments reset through Alembic, never here.
    """
    if settings.ENVIRONMENT.lower() == "production":
        raise HTTPException(status_code=404, detail="Not found")

    expected = (settings.DEV_RESET_SECRET or "").strip()
    provided = (request.headers.get("X-Dev-Reset-Key") or "").strip()
    if not expected or provided != expected:
        raise HTTPException(status_code=403, detail="Invalid dev reset key")

    db_path = settings.SQLITE_DB_PATH
    if not db_path:
        raise HTTPException(
            status_code=400,
            detail="Dev reset only supports SQLite. Use Alembic to reset a PostgreSQL database.",
        )

    logger = logging.getLogger(__name__)

    # Release pooled connections before deleting the file (SQLite locks otherwise).
    try:
        await engine.dispose()
    except Exception as _e:
        logger.warning("Engine dispose failed during reset: %s", _e)

    if not os.path.exists(db_path):
        await create_tables()
        return {"message": "Database absent; schema recreated."}

    os.remove(db_path)
    logger.info("Removed %s per dev reset request", db_path)

    await create_tables()

    return {"message": "Database reset: schema recreated. Re-run seed to repopulate data."}

