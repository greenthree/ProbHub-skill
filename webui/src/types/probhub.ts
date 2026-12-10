export interface ProblemSample {
  input: string;
  output: string;
  _name?: string;
}

export interface ProblemQuote {
  text: string;
  source: string;
}

export interface ProblemStatement {
  description?: string;
  input?: string;
  output?: string;
  notes?: string;
  quote?: ProblemQuote;
}

export interface ProblemMeta {
  display_name: string;
  tags?: string[];
  time_limit?: number;
  memory_limit?: number;
  difficulty?: number;
  samples?: ProblemSample[];
  [key: string]: unknown;
}

export interface EditorProblem {
  _id?: string;
  _revision?: string;
  _workspace_revision?: string;
  problem: ProblemMeta;
  statement: ProblemStatement;
  [key: string]: unknown;
}

export interface CoverConfig {
  title: string;
  subtitle: string;
  author: string;
  date: string;
  logo: string;
  logo_width: string;
  logo_space_above: string;
  logo_space_below: string;
  [key: string]: unknown;
}

export interface HealthRemediation {
  action_code: string;
  description?: string;
  command?: string[];
  manual_review_required?: boolean;
}

export interface HealthProblemItem {
  id: string;
  name: string;
  artifacts: {
    state: string;
    pdf: string;
    zip: string;
    manifest: string;
    stale_fields: string[];
  };
  checks: {
    sample: { state: string };
    judge: { state: string };
    judge_qa: { state: string };
    stress: { state: string };
    mutation: { state: string };
  };
  lint: {
    errors: unknown[];
    warnings: unknown[];
  };
  constraints: {
    state: string;
    aggregate_state: string;
  };
  checkpoint: {
    revision_id?: string | null;
  };
  evidence: {
    calibration: {
      state: string;
      accepted?: Array<{ program?: string; headroom_factor?: number | null }>;
      resource_kills?: Array<{ status?: string; program?: string }>;
      measurement_note?: string;
    };
  };
  remediations?: HealthRemediation[];
}

export interface HealthDeliveryItem {
  id?: string;
  sealed?: unknown;
  qa?: unknown;
  evidence?: unknown;
  pdf?: unknown;
  zip?: unknown;
  manifest?: unknown;
  requires?: string[] | string;
}

export interface HealthSummary {
  success: boolean;
  schema_version?: number;
  generation: {
    state: string;
    complete?: boolean;
    all_sealed?: boolean;
  };
  problems: HealthProblemItem[];
  delivery?: {
    state?: string;
    items?: HealthDeliveryItem[];
  };
  error?: string;
}

export interface CoverageGroup {
  name?: string;
  role?: string;
  patterns?: string[];
  targets?: string[];
  sample_cases?: number;
  secret_cases?: number;
  secret_ratio?: number;
}

export interface CoverageRecipe {
  recipe_hash?: string;
  generator?: string;
  manual?: boolean;
  groups?: string[];
  present?: boolean;
}

export interface CoverageWrongRow {
  program?: string;
  matched_case_count?: number | null;
  expected_groups?: string[];
  state?: string;
}

export interface CoverageQa {
  state?: string;
  matched_case_count?: number | null;
  declared_cases?: number | null;
  configured?: unknown;
  manual_review_probes?: unknown[];
  probes?: Array<{ manual_review_required?: boolean }>;
  manual_review_required?: boolean;
}

export interface CoverageImpact {
  state?: string;
  source_revision?: string;
  stale_fields?: string[] | string;
  requires?: string[] | string;
  source_changed?: boolean;
}

export interface CoverageProblemItem {
  id?: string;
  name?: string;
  state?: string;
  wrong?: CoverageWrongRow[];
  judge_qa?: CoverageQa;
  impact?: CoverageImpact;
  coverage?: {
    groups?: CoverageGroup[];
    recipes?: CoverageRecipe[];
    wrong?: CoverageWrongRow[];
    judge_qa?: CoverageQa;
    impact?: CoverageImpact;
    secret_summary?: {
      cases?: number | null;
      input_bytes?: number | null;
      answer_bytes?: number | null;
    };
    ungrouped_secret_cases?: number | null;
  };
}

export interface CoverageSummary {
  success: boolean;
  schema_version?: number;
  source_revision?: string | null;
  problems?: CoverageProblemItem[];
  error?: string;
}

export interface SandboxProblemInfo {
  matched: boolean;
  runnable?: boolean;
  reason?: string;
  dir?: string;
  data_count?: number;
  sample_count?: number;
  secret_count?: number;
  limits?: {
    time?: number;
    memory?: number;
  };
  files?: {
    validator?: string;
    std?: string[];
    brute?: string[];
    wrong?: string[];
  };
}

export interface SandboxCaseResult {
  case: string;
  program: string;
  kind?: string;
  status: string;
  time: number;
  memory?: number | null;
  message?: string;
  groups?: string[];
  timeout_kind?: string | null;
  transcript_truncated?: boolean;
  passes_executed?: number | null;
}

export interface TranscriptEntry {
  direction: 'interactor_to_solution' | 'solution_to_interactor' | string;
  data: string;
  pass?: number;
}

export interface TranscriptRound {
  index: number;
  label: string;
  duration_ms?: number;
  bytes_in?: number;
  bytes_out?: number;
  status: string;
  entries: TranscriptEntry[];
}

export interface TranscriptView {
  mode: string;
  status: string;
  timeout_kind?: 'idle' | 'total' | string | null;
  transcript_bytes: number;
  transcript_limit: number;
  transcript_truncated: boolean;
  rounds: TranscriptRound[];
}

export interface SandboxTranscriptItem {
  kind?: string;
  program?: string;
  case?: string;
  judge_type?: string;
  status?: string;
  timeout_kind?: string | null;
  transcript_bytes?: number;
  transcript_limit?: number;
  transcript_view?: TranscriptView | null;
  entries?: TranscriptEntry[];
  truncated?: boolean;
  cached?: boolean;
}

export interface SandboxExpectation {
  program: string;
  ok: boolean;
  expected_statuses?: string[];
  forbidden_statuses?: string[];
  groups?: string[];
  first_forbidden?: { case: string; status: string } | null;
  first_expected_match?: { case: string; status: string } | null;
  first_non_ac?: { case: string; status: string } | null;
}

export interface SandboxResult {
  compiles?: Array<{ kind: string; ok: boolean | null; file?: string; stderr?: string }>;
  validator?: Array<{ ok: boolean; case?: string }>;
  summaries?: Record<string, {
    kind: string;
    program: string;
    stats: Record<string, number>;
    expectation?: { ok?: boolean };
  }>;
  cases?: SandboxCaseResult[];
  expectations?: Record<string, SandboxExpectation>;
  transcripts?: SandboxTranscriptItem[];
  submission?: {
    verdict?: string;
    workspace_cleaned?: boolean;
    cleanup_error?: string;
  };
}

export type ActiveView = 'overview' | 'contest-health' | 'problem';
export type ProblemTab = 'statement' | 'sandbox' | 'health' | 'coverage';
export type ThemeMode = 'dark' | 'light';
export type SaveStatus = '' | 'saving' | 'saved' | 'error' | 'conflict';

export type WebUiActionName =
  | 'remediation'
  | 'lint'
  | 'judge'
  | 'judge-qa'
  | 'sample-check'
  | 'gen'
  | 'stress'
  | 'mutation'
  | 'seal'
  | 'assemble'
  | 'package'
  | 'verify-package';

export interface WorkspacePackageItem {
  path: string;
  name: string;
  size_bytes: number;
  mtime: number;
}

export interface StressCounterexampleSummary {
  artifact: string;
  path: string;
  created_at: string;
  mtime: number;
  kind: string;
  reason: string;
  message: string;
  judge_type: string;
  seed?: number | null;
  round?: number | null;
  replayable: boolean;
  brute?: string | null;
  has_accepted_transcript: boolean;
  has_brute_transcript: boolean;
}

export interface StressCounterexampleDetail {
  artifact: string;
  path: string;
  metadata: Record<string, unknown>;
  accepted_transcript: TranscriptView | null;
  brute_transcript: TranscriptView | null;
}

export interface ActionTaskItem {
  jobId: string;
  action: WebUiActionName;
  actionCode?: string | null;
  problemId?: string | null;
  label: string;
  displayCommand: string;
  status: 'queued' | 'running' | 'cancelling' | 'success' | 'failed' | 'cancelled';
  startedAt: string;
  logs: string;
  result: Record<string, unknown> | null;
}
