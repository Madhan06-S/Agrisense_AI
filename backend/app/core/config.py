import os
from typing import Optional
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


_BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
_ROOT_DIR = os.path.dirname(_BASE_DIR)
_DB_PATH = os.path.join(_BASE_DIR, "agrisense.db")

# Committed to the repository, so it is public knowledge: development only.
DEFAULT_UPI_WEBHOOK_SECRET = "agrisense_upi_webhook_secret_key"

class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    PROJECT_NAME: str = "AgriSense AI"
    API_V1_STR: str = "/api/v1"
    
    SECRET_KEY: str = "agrisense_dev_secret_key_minimum_32_characters_long"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 240
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    
    # Cookies
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"
    
    # Payments & Webhooks
    UPI_WEBHOOK_SECRET: str = DEFAULT_UPI_WEBHOOK_SECRET
    # Fernet key encrypting bank details at rest; must stay stable across restarts.
    BANK_DETAILS_ENCRYPTION_KEY: Optional[str] = None
    ALERT_WEBHOOK_URL: Optional[str] = None
    DEV_RESET_SECRET: Optional[str] = None
    
    # Database
    DATABASE_URL: str = f"sqlite+aiosqlite:///{_DB_PATH}"
    
    # Redis & Celery
    REDIS_URL: str = "redis://localhost:6379/0"
    
    # OpenWeatherMap
    OPENWEATHER_API_KEY: Optional[str] = None

    # OpenRouter (LLM copilot)
    OPENROUTER_API_KEY: Optional[str] = None
    OPENROUTER_MODEL: str = "google/gemini-2.5-flash-lite"
    OPENROUTER_VISION_MODEL: str = "google/gemini-2.5-flash-lite"

    # SMS / OTP delivery (OnlineSMSService — DLT-compliant, no minimum recharge)
    ONLINESMS_API_KEY: Optional[str] = None
    SMS_SENDER_ID: Optional[str] = None  # Approved DLT sender ID (6-char header). Leave None: API returns a clear error.
    # Abuse guards for /auth/send-otp (each send costs real money when the key is set)
    OTP_RESEND_COOLDOWN_SECONDS: int = 60
    OTP_MAX_SENDS_PER_PHONE_PER_DAY: int = 5

    # Google Earth Engine (GEE)
    GEE_SERVICE_ACCOUNT: Optional[str] = None
    GEE_KEY_FILE: Optional[str] = None
    GEE_KEY_CONTENT: Optional[str] = None  # Support JSON key string directly
    GEE_PROJECT: Optional[str] = None
    
    # Storage
    STORAGE_BACKEND: str = "local"  # 'local' or 'minio'
    LOCAL_STORAGE_DIR: str = "./data"
    MINIO_ENDPOINT: str = "localhost:9000"
    MINIO_ACCESS_KEY: str = "minioadmin"
    MINIO_SECRET_KEY: str = "minioadminpassword"
    MINIO_SECURE: bool = False
    MINIO_BUCKET_RAW: str = "raw-data"
    MINIO_BUCKET_PROCESSED: str = "processed-data"
    
    model_config = SettingsConfigDict(
        # Resolve the project-root .env independently of the working directory,
        # with an optional backend/.env taking precedence when present.
        env_file=(os.path.join(_ROOT_DIR, ".env"), os.path.join(_BASE_DIR, ".env")),
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore"
    )

    @property
    def DEMO_MODE(self) -> bool:
        return self.ENVIRONMENT.lower() != "production"

    @property
    def SQLITE_DB_PATH(self) -> Optional[str]:
        """File path of the SQLite database in DATABASE_URL, or None for other backends."""
        url = (self.DATABASE_URL or "").strip()
        prefix = "sqlite+aiosqlite:///"
        alt_prefix = "sqlite:///"
        if url.startswith(prefix):
            return url[len(prefix):] or None
        if url.startswith(alt_prefix):
            return url[len(alt_prefix):] or None
        return None

    @model_validator(mode="after")
    def validate_production_config(self):
        if self.ENVIRONMENT.lower() == "production":
            insecure_keys = [
                "agrisense_dev_secret_key_minimum_32_characters_long",
                "government_secure_key_for_agrisense",
                "secret",
                "changeme",
                "123456"
            ]
            if not self.SECRET_KEY or len(self.SECRET_KEY) < 32 or self.SECRET_KEY in insecure_keys:
                raise ValueError("Invalid or insecure SECRET_KEY in production mode. Must be at least 32 characters long.")
            
            if "sqlite" in self.DATABASE_URL.lower():
                raise ValueError("SQLite DATABASE_URL is not permitted in production environment.")
            
            if self.STORAGE_BACKEND.lower() == "minio":
                if self.MINIO_ACCESS_KEY == "minioadmin" or self.MINIO_SECRET_KEY == "minioadminpassword":
                    raise ValueError("Default MinIO credentials are not permitted in production mode.")
                if not self.MINIO_SECURE:
                    raise ValueError("MinIO TLS (MINIO_SECURE=True) is required in production mode.")
        return self

settings = Settings()

