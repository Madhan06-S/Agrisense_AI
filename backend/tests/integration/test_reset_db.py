import pytest
from httpx import AsyncClient, ASGITransport

import app.api.v1.api as api_module
from app.core.config import settings
from app.core.security import require_officer
from app.main import app

DEV_KEY = "test-reset-key"
URL = "/api/v1/reset-db"


@pytest.fixture(autouse=True)
def _officer_override():
    app.dependency_overrides[require_officer] = lambda: {"role": "officer"}
    yield
    app.dependency_overrides.pop(require_officer, None)


async def _post(ac: AsyncClient, headers: dict):
    return await ac.post(URL, headers=headers)


@pytest.mark.anyio
async def test_reset_requires_dev_key(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "DEV_RESET_SECRET", DEV_KEY)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        assert (await _post(ac, {})).status_code == 403
        assert (await _post(ac, {"X-Dev-Reset-Key": "wrong"})).status_code == 403


@pytest.mark.anyio
async def test_reset_requires_configured_secret(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "DEV_RESET_SECRET", None)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        assert (await _post(ac, {"X-Dev-Reset-Key": ""})).status_code == 403


@pytest.mark.anyio
async def test_reset_hidden_in_production(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "DEV_RESET_SECRET", DEV_KEY)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await _post(ac, {"X-Dev-Reset-Key": DEV_KEY})
        assert res.status_code == 404


@pytest.mark.anyio
async def test_reset_rejects_non_sqlite(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "DEV_RESET_SECRET", DEV_KEY)
    monkeypatch.setattr(settings, "DATABASE_URL", "postgresql+asyncpg://u:p@localhost/db")

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await _post(ac, {"X-Dev-Reset-Key": DEV_KEY})
        assert res.status_code == 400
        assert "sqlite" in res.json()["detail"].lower()


@pytest.mark.anyio
async def test_reset_removes_sqlite_file_and_recreates_schema(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(settings, "DEV_RESET_SECRET", DEV_KEY)

    db_file = tmp_path / "reset.db"
    db_file.write_text("")
    monkeypatch.setattr(settings, "DATABASE_URL", f"sqlite+aiosqlite:///{db_file}")

    recreated = {"called": False}

    async def _create_tables():
        recreated["called"] = True

    class _DummyEngine:
        async def dispose(self):
            return None

    monkeypatch.setattr(api_module, "engine", _DummyEngine())
    monkeypatch.setattr(api_module, "create_tables", _create_tables)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await _post(ac, {"X-Dev-Reset-Key": DEV_KEY})

    assert res.status_code == 200
    assert "reset" in res.json()["message"].lower()
    assert not db_file.exists()
    assert recreated["called"] is True
