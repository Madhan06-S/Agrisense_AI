from pydantic import BaseModel, field_validator, model_validator
from typing import Optional, Any
from datetime import date, datetime


class FarmCreate(BaseModel):
    name: str
    crop_type: str
    sowing_date: Optional[date] = None
    insurance_scheme: Optional[str] = "PMFBY"  # PMFBY or RWBCIS
    insurance_policy_number: Optional[str] = None
    khasra_number: Optional[str] = None
    season: Optional[str] = "Kharif"
    # Location of the plot, detected from the map pin / reverse geocoding
    state: Optional[str] = None
    district: Optional[str] = None
    taluka: Optional[str] = None
    village: Optional[str] = None
    # GeoJSON polygon from Leaflet draw
    boundary_geojson: Optional[dict] = None

    @model_validator(mode='before')
    @classmethod
    def accept_boundary_alias(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if "boundary" in data and "boundary_geojson" not in data:
                data["boundary_geojson"] = data["boundary"]
        return data



class FarmUpdate(BaseModel):
    name: Optional[str] = None
    crop_type: Optional[str] = None
    sowing_date: Optional[date] = None
    insurance_policy_number: Optional[str] = None
    khasra_number: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    taluka: Optional[str] = None
    village: Optional[str] = None
    boundary_geojson: Optional[dict] = None


class FarmOut(BaseModel):
    id: int
    farmer_id: int
    name: str
    crop_type: str
    area_hectares: Optional[float]
    sowing_date: Optional[date]
    insurance_policy_number: Optional[str]
    khasra_number: Optional[str] = None
    state: Optional[str] = None
    district: Optional[str] = None
    taluka: Optional[str] = None
    village: Optional[str] = None
    boundary_geojson: Optional[dict] = None  # populated by endpoint
    created_at: datetime

    model_config = {"from_attributes": True}


class FarmListOut(BaseModel):
    id: int
    name: str
    crop_type: str
    area_hectares: Optional[float]
    created_at: datetime

    model_config = {"from_attributes": True}
