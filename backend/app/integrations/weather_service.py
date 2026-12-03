import os
import requests
from typing import Dict, Optional, Tuple
from datetime import datetime
from app.core.config import settings

OPENWEATHER_API_KEY = settings.OPENWEATHER_API_KEY or os.getenv("OPENWEATHER_API_KEY", "")

class WeatherServiceError(Exception):
    pass


def _unavailable_weather(source: str = "Open-Meteo API") -> Dict:
    """Payload for a weather reading that does not exist. Never carries estimated values."""
    return {
        "rainfall_48h": None,
        "rain_forecast_7day_mm": None,
        "temperature": None,
        "wind_speed": None,
        "humidity": None,
        "source": source,
        "status": "unavailable",
        "provenance": "unavailable"
    }


def get_farm_weather(lat: float, lon: float) -> Dict:
    """
    Fetch real weather data from Open-Meteo API for a farm location (no API key required).
    Returns: {rainfall_48h, rainfall_30d_avg, rainfall_anomaly_percent, temperature,
              wind_speed, humidity, source, status}

    rainfall_30d_avg is the mean hourly precipitation over the last 30 days
    (past_days=30 on the hourly endpoint) — a baseline for the rainfall-anomaly
    sensor.  rainfall_anomaly_percent = (48h - 30d_avg) / 30d_avg * 100.

    Only a complete live response is reported as a reading. When the API fails or omits a
    field, the payload is marked unavailable with null values instead of an estimate.
    """
    try:
        # 30-day hourly precipitation for the baseline
        url_30d = (
            f"https://api.open-meteo.com/v1/forecast"
            f"?latitude={lat}&longitude={lon}"
            f"&past_days=30&hourly=precipitation"
        )
        res_30d = requests.get(url_30d, timeout=10)
        res_30d.raise_for_status()
        data_30d = res_30d.json()
        hourly_30d = (data_30d.get("hourly") or {}).get("precipitation") or []

        # 48h + current conditions
        url = (
            f"https://api.open-meteo.com/v1/forecast"
            f"?latitude={lat}&longitude={lon}"
            f"&current=temperature_2m,relative_humidity_2m,wind_speed_10m"
            f"&past_days=2&hourly=precipitation"
            f"&daily=precipitation_sum&forecast_days=7"
        )
        res = requests.get(url, timeout=10)
        res.raise_for_status()
        data = res.json()

        current = data.get("current") or {}
        temp = current.get("temperature_2m")
        humidity = current.get("relative_humidity_2m")
        wind_speed = current.get("wind_speed_10m")
        hourly_precip = (data.get("hourly") or {}).get("precipitation") or []
        daily_precip = (data.get("daily") or {}).get("precipitation_sum") or []

        if (
            temp is None or humidity is None or wind_speed is None
            or not hourly_precip or not daily_precip
        ):
            print("Open-Meteo response missing fields; reporting weather as unavailable.")
            return _unavailable_weather("Open-Meteo API (incomplete response)")

        rainfall_48h = sum(hourly_precip[-48:])
        rain_forecast_7day = sum(v for v in daily_precip[-7:] if v is not None)

        # 30-day baseline
        if hourly_30d:
            rainfall_30d_avg = sum(hourly_30d) / len(hourly_30d)
        else:
            rainfall_30d_avg = None

        if rainfall_30d_avg and rainfall_30d_avg > 0:
            rainfall_anomaly_percent = (rainfall_48h - rainfall_30d_avg) / rainfall_30d_avg * 100.0
        else:
            rainfall_anomaly_percent = None

        return {
            "rainfall_48h": round(rainfall_48h, 1),
            "rain_forecast_7day_mm": round(rain_forecast_7day, 1),
            "rainfall_30d_avg": round(rainfall_30d_avg, 3) if rainfall_30d_avg is not None else None,
            "rainfall_anomaly_percent": round(rainfall_anomaly_percent, 1) if rainfall_anomaly_percent is not None else None,
            "temperature": round(temp, 1),
            "wind_speed": round(wind_speed, 1),
            "humidity": humidity,
            "source": "Open-Meteo API",
            "status": "live",
            "provenance": "live"
        }

    except Exception as e:
        print(f"Open-Meteo API error: {e}")
        return _unavailable_weather()

def calculate_weather_score(weather: Dict, claim_type: str) -> int:
    """
    Calculate damage-relevant weather score (0-100) based on actual conditions.

    A missing reading scores 0 (no weather evidence) rather than a modelled guess.
    """
    rainfall = weather.get("rainfall_48h")
    temp = weather.get("temperature")
    if rainfall is None or temp is None:
        return 0

    claim_type = claim_type.lower()

    if claim_type == "flood":
        # More rain = more damage
        score = min(100, int(rainfall * 0.8))
    elif claim_type == "drought":
        # Less rain + high temp = more damage
        score = max(0, min(100, int(100 - rainfall * 2 + (temp - 35) * 3)))
    elif claim_type == "pest":
        # 25-35°C + moderate humidity = ideal pest conditions
        humidity = weather.get("humidity")
        if humidity is None:
            return 0
        temp_factor = max(0, 20 - abs(temp - 30))  # Peak at 30°C
        score = min(100, int(temp_factor * 3 + humidity * 0.3))
    elif claim_type in ["cyclone", "hailstorm"]:
        # High wind + rain
        wind = weather.get("wind_speed")
        if wind is None:
            return 0
        score = min(100, int(wind * 1.5 + rainfall * 0.3))
    else:
        score = 50

    return max(0, min(100, score))
