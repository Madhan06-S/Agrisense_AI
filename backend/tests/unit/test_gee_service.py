import os
import sys
import types

import pytest

from app.integrations import gee_service


def test_no_credentials_unavailable(monkeypatch):
    monkeypatch.delenv("GEE_SERVICE_ACCOUNT_JSON", raising=False)
    monkeypatch.delenv("GEE_KEY_FILE", raising=False)
    monkeypatch.delenv("GEE_SERVICE_ACCOUNT_KEY_FILE", raising=False)
    gee_service._initialized = False
    gee_service._init_failed_until = 0.0
    r = gee_service.get_modis_lst(20.0, 78.0)
    assert r["status"] == "unavailable"
    assert r["value"] is None
    r2 = gee_service.get_smap_soil_moisture(20.0, 78.0)
    assert r2["status"] == "unavailable"
    assert r2["value"] is None


def test_initialize_failure_marks_failed(monkeypatch):
    monkeypatch.setenv("GEE_SERVICE_ACCOUNT_JSON", "{not json}")
    gee_service._initialized = False
    gee_service._init_failed_until = 0.0
    assert gee_service._initialize() is False
    assert gee_service._init_failed_until > 0
    gee_service._init_failed_until = 0.0
    monkeypatch.delenv("GEE_SERVICE_ACCOUNT_JSON", raising=False)


def _install_fake_ee(lst_features, sm_features):
    fake = types.ModuleType("ee")

    class Point:
        def __init__(self, coords):
            self.coords = coords

        def buffer(self, distance):
            return self

    class Geometry:
        @staticmethod
        def Point(coords):
            return Point(coords)

    fake.Geometry = Geometry

    class ImageCollection:
        def __init__(self, name):
            self.name = name

        def filterDate(self, *a, **k):
            return self

        def select(self, *a, **k):
            return self

        def map(self, fn):
            return self

        def getInfo(self):
            if "MODIS" in self.name:
                return {"features": lst_features}
            return {"features": sm_features}

    fake.ImageCollection = ImageCollection
    fake.ServiceAccountCredentials = lambda *a, **k: None

    def Initialize(*a, **k):
        return None

    fake.Initialize = Initialize
    sys.modules["ee"] = fake
    return fake


def test_gee_success_path(monkeypatch):
    gee_service._initialized = False
    gee_service._init_failed_until = 0.0
    monkeypatch.setenv(
        "GEE_SERVICE_ACCOUNT_JSON",
        '{"client_email":"svc@example.iam.gserviceaccount.com"}',
    )

    lst_features = [
        {"properties": {"date": "2024-01-01", "lst": 15000}},
        {"properties": {"date": "2024-01-02", "lst": 15500}},
    ]
    sm_features = [
        {"properties": {"date": "2024-01-01", "sm": 0.2}},
        {"properties": {"date": "2024-01-02", "sm": 0.3}},
    ]
    _install_fake_ee(lst_features, sm_features)

    try:
        r = gee_service.get_modis_lst(20.0, 78.0)
        assert r["status"] == "live"
        assert r["provenance"] == "live"
        assert r["value"] == round(15500 * 0.02 - 273.15, 1)
        assert r["anomaly"] == round((15500 * 0.02 - 273.15) - (15000 * 0.02 - 273.15), 2)

        r2 = gee_service.get_smap_soil_moisture(20.0, 78.0)
        assert r2["status"] == "live"
        assert r2["provenance"] == "live"
        assert r2["value"] == round(min(100.0, 0.3 * 200.0), 1)
    finally:
        sys.modules.pop("ee", None)
        gee_service._initialized = False
        gee_service._init_failed_until = 0.0
        monkeypatch.delenv("GEE_SERVICE_ACCOUNT_JSON", raising=False)
