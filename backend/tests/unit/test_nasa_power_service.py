import pytest
from unittest.mock import patch, MagicMock

from app.integrations.nasa_power_service import (
    get_land_surface_temperature,
    get_soil_moisture,
)


def _good_payload(ts_values, gw_values):
    ts = {f"202411{i:02d}": v for i, v in enumerate(ts_values, start=1)}
    gw = {f"202411{i:02d}": v for i, v in enumerate(gw_values, start=1)}
    return {
        "properties": {
            "parameter": {"TS": ts, "GWETTOP": gw}
        }
    }


@patch("app.integrations.nasa_power_service.requests.get")
def test_lst_success(mock_get):
    mock_get.return_value = MagicMock(
        status_code=200,
        json=lambda: _good_payload([20.0, 21.0, 22.0, 25.0], [0.5, 0.5, 0.5, 0.5]),
        raise_for_status=lambda: None,
    )
    r = get_land_surface_temperature(20.0, 78.0)
    assert r["status"] == "live"
    assert r["provenance"] == "live"
    assert r["value"] == 25.0
    assert r["anomaly"] == 25.0 - (20.0 + 21.0 + 22.0) / 3


@patch("app.integrations.nasa_power_service.requests.get")
def test_soil_moisture_success(mock_get):
    mock_get.return_value = MagicMock(
        status_code=200,
        json=lambda: _good_payload([20.0, 21.0], [0.4, 0.77]),
        raise_for_status=lambda: None,
    )
    r = get_soil_moisture(20.0, 78.0)
    assert r["status"] == "live"
    assert r["provenance"] == "live"
    assert r["value"] == 77.0


@patch("app.integrations.nasa_power_service.requests.get")
def test_fill_value_unavailable(mock_get):
    mock_get.return_value = MagicMock(
        status_code=200,
        json=lambda: _good_payload([-999.0, -999.0], [-999.0, -999.0]),
        raise_for_status=lambda: None,
    )
    r = get_land_surface_temperature(20.0, 78.0)
    assert r["status"] == "unavailable"
    assert r["value"] is None
    r2 = get_soil_moisture(20.0, 78.0)
    assert r2["status"] == "unavailable"
    assert r2["value"] is None


@patch("app.integrations.nasa_power_service.requests.get")
def test_network_error_unavailable(mock_get):
    mock_get.side_effect = Exception("boom")
    r = get_land_surface_temperature(20.0, 78.0)
    assert r["status"] == "unavailable"
    assert r["value"] is None
    r2 = get_soil_moisture(20.0, 78.0)
    assert r2["status"] == "unavailable"
    assert r2["value"] is None


@patch("app.integrations.nasa_power_service.requests.get")
def test_incomplete_series_unavailable(mock_get):
    mock_get.return_value = MagicMock(
        status_code=200,
        json=lambda: {"properties": {"parameter": {"TS": {"20241101": 20.0}, "GWETTOP": {"20241101": 0.5}}}},
        raise_for_status=lambda: None,
    )
    r = get_land_surface_temperature(20.0, 78.0)
    assert r["status"] == "unavailable"
    assert r["value"] is None
