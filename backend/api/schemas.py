"""Strict Pydantic v2 schemas for TRANSITIQ 2.0 FastAPI backend."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

TrafficLevel = Literal["low", "moderate", "heavy"]


class SimulateRequest(BaseModel):
    hour: int = Field(default=18, ge=0, le=23)
    day_of_week: int = Field(default=3, ge=0, le=6)
    rain_mm: float = Field(default=28.0, ge=0.0, le=60.0)
    traffic_level: TrafficLevel = "heavy"
    incident: str = "ganapathy_choke"
    surge_route_id: str = "CBE-S11"
    surge_pct: float = Field(default=45.0, ge=0.0, le=80.0)
    equity_weight: float = Field(default=0.65, ge=0.0, le=1.0)
    equity_guard: bool = True


class HotspotsRequest(BaseModel):
    hour: int = Field(default=18, ge=0, le=23)
    rain_mm: float = Field(default=28.0, ge=0.0, le=60.0)
    surge_pct: float = Field(default=45.0, ge=0.0, le=80.0)


class PassengerRequest(BaseModel):
    origin_id: str = "GPM"
    destination_id: str = "CHZ"
    hour: int = Field(default=18, ge=0, le=23)
    day_of_week: int = Field(default=3, ge=0, le=6)
    rain_mm: float = Field(default=12.0, ge=0.0, le=60.0)
    traffic_level: TrafficLevel = "heavy"
    incident: str = "ganapathy_choke"
    surge_route_id: str = "CBE-S11"
    surge_pct: float = Field(default=35.0, ge=0.0, le=80.0)
    equity_weight: float = Field(default=0.65, ge=0.0, le=1.0)
    equity_guard: bool = True
