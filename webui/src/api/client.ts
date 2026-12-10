import type {
  CoverConfig,
  CoverageSummary,
  EditorProblem,
  HealthRemediation,
  HealthSummary,
  SandboxProblemInfo,
  SandboxResult,
  StressCounterexampleDetail,
  StressCounterexampleSummary,
  WebUiActionName,
  WorkspacePackageItem,
} from '../types/probhub';

function getCsrfToken(): string {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="probhub-csrf-token"]');
  return meta?.content ?? '';
}

let writerQueue: Promise<unknown> = Promise.resolve();

export function enqueueWriter<T>(operation: () => Promise<T>): Promise<T> {
  const next = writerQueue.then(operation, operation);
  writerQueue = next.catch(() => undefined);
  return next;
}

export interface ApiJsonResponse<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T & {
    success?: boolean;
    error?: string;
    code?: string;
    message?: string;
    suggestion?: string;
    remediation?: HealthRemediation;
  };
}

export async function postWriterJson<T = Record<string, unknown>>(
  url: string,
  payload: unknown,
  retries = 4
): Promise<ApiJsonResponse<T>> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-ProbHub-CSRF': getCsrfToken(),
      },
      body: JSON.stringify(payload),
    });

    let data: ApiJsonResponse<T>['data'];
    try {
      data = await response.json();
    } catch {
      data = { success: false, error: `HTTP ${response.status}` } as ApiJsonResponse<T>['data'];
    }

    const shouldRetry =
      (data.code === 'build_busy' || response.status === 503) && attempt < retries;
    if (!shouldRetry) {
      return { ok: response.ok, status: response.status, data };
    }
    await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
  }
}

export async function fetchSubtitles(): Promise<string[]> {
  const res = await fetch('/api/subtitles');
  const data = await res.json();
  if (!res.ok || !Array.isArray(data)) {
    throw new Error(data?.error || '无法读取排版集列表');
  }
  return data;
}

export async function fetchProblems(subtitle: string, signal?: AbortSignal): Promise<EditorProblem[]> {
  const res = await fetch(`/api/data?subtitle=${encodeURIComponent(subtitle)}`, { signal });
  const data = await res.json();
  if (!res.ok || !Array.isArray(data)) {
    throw new Error(data?.error || '题目数据加载失败');
  }
  return data;
}

export async function saveProblems(
  subtitle: string,
  problems: EditorProblem[]
): Promise<ApiJsonResponse<{ problems?: EditorProblem[] }>> {
  return postWriterJson('/api/data', { subtitle, problems });
}

export async function fetchCoverConfig(
  subtitle: string,
  signal?: AbortSignal
): Promise<{ success: boolean; config?: CoverConfig; error?: string }> {
  const res = await fetch(`/api/config/${encodeURIComponent(subtitle)}`, { signal });
  return res.json();
}

export async function saveCoverConfig(
  subtitle: string,
  config: CoverConfig
): Promise<ApiJsonResponse<{ config?: CoverConfig }>> {
  return postWriterJson(`/api/config/${encodeURIComponent(subtitle)}`, config);
}

export async function fetchPdfPageCount(subtitle: string, signal?: AbortSignal): Promise<number> {
  const res = await fetch(`/api/pdf-pages/${encodeURIComponent(subtitle)}`, { signal });
  const data = await res.json();
  return typeof data?.pages === 'number' && data.pages > 0 ? data.pages : 0;
}

export async function compilePreviewPdf(
  subtitle: string
): Promise<ApiJsonResponse<{ preview?: boolean }>> {
  return postWriterJson('/api/compile', { subtitle });
}

export async function distributeContestPdfs(
  subtitle: string
): Promise<
  ApiJsonResponse<{
    distributed?: Array<{ name: string; status: string; dir?: string; zip?: string }>;
    batch_id?: string;
  }>
> {
  return postWriterJson('/api/distribute', { subtitle });
}

export async function fetchHealth(subtitle: string, signal?: AbortSignal): Promise<HealthSummary> {
  const res = await fetch(`/api/health?subtitle=${encodeURIComponent(subtitle)}`, { signal });
  const data = await res.json();
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || '健康状态暂不可用');
  }
  return data;
}

export async function fetchCoverage(subtitle: string, signal?: AbortSignal): Promise<CoverageSummary> {
  const res = await fetch(`/api/coverage?collection=${encodeURIComponent(subtitle)}`, { signal });
  const data = await res.json();
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || '数据覆盖摘要暂不可用');
  }
  return data;
}

export async function fetchSandboxProblemInfo(
  subtitle: string,
  index: number,
  signal?: AbortSignal
): Promise<SandboxProblemInfo> {
  const res = await fetch(
    `/api/sandbox/problem?subtitle=${encodeURIComponent(subtitle)}&index=${index}`,
    { signal }
  );
  const data = await res.json();
  if (!data?.success) {
    return { matched: false, reason: data?.error || '加载失败' };
  }
  return data.info;
}

export async function startSandboxJob(
  subtitle: string,
  index: number
): Promise<ApiJsonResponse<{ job_id?: string; status?: string }>> {
  return postWriterJson('/api/sandbox/run', { subtitle, index }, 1);
}

export async function pollSandboxJobStatus(jobId: string): Promise<{
  success: boolean;
  status?: string;
  logs?: string;
  result?: SandboxResult | null;
  error?: string;
}> {
  const res = await fetch(`/api/sandbox/job/${jobId}`);
  return res.json();
}

export async function cancelSandboxJob(jobId: string): Promise<{ success: boolean; error?: string }> {
  const res = await fetch(`/api/sandbox/job/${jobId}/cancel`, {
    method: 'POST',
    headers: { 'X-ProbHub-CSRF': getCsrfToken() },
  });
  return res.json();
}

export async function startSubmissionJob(
  subtitle: string,
  index: number,
  file: File
): Promise<ApiJsonResponse<{ job_id?: string; status?: string }>> {
  const form = new FormData();
  form.append('subtitle', subtitle);
  form.append('index', String(index));
  form.append('source', file, file.name);

  const response = await fetch('/api/submission/run', {
    method: 'POST',
    headers: { 'X-ProbHub-CSRF': getCsrfToken() },
    body: form,
  });

  let data: ApiJsonResponse<{ job_id?: string; status?: string }>['data'];
  try {
    data = await response.json();
  } catch {
    data = { success: false, error: `HTTP ${response.status}` };
  }
  return { ok: response.ok, status: response.status, data };
}

export async function pollSubmissionJobStatus(jobId: string): Promise<{
  success: boolean;
  status?: string;
  verdict?: string;
  logs?: string;
  result?: SandboxResult | null;
  error?: string;
}> {
  const res = await fetch(`/api/submission/job/${jobId}`);
  return res.json();
}

export async function cancelSubmissionJob(jobId: string): Promise<{ success: boolean; error?: string }> {
  const res = await fetch(`/api/submission/job/${jobId}/cancel`, {
    method: 'POST',
    headers: { 'X-ProbHub-CSRF': getCsrfToken() },
  });
  return res.json();
}

export async function fetchWorkspacePackages(subtitle: string): Promise<WorkspacePackageItem[]> {
  const res = await fetch(`/api/actions/packages?subtitle=${encodeURIComponent(subtitle)}`);
  const data = await res.json();
  if (!res.ok || !data?.success) {
    return [];
  }
  return Array.isArray(data.packages) ? data.packages : [];
}

export async function fetchStressArtifacts(
  subtitle: string,
  problemId: string
): Promise<{
  artifacts: StressCounterexampleSummary[];
  latest: StressCounterexampleDetail | null;
}> {
  const res = await fetch(
    `/api/actions/stress-artifacts?subtitle=${encodeURIComponent(subtitle)}&problem_id=${encodeURIComponent(problemId)}`
  );
  const data = await res.json();
  if (!res.ok || !data?.success) {
    return { artifacts: [], latest: null };
  }
  return {
    artifacts: Array.isArray(data.artifacts) ? data.artifacts : [],
    latest: data.latest ?? null,
  };
}

export async function fetchStressArtifactDetail(
  subtitle: string,
  problemId: string,
  artifact: string
): Promise<StressCounterexampleDetail | null> {
  const res = await fetch(
    `/api/actions/stress-artifact?subtitle=${encodeURIComponent(subtitle)}&problem_id=${encodeURIComponent(problemId)}&artifact=${encodeURIComponent(artifact)}`
  );
  const data = await res.json();
  if (!res.ok || !data?.success) {
    return null;
  }
  return {
    artifact: data.artifact,
    path: data.path,
    metadata: data.metadata || {},
    accepted_transcript: data.accepted_transcript ?? null,
    brute_transcript: data.brute_transcript ?? null,
  };
}

export async function startWorkspaceAction(
  subtitle: string,
  action: WebUiActionName,
  options?: { problem_id?: string | null; params?: Record<string, unknown> }
): Promise<
  ApiJsonResponse<{
    job_id?: string;
    status?: string;
    action?: WebUiActionName;
    action_code?: string | null;
    problem_id?: string | null;
    display_command?: string;
  }>
> {
  return postWriterJson(
    '/api/actions/run',
    {
      subtitle,
      action,
      problem_id: options?.problem_id ?? null,
      params: options?.params ?? {},
    },
    1
  );
}

export async function pollWorkspaceActionJob(jobId: string): Promise<{
  success: boolean;
  status?: 'queued' | 'running' | 'cancelling' | 'success' | 'failed' | 'cancelled';
  action?: WebUiActionName;
  action_code?: string | null;
  problem_id?: string | null;
  display_command?: string;
  logs?: string;
  result?: Record<string, unknown> | null;
  error?: string;
}> {
  const res = await fetch(`/api/actions/job/${jobId}`);
  return res.json();
}

export async function cancelWorkspaceActionJob(
  jobId: string
): Promise<{
  success: boolean;
  status?: 'queued' | 'running' | 'cancelling' | 'success' | 'failed' | 'cancelled';
  cancelled?: boolean;
  error?: string;
}> {
  const res = await fetch(`/api/actions/job/${jobId}/cancel`, {
    method: 'POST',
    headers: { 'X-ProbHub-CSRF': getCsrfToken() },
  });
  return res.json();
}
