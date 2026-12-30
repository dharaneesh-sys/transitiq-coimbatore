export type TrafficLevel = "low" | "moderate" | "heavy";
export type RouteStatus = "underutilized" | "healthy" | "near-capacity" | "over-capacity";

export interface StopDef {
  id: string;
  name: string;
  lat: number;
  lng: number;
  zone: string;
  is_essential: boolean;
  equity_tag: string | null;
}

export interface CorridorDef {
  id: string;
  name: string;
  short_name: string;
  road_name: string;
  color: string;
  stop_ids: string[];
  bypass_stop_ids: string[];
  bypass_name: string;
  bypass_description: string;
  bus_count: number;
  min_bus_count: number;
  capacity_per_bus: number;
  equity_weight: number;
  round_trip_min: number;
  timing_hub: string;
}

export interface IncidentDef {
  id: string;
  label: string;
  description: string;
  penalty_mult: number;
}

export interface PresetDef {
  id: string;
  label: string;
  short_label: string;
  description: string;
  hour: number;
  day_of_week: number;
  rain_mm: number;
  traffic_level: TrafficLevel;
  incident: string;
  surge_route_id: string;
  surge_pct: number;
  equity_weight: number;
  equity_guard: boolean;
}

export interface OsrmGeometryEntry {
  primary: {
    source: string;
    distance_km: number;
    duration_min: number;
    coordinates: [number, number][];
  };
  bypass: {
    source: string;
    distance_km: number;
    duration_min: number;
    coordinates: [number, number][];
  };
}

export interface NetworkPayload {
  city: string;
  operator: string;
  center: [number, number];
  zoom: number;
  stops: StopDef[];
  corridors: CorridorDef[];
  incidents: IncidentDef[];
  presets: PresetDef[];
  osrm_geometries: Record<string, OsrmGeometryEntry>;
  total_fleet: number;
}

export interface ScenarioInput {
  hour: number;
  day_of_week: number;
  rain_mm: number;
  traffic_level: TrafficLevel;
  incident: string;
  surge_route_id: string;
  surge_pct: number;
  equity_weight: number;
  equity_guard: boolean;
}

export interface ShapDriver {
  driver: string;
  impact: number;
}

export interface CorridorResult {
  route_id: string;
  route_name: string;
  short_name: string;
  road_name: string;
  color: string;
  predicted_demand: number;
  xgb_prediction: number;
  lgbm_prediction: number;
  lower_90: number;
  upper_90: number;
  avg_speed_kmph: number;
  traffic_index: number;
  bus_count_before: number;
  bus_count_after: number;
  min_bus_count: number;
  capacity_before: number;
  capacity_after: number;
  load_factor_before: number;
  load_factor_after: number;
  status_before: RouteStatus;
  status_after: RouteStatus;
  excess_before: number;
  excess_after: number;
  headway_before_min: number;
  headway_after_min: number;
  wait_before_min: number;
  wait_after_min: number;
  equity_weight: number;
  equity_floor_met: boolean;
  shap: {
    base_value: number;
    prediction: number;
    drivers: ShapDriver[];
  };
}

export interface BusTransfer {
  from_route_id: string;
  from_route_name: string;
  to_route_id: string;
  to_route_name: string;
  buses: number;
  equity_protected: boolean;
  reason: string;
}

export interface BunchingControl {
  route_id: string;
  route_name: string;
  timing_hub_id: string;
  timing_hub_name: string;
  bunching_risk_before_pct: number;
  bunching_risk_after_pct: number;
  recommended_hold_sec: number;
  headway_cv_before: number;
  headway_cv_after: number;
  wait_time_saved_min: number;
}

export interface RouteRecommendation {
  route_id: string;
  route_name: string;
  road_name: string;
  primary_time_min: number;
  bypass_time_min: number;
  primary_distance_km: number;
  bypass_distance_km: number;
  bypass_name: string;
  bypass_description: string;
  skipped_optional_stops: string[];
  essential_stops_preserved: boolean;
  recommend_bypass: boolean;
  time_saved_min: number;
  reason: string;
}

export interface NetworkMetrics {
  total_buses: number;
  total_predicted_passengers: number;
  total_capacity: number;
  network_load_factor: number;
  over_capacity_count: number;
  underutilized_count: number;
  avg_wait_min: number;
  avg_bunching_risk_pct: number;
  total_excess_passengers: number;
}

export interface SimulationResult {
  scenario: ScenarioInput;
  corridors: CorridorResult[];
  bus_transfers: BusTransfer[];
  bunching_controls: BunchingControl[];
  solver: {
    engine: string;
    status: string;
    solve_time_ms: number;
    total_fleet_before: number;
    total_fleet_after: number;
    fleet_conserved: boolean;
    equity_guard_enabled: boolean;
    equity_weight: number;
    milp_total_overload: number;
    greedy_total_overload: number;
    overload_reduction_vs_baseline_pct: number;
    milp_beats_or_matches_greedy: boolean;
  };
  before_metrics: NetworkMetrics;
  after_metrics: NetworkMetrics;
  carbon_roi: {
    co2_saved_kg_day: number;
    fuel_saved_liters_day: number;
    passenger_hours_saved_day: number;
    annual_savings_inr_lakhs: number;
  };
  route_recommendations: RouteRecommendation[];
}

export interface ForecastPoint {
  hour: string;
  hour_num: number;
  predicted: number;
  lower_90: number;
  upper_90: number;
  baseline_capacity: number;
}

export interface ModelMetricRow {
  name: string;
  type: string;
  mae: number;
  rmse: number;
  r2: number;
  mape: number;
  is_active: boolean;
}

export interface MlMetricsPayload {
  dataset_rows: number;
  train_rows: number;
  test_rows: number;
  split_strategy: string;
  training_duration_s: number;
  residual_std: number;
  models: ModelMetricRow[];
  feature_importance: { feature: string; label: string; importance: number }[];
  last_trained_at: string;
}

export interface HotspotCluster {
  cluster_id: number;
  name: string;
  lat: number;
  lng: number;
  ping_count: number;
  estimated_hourly_demand: number;
  nearest_stop_id: string;
  nearest_stop_name: string;
  distance_to_stop_km: number;
  underserved: boolean;
  recommended_action: string;
}

export interface HotspotsPayload {
  algorithm: string;
  eps_degrees: number;
  min_samples: number;
  total_pings: number;
  noise_pings: number;
  cluster_count: number;
  clusters: HotspotCluster[];
  proposed_feeder: {
    name: string;
    coordinates: [number, number][];
    estimated_daily_capture: number;
  };
}

export interface CommuterOption {
  type: string;
  route_ids: string[];
  route_label: string;
  stops_sequence: string[];
  travel_min: number;
  wait_min: number;
  total_journey_min: number;
  load_factor_pct: number;
  crowding_label: string;
  headway_min: number;
  transfer_stop: string | null;
  recommended: boolean;
  reason: string;
}
