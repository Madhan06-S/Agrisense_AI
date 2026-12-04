import pytest
from httpx import AsyncClient, ASGITransport

import fakeredis.aioredis
import redis.asyncio as redis_asyncio

from app.main import app

READINESS_URL = "/api/v1/health/readiness"


@pytest.mark.anyio
async def test_readiness_green_with_fake_redis(monkeypatch):
    fake = fakeredis.aioredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(redis_asyncio, "from_url", lambda *a, **k: fake)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get(READINESS_URL)

    assert res.status_code == 200
    body = res.json()
    assert body["ready"] is True
    assert body["database"] == "healthy"
    assert body["redis"] == "healthy"


@pytest.mark.anyio
async def test_readiness_red_when_redis_unreachable(monkeypatch):
    def _boom(*a, **k):
        raise ConnectionError("redis down")

    monkeypatch.setattr(redis_asyncio, "from_url", _boom)

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        res = await ac.get(READINESS_URL)

    assert res.status_code == 503
    body = res.json()
    assert body["ready"] is False
    assert body["redis"] == "unhealthy"
