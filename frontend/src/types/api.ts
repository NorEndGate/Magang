// Kontrak TypeScript yang dipetakan 1-ke-1 dengan Pydantic schemas di backend/app/schemas/*

export type ProjectRole = 'pm' | 'resolver' | 'requester';

export type TicketStatus =
  | 'open'
  | 'in_progress'
  | 'pending'
  | 'resolved'
  | 'closed'
  | 'cancelled';

export type PriorityLabel = 'low' | 'medium' | 'high';

export type CancellationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ApiValidationErrorItem {
  field: string;
  message: string;
  type: string;
}

export interface ApiErrorPayload {
  error_code: string;
  detail: string;
  errors?: ApiValidationErrorItem[];
}

// --- Health ---

export interface HealthResponse {
  status: string;
}

export interface DatabaseHealthResponse {
  status: string;
  database: string;
}

// --- Auth ---

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ProjectMembershipBrief {
  project_id: number;
  project_code: string;
  project_name: string;
  role: ProjectRole;
  is_lead_resolver: boolean;
}

export interface UserMeResponse {
  id: number;
  email: string;
  full_name: string;
  is_pm_admin: boolean;
  is_active: boolean;
  must_change_password: boolean;
  projects: ProjectMembershipBrief[];
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in_minutes: number;
  user: UserMeResponse;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

// --- Users ---

export interface UserCreate {
  email: string;
  full_name: string;
  password: string;
  is_pm_admin?: boolean;
}

export interface UserUpdate {
  full_name?: string | null;
  is_pm_admin?: boolean | null;
  is_active?: boolean | null;
  reset_password?: string | null;
}

export interface UserResponse {
  id: number;
  email: string;
  full_name: string;
  is_pm_admin: boolean;
  is_active: boolean;
  must_change_password: boolean;
  created_at: string;
  updated_at: string;
}

// --- Projects & SPK Config ---

export interface SpkConfigUpdate {
  weight_urgency: number;
  weight_workdays_to_deadline: number;
  weight_max_estimated_days: number;
  threshold_medium: number;
  threshold_high: number;
}

export interface SpkConfigResponse extends SpkConfigUpdate {
  id: number;
  project_id: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectCreate {
  code: string;
  name: string;
  description?: string;
  ai_context?: string;
}

export interface ProjectUpdate {
  name?: string | null;
  description?: string | null;
  ai_context?: string | null;
  is_active?: boolean | null;
}

export interface ProblemCategoryCreate {
  name: string;
  description?: string;
  default_estimated_days?: number | null;
}

export interface ProblemCategoryUpdate {
  name?: string | null;
  description?: string | null;
  default_estimated_days?: number | null;
  is_active?: boolean | null;
}

export interface ProblemCategoryResponse {
  id: number;
  project_id: number;
  name: string;
  description: string;
  default_estimated_days: number | null;
  is_fallback: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProjectComponentCreate {
  name: string;
  description?: string;
}

export interface ProjectComponentUpdate {
  name?: string | null;
  description?: string | null;
  is_active?: boolean | null;
}

export interface ProjectComponentResponse {
  id: number;
  project_id: number;
  name: string;
  description: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MembershipCreate {
  user_id: number;
  role: ProjectRole;
  is_lead_resolver?: boolean;
}

export interface MembershipUpdate {
  role?: ProjectRole | null;
  is_lead_resolver?: boolean | null;
}

export interface MembershipResponse {
  id: number;
  project_id: number;
  user_id: number;
  user_email: string;
  user_full_name: string;
  role: ProjectRole;
  is_lead_resolver: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProjectSummaryResponse {
  id: number;
  code: string;
  name: string;
  description: string;
  ai_context: string;
  is_active: boolean;
  my_role: ProjectRole | null;
  my_is_lead_resolver: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProjectDetailResponse extends ProjectSummaryResponse {
  categories: ProblemCategoryResponse[];
  components: ProjectComponentResponse[];
  spk_configuration: SpkConfigResponse | null;
}

export interface AiCategoryContext {
  name: string;
  description: string;
  default_estimated_days: number | null;
  is_fallback: boolean;
}

export interface AiComponentContext {
  name: string;
  description: string;
}

export interface ProjectAiContextResponse {
  project_id: number;
  project_code: string;
  project_name: string;
  description: string;
  ai_context: string;
  categories: AiCategoryContext[];
  components: AiComponentContext[];
}

// --- Holidays ---

export interface HolidayCreate {
  holiday_date: string; // YYYY-MM-DD
  name: string;
  description?: string;
}

export interface HolidayResponse {
  id: number;
  holiday_date: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

// --- Tickets ---

export interface UserBrief {
  id: number;
  email: string;
  full_name: string;
}

export interface TicketCreate {
  title: string;
  description: string;
  impacted_people: string;
  impacted_component_text: string;
  steps_tried?: string;
  proposed_deadline?: string | null;
  category_id?: number | null;
  component_id?: number | null;
}

export interface TicketUpdateReview {
  category_id?: number | null;
  component_id?: number | null;
  verified_urgency?: number | null;
  estimated_days_min?: number | null;
  estimated_days_max?: number | null;
  final_deadline?: string | null;
  final_priority?: PriorityLabel | null;
}

export interface TicketAssignRequest {
  resolver_id: number;
  note?: string;
}

export interface TicketStatusTransitionRequest {
  to_status: TicketStatus;
  note?: string;
  resolution_note?: string | null;
}

export interface TicketCommentCreate {
  body: string;
}

export interface TicketCancelRequest {
  reason: string;
}

export interface CancellationReviewRequest {
  decision: 'approved' | 'rejected';
  review_note?: string;
}

export interface TicketAssignmentResponse {
  id: number;
  ticket_id: number;
  resolver: UserBrief;
  assigned_by: UserBrief;
  note: string;
  is_active: boolean;
  created_at: string;
}

export interface TicketCommentResponse {
  id: number;
  ticket_id: number;
  author: UserBrief;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface TicketAttachmentResponse {
  id: number;
  ticket_id: number;
  uploaded_by: UserBrief;
  original_filename: string;
  content_type: string;
  file_size: number;
  download_url: string;
  created_at: string;
}

export interface TicketStatusHistoryResponse {
  id: number;
  ticket_id: number;
  from_status: TicketStatus | null;
  to_status: TicketStatus;
  changed_by: UserBrief;
  note: string;
  created_at: string;
}

export interface CancellationRequestResponse {
  id: number;
  ticket_id: number;
  requested_by: UserBrief;
  reason: string;
  status: CancellationRequestStatus;
  reviewed_by: UserBrief | null;
  review_note: string;
  reviewed_at: string | null;
  created_at: string;
}

export interface TicketSummaryResponse {
  id: number;
  ticket_code: string;
  project_id: number;
  title: string;
  status: TicketStatus;
  requester: UserBrief;
  assigned_resolver: UserBrief | null;
  category_id: number | null;
  category_name: string | null;
  component_id: number | null;
  component_name: string | null;
  verified_urgency: number | null;
  estimated_days_min: number | null;
  estimated_days_max: number | null;
  proposed_deadline: string | null;
  final_deadline: string | null;
  final_priority: PriorityLabel | null;
  is_locked: boolean;
  has_pending_cancellation: boolean;
  is_overdue: boolean;
  created_at: string;
  updated_at: string;
}

export interface TicketDetailResponse extends TicketSummaryResponse {
  description: string;
  impacted_people: string;
  impacted_component_text: string;
  steps_tried: string;
  resolution_note: string;
  started_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  cancelled_at: string | null;
  assignments: TicketAssignmentResponse[];
  comments: TicketCommentResponse[];
  attachments: TicketAttachmentResponse[];
  status_histories: TicketStatusHistoryResponse[];
  cancellation_requests: CancellationRequestResponse[];
}

export interface TicketCancelResponse {
  action: 'cancelled_immediately' | 'cancellation_requested';
  ticket_status: TicketStatus;
  has_pending_cancellation: boolean;
  cancellation_request: CancellationRequestResponse | null;
}

// --- SPK TOPSIS ---

export interface SpkFinalizeRequest {
  verified_urgency: number;
  final_deadline: string;
  estimated_days_min?: number | null;
  estimated_days_max: number;
  category_id?: number | null;
  component_id?: number | null;
  reference_date?: string | null;
  final_priority_override?: PriorityLabel | null;
  override_reason?: string;
}

export interface SpkDecisionResponse {
  id: number;
  project_id: number;
  ticket_id: number;
  ticket_code: string;
  decided_by_id: number;
  decided_by_name: string;
  reference_date: string;
  urgency: number;
  final_deadline: string;
  workdays_to_deadline: number;
  max_estimated_days: number;
  weight_urgency: number;
  weight_workdays_to_deadline: number;
  weight_max_estimated_days: number;
  threshold_medium: number;
  threshold_high: number;
  queue_size: number;
  distance_best: number;
  distance_worst: number;
  topsis_score: number;
  topsis_rank: number;
  recommended_priority: PriorityLabel;
  final_priority: PriorityLabel;
  override_reason: string;
  calculation_breakdown: Record<string, unknown>;
  created_at: string;
}

export interface SpkTopsisRowResponse {
  ticket_code: string;
  ticket_id: number | null;
  title: string | null;
  status: TicketStatus | null;
  final_deadline: string | null;
  final_priority: PriorityLabel | null;
  raw_criteria: Record<string, number>;
  normalized_values: Record<string, number>;
  weighted_values: Record<string, number>;
  distance_best: number;
  distance_worst: number;
  score: number;
  rank: number;
  recommended_priority: PriorityLabel;
}

export interface SpkQueueRankingResponse {
  project_id: number;
  reference_date: string;
  criteria_directions: Record<string, string>;
  raw_weights: Record<string, number>;
  normalized_weights: Record<string, number>;
  denominators: Record<string, number>;
  ideal_best: Record<string, number>;
  ideal_worst: Record<string, number>;
  threshold_medium: number;
  threshold_high: number;
  ranked_count: number;
  skipped_incomplete_ticket_codes: string[];
  items: SpkTopsisRowResponse[];
}

export interface SpkSimulationTicketInput {
  ticket_code: string;
  urgency: number;
  final_deadline?: string | null;
  workdays_to_deadline?: number | null;
  max_estimated_days: number;
}

export interface SpkSimulateRequest {
  reference_date?: string | null;
  weights?: SpkConfigUpdate | null;
  extra_holidays?: string[];
  tickets: SpkSimulationTicketInput[];
}

// --- AI Analysis, Notifications, Dashboard ---

export interface AiAnalysisResponse {
  id: number;
  project_id: number;
  ticket_id: number;
  attempt_number: number;
  status: string;
  provider_name: string;
  suggested_category_id: number | null;
  suggested_category_name: string | null;
  suggested_new_category: string | null;
  suggested_component_id: number | null;
  suggested_component_name: string | null;
  summary: string | null;
  clarification_questions: string[];
  suggested_urgency: number | null;
  estimated_days_min: number | null;
  estimated_days_max: number | null;
  estimation_rationale: string | null;
  estimation_uncertainty: string | null;
  error_message: string;
  is_reviewed: boolean;
  reviewed_by_id: number | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string;
  created_at: string;
}

export interface AiTicketAnalysisListResponse {
  ticket_id: number;
  ticket_code: string;
  ai_available: boolean;
  latest: AiAnalysisResponse | null;
  history: AiAnalysisResponse[];
}

export interface AiReviewRequest {
  review_note?: string;
}

export interface OverdueEvaluationResponse {
  project_id: number;
  reference_date: string;
  newly_marked_overdue_ticket_codes: string[];
  total_active_overdue_tickets: number;
  notifications_created: number;
}

export interface NotificationResponse {
  id: number;
  project_id: number;
  project_code: string;
  ticket_id: number;
  ticket_code: string;
  notification_type: string;
  title: string;
  message: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface MarkAllReadResponse {
  marked_count: number;
}

export interface CategoryCountItem {
  category_id: number | null;
  category_name: string;
  count: number;
}

export interface ResolutionMetrics {
  resolved_count: number;
  average_resolution_hours: number | null;
  average_handling_hours: number | null;
}

export interface DashboardSummaryResponse {
  scope: 'all_managed_projects' | 'project' | 'my_tickets';
  project_id: number | null;
  project_code: string | null;
  total_tickets: number;
  overdue_tickets: number;
  pending_cancellation_tickets: number;
  unread_notifications_count: number;
  by_status: Record<string, number>;
  by_priority: Record<string, number>;
  by_category: CategoryCountItem[];
  resolution_metrics: ResolutionMetrics;
}
