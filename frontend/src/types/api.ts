export type TrafficLevel = "low" | "moderate" | "heavy";
export type RouteStatus = "underutilized" | "healthy" | "near-capacity" | "over-capacity";

export interface ProvenanceLayer {
  category: string;
  status: string;
  detail: string;
}

export interface DataProvenance {
  simulation_mode: boolean;
  summary_badge: string;
  layers: ProvenanceLayer[];
}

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
  narrow_road_factor?: number;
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
  network_label: string;
  center: [number, number];
  zoom: number;
  stops: StopDef[];
  corridors: CorridorDef[];
  incidents: IncidentDef[];
  presets: PresetDef[];
  osrm_geometries: Record<string, OsrmGeometryEntry>;
  total_fleet: number;
  provenance: DataProvenance;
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
  kind?: "model" | "post_model";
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
  donor_floor: number;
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
    explained_model: string;
    base_value: number;
    model_output: number;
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
  donor_load_after_pct: number;
  receiver_load_before_pct: number;
  receiver_load_after_pct: number;
  donor_safety_ok: boolean;
  min_service_ok: boolean;
  equity_protected: boolean;
  reason: string;
}

export interface BunchingControl {
  route_id: string;
  route_name: string;
  timing_hub_id: string;
  timing_hub_name: string;
  travel_time_cv: number;
  scheduled_headway_before_min: number;
  scheduled_headway_after_min: number;
  headway_cv_before: number;
  headway_cv_after_realloc: number;
  headway_cv_after: number;
  bunching_pct_before: number;
  bunching_pct_after: number;
  wait_before_min: number;
  wait_after_realloc_min: number;
  wait_after_min: number;
  recommended_hold_sec: number;
  max_hold_sec: number;
  wait_time_saved_min: number;
}

export interface RouteRecommendation {
  route_id: string;
  route_name: string;
  road_name: string;
  methodology: string;
  selected_alignment: string;
  alternative_alignment: string;
  primary_time_min: number;
  bypass_time_min: number;
  effective_bypass_cost_min: number;
  coverage_penalty_min: number;
  incident_delay_min: number;
  primary_distance_km: number;
  bypass_distance_km: number;
  bypass_name: string;
  bypass_description: string;
  required_essential_stops: string[];
  skipped_optional_stops: string[];
  essential_stops_preserved: boolean;
  graph_discovered_path: {
    stops: string[];
    stop_names: string[];
    time_min: number;
    distance_km: number;
    roads_used: string[];
  };
  recommend_bypass: boolean;
  time_saved_min: number;
  reason: string;
}

export interface ActionQueueItem {
  id: string;
  severity: "critical" | "high" | "medium" | "warning";
  category: string;
  title: string;
  detected: string;
  data_trigger: string;
  suggested_action: string;
  expected_impact: string;
  constraints_satisfied: boolean;
}

export interface ImpactAssumption {
  key: string;
  label: string;
  value: number;
  unit: string;
  note: string;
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

export interface SolverValidation {
  fleet_conserved: boolean;
  min_service_ok: boolean;
  min_service_violations: string[];
  donor_safety_ok: boolean;
  donor_safety_violations: string[];
  all_constraints_ok: boolean;
}

export interface SimulationResult {
  scenario: ScenarioInput;
  provenance: DataProvenance;
  corridors: CorridorResult[];
  bus_transfers: BusTransfer[];
  bunching_controls: BunchingControl[];
  headway_model: {
    kind: string;
    description: string;
    wait_formula: string;
    bunching_definition: string;
  };
  solver: {
    engine: string;
    status: string;
    constraints_relaxed: boolean;
    relaxation_note: string | null;
    objective_value: number | null;
    mip_gap: number | null;
    solve_time_ms: number;
    total_fleet_before: number;
    total_fleet_after: number;
    fleet_conserved: boolean;
    validation: SolverValidation;
    equity_guard_enabled: boolean;
    equity_weight: number;
    milp_total_overload: number;
    greedy_total_overload: number;
    greedy_allocation: Record<string, number>;
    greedy_constraints_ok: boolean;
    comparison_criterion: string;
    overload_reduction_vs_baseline_pct: number;
    milp_beats_or_matches_greedy: boolean;
    donor_safe_load_pct: number;
  };
  before_metrics: NetworkMetrics;
  after_metrics: NetworkMetrics;
  carbon_roi: {
    is_estimate: boolean;
    co2_saved_kg_day: number;
    fuel_saved_liters_day: number;
    passenger_hours_saved_day: number;
    annual_savings_inr_lakhs: number;
    riders_retained_day: number;
    assumptions: ImpactAssumption[];
    formulas: string[];
  };
  route_recommendations: RouteRecommendation[];
  action_queue: ActionQueueItem[];
}

export interface ForecastPoint {
  hour: string;
  hour_num: number;
  predicted: number;
  lower_90: number;
  upper_90: number;
  band: number;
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
  dataset_kind: string;
  split_strategy: string;
  evaluation_context: string;
  training_duration_s: number;
  ensemble_weights: { xgboost: number; lightgbm: number };
  models: ModelMetricRow[];
  feature_importance: { feature: string; label: string; importance: number }[];
  interval: {
    method: string;
    calibration: string;
    evaluation: string;
    empirical_coverage_pct: number;
    per_route: Record<string, [number, number]>;
  };
  inference_lag_method: string;
  last_trained_at: string;
}

export interface HotspotCluster {
  cluster_id: number;
  name: string;
  land_use: string;
  lat: number;
  lng: number;
  ping_count: number;
  estimated_hourly_demand: number;
  nearest_stop_id: string;
  nearest_stop_name: string;
  distance_to_stop_km: number;
  underserved: boolean;
  why_flagged: string;
  recommended_action: string;
}

export interface HotspotsPayload {
  algorithm: string;
  distance_metric: string;
  eps_km: number;
  eps_degrees: number;
  min_samples: number;
  is_synthetic: boolean;
  data_provenance: string;
  total_pings: number;
  noise_pings: number;
  cluster_count: number;
  clusters: HotspotCluster[];
  proposed_feeder: {
    name: string;
    routing_method: string;
    length_km: number;
    anchor_hubs: string[];
    served_clusters: string[];
    coordinates: [number, number][];
    estimated_daily_capture: number;
    rationale: string;
  };
}

export interface CommuterLeg {
  route_id: string;
  route_name: string;
  full_route_name: string;
  road_name: string;
  color: string;
  board_stop_id: string;
  board_stop_name: string;
  alight_stop_id: string;
  alight_stop_name: string;
  stop_ids: string[];
  stop_names: string[];
  stop_count: number;
  ride_min: number;
  distance_km: number;
  incident_delay_min: number;
  wait_min: number;
  headway_min: number;
  crowding_pct: number;
  crowding_label: string;
  geometry: [number, number][];
}

export interface CommuterOption {
  type: string;
  route_ids: string[];
  route_label: string;
  stop_ids_sequence: string[];
  stops_sequence: string[];
  travel_min: number;
  wait_min: number;
  total_journey_min: number;
  distance_km: number;
  load_factor_pct: number;
  crowding_label: string;
  headway_min: number;
  transfer_stop_id: string | null;
  transfer_stop: string | null;
  service_advisory: string | null;
  legs: CommuterLeg[];
  recommended: boolean;
  reason: string;
}

export interface CommuterResponse {
  origin_id: string;
  destination_id: string;
  disclaimer: string;
  options: CommuterOption[];
}
