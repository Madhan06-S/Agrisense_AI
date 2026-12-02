import os
import pytest
from unittest.mock import patch, MagicMock

from app.integrations import gee_service


def test_no_credentials_unavailable(monkeypatch):
    monkeypatch.delenv("GEE_SERVICE_ACCOUNT_JSON", raising=False)
    monkeypatch.delenv("GEE_KEY_FILE", raising=False)
    monkeypatch.delenv("GEE_SERVICE_ACCOUNT_KEY_FILE", raising=False)
    # reset module state
    gee_service._initialized = False
    gee_service._init_failed = False
    r = gee_service.get_modis_lst(20.0, 78.0)
    assert r["status"] == "unavailable"
    assert r["value"] is None
    r2 = gee_service.get_smap_soil_moisture(20.0, 78.0)
    assert r2["status"] == "unavailable"
    assert r2["value"] is None


def test_initialize_failure_marks_failed(monkeypatch):
    monkeypatch.setenv("GEE_SERVICE_ACCOUNT_JSON", "{not json}")
    gee_service._initialized = False
    gee_service._init_failed = False
    assert gee_service._initialize() is False
    assert gee_service._init_failed is True
    # reset
    gee_service._init_failed = False
    monkeypatch.delenv("GEE_SERVICE_ACCOUNT_JSON", raising=False)
