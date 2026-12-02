import pytest
import httpx
from httpx import AsyncClient
from app.main import app
from app.core.database import get_db
from app.models.farm import Farm
from app.core.security import get_current_user
from app.models.user import User


@pytest.mark.asyncio
async def test_telemetry_and_copilot_report_missing_readings(db_session):
    """
    A farm without processed satellite imagery or a boundary must expose null readings,
    and the copilot card must say the reading is unavailable instead of inventing one.
    """

    async def override_get_db():
        yield db_session

    mock_user = User(id=1, phone="9876543210", role="farmer", full_name="Test Farmer")

    async def override_get_current_user():
        return mock_user

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user

    # Seed a farm with no satellite image and no boundary.
    farm = Farm(
        id=1,
        farmer_id=1,
        name="Test Telemetry Farm",
        crop_type="Rice",
        area_hectares=2.5
    )
    db_session.add(farm)
    await db_session.commit()

    transport = httpx.ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        # 1. Unified telemetry must not invent an NDVI, VCI or weather reading.
        telemetry_res = await ac.get(f"/api/v1/farms/{farm.id}/telemetry")
        assert telemetry_res.status_code == 200
        telemetry_data = telemetry_res.json()

        satellite = telemetry_data["satellite"]
        weather = telemetry_data["weather"]

        assert satellite["ndvi"] is None
        assert satellite["vci"] is None
        assert satellite["acquisition_date"] is None
        assert satellite["source"] is None
        assert satellite["provenance"] == "unavailable"

        assert weather["rainfall_48h"] is None
        assert weather["humidity"] is None
        assert weather["temperature"] is None
        assert weather["status"] == "unavailable"

        # 2. The copilot card must report the missing readings and give no irrigation order.
        copilot_res = await ac.post(
            "/api/v1/copilot/advise",
            json={"farm_id": farm.id, "prompt": "Check crop status"}
        )
        assert copilot_res.status_code == 200
        copilot_data = copilot_res.json()

        context_summary = copilot_data.get("context_summary", "")
        assert "NDVI: not available" in context_summary
        assert "Soil Moisture: not available" in context_summary
        assert "Rain Forecast: not available" in context_summary
        assert "0.58" not in context_summary
        assert "12.5" not in context_summary

        farm_advice = copilot_data["farm_advice"]
        assert farm_advice["ndvi"] is None
        assert farm_advice["soil_moisture"] is None
        assert farm_advice["rain_48h"] is None
        assert farm_advice["irrigation"] == "unknown"
        assert copilot_data["health_status"]["status"] == "unknown"

        # 3. Unknown farms have no telemetry payload at all.
        missing_res = await ac.get("/api/v1/farms/99999/telemetry")
        assert missing_res.status_code == 404

        # 4. Copilot insights must not estimate the metrics they cannot compute.
        insights_res = await ac.get(f"/api/v1/copilot/insights/{farm.id}")
        assert insights_res.status_code == 200
        insights = insights_res.json()
        assert insights["ndvi"] is None
        assert insights["soil_humidity_pct"] is None
        assert insights["insights"]["yield"] is None
        assert insights["insights"]["pest_risk"] is None
        assert insights["insights"]["irrigation"] is None
        assert insights["insights"]["market"] is not None

        unknown_insights = await ac.get("/api/v1/copilot/insights/99999")
        assert unknown_insights.status_code == 404

    app.dependency_overrides.clear()


def test_centroid_parses_wkt_boundary():
    """A boundary stored as WKT by create_farm must still yield a real centroid."""
    from app.decision.engine import _get_farm_centroid

    farm = Farm(
        id=2,
        farmer_id=1,
        name="WKT Farm",
        crop_type="Rice",
        boundary=(
            "POLYGON ((73.9195 18.8515, 73.9215 18.8515, 73.9215 18.8533, "
            "73.9195 18.8533, 73.9195 18.8515))"
        )
    )

    lat, lon = _get_farm_centroid(farm, allow_default=False)

    assert lat is not None and lon is not None
    assert round(lat, 3) == 18.852
    assert round(lon, 3) == 73.921


def test_centroid_without_boundary_never_uses_default_coordinates():
    from app.decision.engine import _get_farm_centroid

    farm = Farm(id=3, farmer_id=1, name="No Boundary", crop_type="Rice")

    assert _get_farm_centroid(farm, allow_default=False) == (None, None)


@pytest.mark.asyncio
async def test_claim_ndvi_is_unavailable_without_a_reading(db_session, monkeypatch):
    """Claim NDVI must be null, never a typical-farm guess, when no scene exists."""
    from app.integrations import gee_service

    farm = Farm(id=4, farmer_id=1, name="No Reading Farm", crop_type="Wheat", area_hectares=1.5)
    db_session.add(farm)
    await db_session.commit()

    def _must_not_fetch(*args, **kwargs):
        raise AssertionError("NDVI archive must not be queried without a farm boundary")

    monkeypatch.setattr(gee_service, "fetch_ndvi_for_geometry", _must_not_fetch)

    data = await gee_service.get_farm_ndvi_data(4, db_session)

    assert data["ndvi_mean"] is None
    assert data["ndvi_score"] is None
    assert data["status"] == "unavailable"
    assert data["provenance"] == "unavailable"


@pytest.mark.asyncio
async def test_claim_satellite_card_uses_stored_reading(db_session):
    """The card renders the NDVI stored at analysis time and never refetches live."""
    from app.models.claim import Claim, ClaimStatus, ClaimType
    from app.models.damage_assessment import DamageAssessment

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    farm = Farm(id=7, farmer_id=1, name="Card Farm", crop_type="Rice", area_hectares=2.0)
    analysed = Claim(
        id=701,
        farm_id=7,
        farmer_id=1,
        claim_type=ClaimType.flood,
        description="Standing water over the plot",
        status=ClaimStatus.submitted,
    )
    assessment = DamageAssessment(
        claim_id=701,
        satellite_score=39,
        image_score=0,
        weather_score=0,
        combined_score=16,
        confidence=0.88,
        explanation_json={
            "ndvi_mean": 0.4,
            "ndvi_acquisition_date": "2026-11-11",
            "ndvi_scene_id": "S2A_43QCA_20261111_0_L2A",
            "gee_status": "success",
        },
    )
    unread = Claim(
        id=702,
        farm_id=7,
        farmer_id=1,
        claim_type=ClaimType.flood,
        description="No satellite reading stored",
        status=ClaimStatus.submitted,
    )
    db_session.add_all([farm, analysed, assessment, unread])
    await db_session.commit()

    try:
        transport = httpx.ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            card = await ac.get("/api/v1/claims/701/satellite-image")
            assert card.status_code == 200
            assert card.headers["content-type"] == "image/png"
            assert card.content[:8] == b"\x89PNG\r\n\x1a\n"

            # The farm here has no boundary or imagery, so a 404 proves the card
            # is served from the stored reading rather than a live fetch.
            storeless = await ac.get("/api/v1/claims/702/satellite-image")
            assert storeless.status_code == 404
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_analysis_persists_ndvi_for_telemetry(db_session, monkeypatch):
    """Claim analysis stores the measurement that farm telemetry then reports."""
    from datetime import date

    from sqlalchemy import select as sa_select

    from app.ml import fusion_engine
    from app.models.claim import Claim, ClaimStatus, ClaimType
    from app.models.satellite_data import SatelliteData
    from app.services import telemetry as telemetry_service

    farm = Farm(
        id=9,
        farmer_id=1,
        name="Persisted NDVI Farm",
        crop_type="Rice",
        area_hectares=3.0,
        boundary=(
            "POLYGON ((73.9195 18.8515, 73.9215 18.8515, 73.9215 18.8533, "
            "73.9195 18.8533, 73.9195 18.8515))"
        ),
    )
    claim = Claim(
        id=901,
        farm_id=9,
        farmer_id=1,
        claim_type=ClaimType.flood,
        description="Waterlogging",
        status=ClaimStatus.submitted,
    )
    db_session.add_all([farm, claim])
    await db_session.commit()

    async def fake_ndvi(farm_id, db):
        return {
            "ndvi_mean": 0.4,
            "ndvi_score": 39,
            "acquisition_date": "2026-11-11",
            "scene_id": "S2A_43QCA_20261111_0_L2A",
            "cloud_cover_pct": 0.0,
            "status": "success",
            "provenance": "live",
            "source": "Sentinel-2 L2A",
            "farm_name": "Persisted NDVI Farm",
        }

    def fake_weather(lat, lon):
        return {
            "rainfall_48h": 4.0,
            "temperature": 28.0,
            "wind_speed": 9.0,
            "humidity": 61,
            "source": "Open-Meteo",
            "status": "live",
            "provenance": "live",
        }

    monkeypatch.setattr(fusion_engine, "get_farm_ndvi_data", fake_ndvi)
    monkeypatch.setattr(fusion_engine, "get_farm_weather", fake_weather)
    monkeypatch.setattr(telemetry_service, "get_farm_weather", fake_weather)

    await fusion_engine.run_fusion_pipeline(901, db_session)

    stored = (
        await db_session.execute(sa_select(SatelliteData).where(SatelliteData.farm_id == 9))
    ).scalars().all()
    assert len(stored) == 1
    assert stored[0].ndvi == pytest.approx(0.4)
    assert stored[0].acquisition_date == date(2026, 11, 11)
    assert stored[0].source == "Sentinel-2 L2A"

    payload = await telemetry_service.get_unified_farm_telemetry(9, db_session)
    assert payload["satellite"]["ndvi"] == 0.4
    assert payload["satellite"]["acquisition_date"] == "2026-11-11"
    assert payload["satellite"]["source"] == "Sentinel-2 L2A"
    assert payload["satellite"]["provenance"] == "measured"
    # VCI is not derived from NDVI, so an NDVI-only reading leaves it null.
    assert payload["satellite"]["vci"] is None

    # A stored VCI is reported as measured.
    stored[0].vci = 41.5
    await db_session.commit()
    with_vci = await telemetry_service.get_unified_farm_telemetry(9, db_session)
    assert with_vci["satellite"]["vci"] == 41.5


def test_feature_cube_reads_band_indices(tmp_path):
    """Feature indices come from the stored bands, never from random values."""
    import numpy as np
    import rasterio

    from app.tasks.satellite_tasks import _read_band_indices

    path = tmp_path / "bands.tif"
    reflectance = [0.1, 0.2, 0.3, 0.6, 0.4, 0.35]  # B2, B3, B4, B8, B11, B12
    with rasterio.open(
        path, "w", driver="GTiff", height=2, width=2, count=6, dtype="float32"
    ) as dataset:
        for band, value in enumerate(reflectance, start=1):
            dataset.write(np.full((2, 2), value, dtype="float32"), band)

    indices = _read_band_indices(str(path))

    assert indices["ndvi"] == pytest.approx(0.3333, abs=1e-4)
    assert indices["ndwi"] == pytest.approx(-0.5, abs=1e-4)
    assert indices["msi"] == pytest.approx(1.5, abs=1e-4)
    assert indices["gci"] == pytest.approx(2.0, abs=1e-4)
    # No red-edge band in the product, and no invented derived metrics.
    assert indices["ndre"] is None
    assert "ndvi_trend" not in indices
    assert "rainfall_anomaly" not in indices

    assert _read_band_indices(str(tmp_path / "missing.tif")) is None


def test_feature_cube_resolves_storage_keys(tmp_path, monkeypatch):
    """Image records hold a storage key, which must resolve through the backend."""
    import numpy as np
    import rasterio

    import app.core.storage as storage_module
    from app.tasks.satellite_tasks import _read_band_indices

    key = "farm-1/sentinel-2/2026-11-11/bands.tif"
    path = tmp_path / key
    path.parent.mkdir(parents=True)
    with rasterio.open(
        path, "w", driver="GTiff", height=2, width=2, count=6, dtype="float32"
    ) as dataset:
        for band, value in enumerate([0.1, 0.2, 0.3, 0.6, 0.4, 0.35], start=1):
            dataset.write(np.full((2, 2), value, dtype="float32"), band)

    class FakeStorage:
        base_dir = str(tmp_path)

    monkeypatch.setattr(storage_module, "get_storage_backend", lambda: FakeStorage())

    indices = _read_band_indices(key)
    assert indices is not None
    assert indices["ndvi"] == pytest.approx(0.3333, abs=1e-4)


def test_boundary_to_geojson_parses_stored_wkt():
    """The WKT boundary stored by farm registration must be readable for NDVI reads."""
    from app.services.sentinel_ndvi import boundary_to_geojson

    geometry = boundary_to_geojson(
        "POLYGON ((73.9195 18.8515, 73.9215 18.8515, 73.9215 18.8533, "
        "73.9195 18.8533, 73.9195 18.8515))"
    )

    assert geometry is not None
    assert geometry["type"] == "Polygon"
    assert boundary_to_geojson(None) is None
