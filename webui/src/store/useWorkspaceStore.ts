import { create } from 'zustand';
import {
  cancelSandboxJob,
  cancelSubmissionJob,
  cancelWorkspaceActionJob,
  pollWorkspaceActionJob,
  startWorkspaceAction,
  compilePreviewPdf,
  distributeContestPdfs,
  enqueueWriter,
  fetchCoverConfig,
  fetchCoverage,
  fetchHealth,
  fetchPdfPageCount,
  fetchProblems,
  fetchSandboxProblemInfo,
  fetchSubtitles,
  pollSandboxJobStatus,
  pollSubmissionJobStatus,
  saveCoverConfig,
  saveProblems,
  startSandboxJob,
  startSubmissionJob,
} from '../api/client';
import type {
  ActionTaskItem,
  ActiveView,
  CoverConfig,
  CoverageSummary,
  EditorProblem,
  HealthRemediation,
  HealthSummary,
  ProblemTab,
  SandboxProblemInfo,
  SandboxResult,
  SaveStatus,
  ThemeMode,
  WebUiActionName,
} from '../types/probhub';

const DEFAULT_COVER: CoverConfig = {
  title: '',
  subtitle: '',
  author: '',
  date: '',
  logo: 'school-badge.png',
  logo_width: '9cm',
  logo_space_above: '0em',
  logo_space_below: '0em',
};

interface SandboxCacheEntry {
  result: SandboxResult | null;
  logs: string;
  finishedAt: string;
}

interface SubmissionCacheEntry {
  result: SandboxResult | null;
  logs: string;
  verdict: string;
  finishedAt: string;
}

interface ToastState {
  show: boolean;
  msg: string;
  type: 'success' | 'error' | 'warning';
}

interface WorkspaceState {
  theme: ThemeMode;
  sidebarOpen: boolean;
  mobileSidebarOpen: boolean;
  cmdOpen: boolean;

  subtitles: string[];
  currentSubtitle: string;
  initError: string;

  problems: EditorProblem[];
  problemsDirty: boolean;
  selectedIdx: number | null;
  activeView: ActiveView;
  problemTab: ProblemTab;
  filterQuery: string;

  coverConfig: CoverConfig;
  coverDirty: boolean;

  pdfPageCount: number;
  pdfRefresh: number;

  saveStatus: SaveStatus;
  isCompiling: boolean;
  isDistributing: boolean;
  distributeRemediation: HealthRemediation | null;

  health: HealthSummary | null;
  healthLoading: boolean;
  healthError: string;

  coverage: CoverageSummary | null;
  coverageLoading: boolean;
  coverageError: string;

  sandboxInfo: SandboxProblemInfo | null;
  sandboxRunning: boolean;
  sandboxCancelling: boolean;
  sandboxJobId: string | null;
  sandboxJobKey: string;
  sandboxJobProblemId: string | null;
  sandboxCache: Record<string, SandboxCacheEntry>;

  submissionRunning: boolean;
  submissionJobId: string | null;
  submissionJobKey: string;
  submissionJobProblemId: string | null;
  submissionCache: Record<string, SubmissionCacheEntry>;

  taskDrawerOpen: boolean;
  actionTasks: ActionTaskItem[];
  toast: ToastState;

  // Actions
  toggleTheme: () => void;
  setSidebarOpen: (open: boolean) => void;
  setMobileSidebarOpen: (open: boolean) => void;
  setCmdOpen: (open: boolean) => void;
  setActiveView: (view: ActiveView) => void;
  setProblemTab: (tab: ProblemTab) => void;
  setFilterQuery: (q: string) => void;
  clearDistributeRemediation: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'warning', duration?: number) => void;

  initApp: () => Promise<void>;
  switchSubtitle: (subtitle: string) => Promise<void>;
  reloadCurrentSubtitle: () => Promise<void>;
  selectProblem: (index: number, tab?: ProblemTab) => void;
  selectProblemById: (id: string, tab?: ProblemTab) => void;

  updateProblem: (index: number, updater: (p: EditorProblem) => EditorProblem) => void;
  reorderProblems: (oldIndex: number, newIndex: number) => void;
  updateCoverConfig: (patch: Partial<CoverConfig>) => void;
  saveNow: () => Promise<boolean>;

  compilePdf: () => Promise<boolean>;
  distributePdfs: () => Promise<boolean>;

  loadHealth: () => Promise<void>;
  loadCoverage: () => Promise<void>;
  loadPdfPages: () => Promise<void>;
  refreshSandboxInfo: () => Promise<void>;

  runSandbox: () => Promise<void>;
  cancelSandbox: () => Promise<void>;
  runSubmission: (file: File) => Promise<void>;
  cancelSubmission: () => Promise<void>;
  setTaskDrawerOpen: (open: boolean) => void;
  runWorkspaceAction: (options: {
    action: WebUiActionName;
    label: string;
    problemId?: string | null;
    params?: Record<string, unknown>;
    saveBeforeRun?: boolean;
    openDrawer?: boolean;
  }) => Promise<string | null>;
  cancelWorkspaceAction: (jobId: string) => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let coverSaveTimer: ReturnType<typeof setTimeout> | null = null;
let savedResetTimer: ReturnType<typeof setTimeout> | null = null;
let sandboxPollTimer: ReturnType<typeof setTimeout> | null = null;
let submissionPollTimer: ReturnType<typeof setTimeout> | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
const actionPollTimers = new Map<string, ReturnType<typeof setTimeout>>();
let subtitleAbort: AbortController | null = null;

export function problemJobKey(
  subtitle: string,
  prob: EditorProblem | undefined,
  fallbackIdx: number | null
): string {
  if (!subtitle) return '';
  if (prob?._id) return `${subtitle}::${prob._id}`;
  if (fallbackIdx !== null) return `${subtitle}::#${fallbackIdx}`;
  return '';
}

function getInitialTheme(): ThemeMode {
  const attr = document.documentElement.dataset.theme;
  if (attr === 'light' || attr === 'dark') return attr;
  try {
    const saved = localStorage.getItem('probhub-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => {
  function markSavedStatus() {
    if (savedResetTimer) clearTimeout(savedResetTimer);
    set({ saveStatus: 'saved' });
    savedResetTimer = setTimeout(() => {
      if (get().saveStatus === 'saved') {
        set({ saveStatus: '' });
      }
    }, 2500);
  }

  async function performSave(): Promise<boolean> {
    const { currentSubtitle, problems, problemsDirty } = get();
    if (!currentSubtitle) return false;
    if (!problemsDirty) return true;
    set({ saveStatus: 'saving' });
    const payload: EditorProblem[] = JSON.parse(JSON.stringify(problems));

    try {
      const { data } = await saveProblems(currentSubtitle, payload);
      if (data.success) {
        if (get().currentSubtitle !== currentSubtitle) return true;
        if (Array.isArray(data.problems)) {
          const savedById = new Map(data.problems.map((p) => [p._id, p]));
          set((state) => ({
            problemsDirty: false,
            problems: state.problems.map((prob) => {
              const saved = savedById.get(prob._id);
              if (!saved) return prob;
              const liveSamples = prob.problem.samples || [];
              const savedSamples = saved.problem.samples || [];
              return {
                ...prob,
                _revision: saved._revision,
                _workspace_revision: saved._workspace_revision,
                problem: {
                  ...prob.problem,
                  samples: liveSamples.map((s, idx) => ({
                    ...s,
                    _name: savedSamples[idx]?._name ?? s._name,
                  })),
                },
              };
            }),
          }));
        } else {
          set({ problemsDirty: false });
        }
        markSavedStatus();
        return true;
      }

      if (data.code === 'source_conflict') {
        set({ saveStatus: 'conflict' });
        get().showToast('保存冲突：工作区已被其他会话修改，请刷新后重试。', 'error', 7000);
      } else {
        set({ saveStatus: 'error' });
        const msg =
          data.code === 'build_busy'
            ? '其他 ProbHub 写操作仍在进行，请稍后重试。'
            : data.error || '保存失败';
        get().showToast(msg, 'error', 7000);
      }
      return false;
    } catch {
      set({ saveStatus: 'error' });
      get().showToast('保存请求失败，请确认 WebUI 服务仍在运行。', 'error', 6000);
      return false;
    }
  }

  async function performCoverSave(): Promise<boolean> {
    const { currentSubtitle, coverConfig, coverDirty } = get();
    if (!currentSubtitle || !coverDirty) return true;
    try {
      const { data } = await saveCoverConfig(currentSubtitle, coverConfig);
      if (data.success) {
        if (get().currentSubtitle !== currentSubtitle) return true;
        set({
          coverConfig: data.config || coverConfig,
          coverDirty: false,
        });
        markSavedStatus();
        return true;
      }
      const msg =
        data.code === 'source_conflict'
          ? '封面保存冲突：工作区已被其他会话修改，请刷新后重试。'
          : data.code === 'build_busy'
            ? '其他 ProbHub 写操作仍在进行，请稍后重试。'
            : data.error || '封面保存失败';
      set({ saveStatus: data.code === 'source_conflict' ? 'conflict' : 'error' });
      get().showToast(msg, 'error', 7000);
      return false;
    } catch {
      set({ saveStatus: 'error' });
      get().showToast('封面保存请求失败，请确认 WebUI 服务仍在运行。', 'error', 6000);
      return false;
    }
  }

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    if (savedResetTimer) clearTimeout(savedResetTimer);
    set({ problemsDirty: true, saveStatus: 'saving' });
    saveTimer = setTimeout(() => {
      void enqueueWriter(() => performSave());
    }, 800);
  }

  function scheduleCoverSave() {
    if (coverSaveTimer) clearTimeout(coverSaveTimer);
    if (savedResetTimer) clearTimeout(savedResetTimer);
    set({ coverDirty: true, saveStatus: 'saving' });
    coverSaveTimer = setTimeout(() => {
      void enqueueWriter(() => performCoverSave());
    }, 800);
  }

  async function pollSandbox(jobId: string, jobKey: string, subtitle: string) {
    if (get().currentSubtitle !== subtitle || get().sandboxJobId !== jobId) return;
    try {
      const data = await pollSandboxJobStatus(jobId);
      if (get().currentSubtitle !== subtitle || get().sandboxJobId !== jobId) return;
      if (!data.success) throw new Error(data.error || 'job missing');

      const prev = get().sandboxCache[jobKey] || { result: null, logs: '', finishedAt: '' };
      const nextEntry: SandboxCacheEntry = {
        result: data.result ?? prev.result,
        logs: data.logs ?? prev.logs,
        finishedAt: prev.finishedAt,
      };

      const isActive =
        data.status === 'queued' || data.status === 'running' || data.status === 'cancelling';

      if (isActive) {
        set((s) => ({
          sandboxCancelling: data.status === 'cancelling',
          sandboxCache: { ...s.sandboxCache, [jobKey]: nextEntry },
        }));
        sandboxPollTimer = setTimeout(() => void pollSandbox(jobId, jobKey, subtitle), 850);
        return;
      }

      const finishedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      nextEntry.finishedAt = finishedAt;
      set((s) => ({
        sandboxRunning: s.sandboxJobId === jobId ? false : s.sandboxRunning,
        sandboxCancelling: s.sandboxJobId === jobId ? false : s.sandboxCancelling,
        sandboxJobId: s.sandboxJobId === jobId ? null : s.sandboxJobId,
        sandboxCache: { ...s.sandboxCache, [jobKey]: nextEntry },
      }));

      if (data.status === 'success') get().showToast('沙箱评测完成', 'success');
      else if (data.status === 'cancelled') get().showToast('沙箱评测已取消', 'warning');
      else get().showToast('沙箱评测发现异常，请查看详情', 'error');

      void get().refreshSandboxInfo();
      void get().loadHealth();
    } catch {
      if (get().sandboxJobId !== jobId) return;
      set({ sandboxRunning: false, sandboxCancelling: false, sandboxJobId: null });
      get().showToast('沙箱任务连接中断', 'error');
    }
  }

  async function pollSubmission(jobId: string, jobKey: string, subtitle: string) {
    if (get().currentSubtitle !== subtitle || get().submissionJobId !== jobId) return;
    try {
      const data = await pollSubmissionJobStatus(jobId);
      if (get().currentSubtitle !== subtitle || get().submissionJobId !== jobId) return;
      if (!data.success) throw new Error(data.error || 'submission job missing');

      const verdict =
        data.status === 'queued'
          ? 'QUEUED'
          : data.status === 'running'
            ? 'RUNNING'
            : data.status === 'cancelling'
              ? 'CANCELLING'
              : data.verdict || data.result?.submission?.verdict || 'PENDING';

      const prev = get().submissionCache[jobKey];
      const entry: SubmissionCacheEntry = {
        result: data.result ?? null,
        logs: data.logs ?? '',
        verdict,
        finishedAt: prev?.finishedAt || '',
      };

      const isActive =
        data.status === 'queued' || data.status === 'running' || data.status === 'cancelling';
      if (isActive) {
        set((s) => ({
          submissionCache: { ...s.submissionCache, [jobKey]: entry },
        }));
        submissionPollTimer = setTimeout(() => void pollSubmission(jobId, jobKey, subtitle), 700);
        return;
      }

      entry.finishedAt = new Date().toLocaleTimeString('zh-CN', { hour12: false });
      set((s) => ({
        submissionRunning: s.submissionJobId === jobId ? false : s.submissionRunning,
        submissionJobId: s.submissionJobId === jobId ? null : s.submissionJobId,
        submissionCache: { ...s.submissionCache, [jobKey]: entry },
      }));

      if (data.status === 'completed') {
        get().showToast(`临时提交评测完成：${verdict}`, verdict === 'AC' ? 'success' : 'error');
      } else if (data.status === 'cancelled') {
        get().showToast('临时提交评测已取消', 'warning');
      } else {
        get().showToast('临时提交评测基础设施失败', 'error', 6000);
      }
    } catch (err) {
      if (get().submissionJobId !== jobId) return;
      set({ submissionRunning: false, submissionJobId: null });
      get().showToast(err instanceof Error ? err.message : '提交任务丢失', 'error', 6000);
    }
  }

  async function loadSubtitle(subtitle: string): Promise<void> {
    if (saveTimer) clearTimeout(saveTimer);
    if (coverSaveTimer) clearTimeout(coverSaveTimer);
    if (savedResetTimer) clearTimeout(savedResetTimer);
    if (sandboxPollTimer) clearTimeout(sandboxPollTimer);
    if (submissionPollTimer) clearTimeout(submissionPollTimer);
    actionPollTimers.forEach((timer) => clearTimeout(timer));
    actionPollTimers.clear();
    if (subtitleAbort) subtitleAbort.abort();
    subtitleAbort = new AbortController();
    const { signal } = subtitleAbort;

    set({
      currentSubtitle: subtitle,
      selectedIdx: null,
      activeView: 'overview',
      problemsDirty: false,
      pdfPageCount: 0,
      pdfRefresh: Date.now(),
      sandboxInfo: null,
      actionTasks: [],
      sandboxRunning: false,
      sandboxCancelling: false,
      sandboxJobId: null,
      sandboxJobKey: '',
      sandboxJobProblemId: null,
      submissionRunning: false,
      submissionJobId: null,
      submissionJobKey: '',
      submissionJobProblemId: null,
      distributeRemediation: null,
      coverDirty: false,
      saveStatus: '',
    });

    const [probsRes, cfgRes] = await Promise.allSettled([
      fetchProblems(subtitle, signal),
      fetchCoverConfig(subtitle, signal),
    ]);

    if (signal.aborted || get().currentSubtitle !== subtitle) return;

    if (probsRes.status === 'fulfilled') {
      set({ problems: probsRes.value, problemsDirty: false });
    } else {
      get().showToast(probsRes.reason?.message || '题目加载失败', 'error', 6000);
    }

    if (cfgRes.status === 'fulfilled' && cfgRes.value.success && cfgRes.value.config) {
      set({ coverConfig: cfgRes.value.config, coverDirty: false });
    }

    void get().loadPdfPages();
    void get().loadHealth();
    void get().loadCoverage();
  }

  async function pollAction(jobId: string, subtitle: string) {
    try {
      const data = await pollWorkspaceActionJob(jobId);
      if (get().currentSubtitle !== subtitle) {
        actionPollTimers.delete(jobId);
        return;
      }
      if (!data.success) throw new Error(data.error || 'action job missing');
      const status = data.status || 'running';
      const isActive = status === 'queued' || status === 'running' || status === 'cancelling';

      set((st) => ({
        actionTasks: st.actionTasks.map((t) =>
          t.jobId === jobId
            ? {
                ...t,
                status,
                logs: data.logs ?? t.logs,
                result: data.result ?? t.result,
                displayCommand: data.display_command ?? t.displayCommand,
              }
            : t
        ),
      }));

      if (isActive) {
        const timer = setTimeout(() => void pollAction(jobId, subtitle), 800);
        actionPollTimers.set(jobId, timer);
        return;
      }

      actionPollTimers.delete(jobId);
      const finished = get().actionTasks.find((t) => t.jobId === jobId);
      const label = finished?.label || data.action || '任务';
      if (status === 'success') {
        get().showToast(`${label} 执行完成`, 'success');
        if (finished && (finished.action === 'seal' || finished.action === 'remediation' || finished.action === 'assemble')) {
          set({ distributeRemediation: null });
        }
      } else if (status === 'cancelled') {
        get().showToast(`${label} 已取消`, 'warning');
      } else {
        get().showToast(`${label} 执行失败，请在任务中心查看日志`, 'error', 6000);
      }

      if (get().currentSubtitle === subtitle) {
        void get().loadHealth();
        void get().loadCoverage();
        void get().refreshSandboxInfo();
        void get().loadPdfPages();
      }
    } catch {
      actionPollTimers.delete(jobId);
      set((st) => ({
        actionTasks: st.actionTasks.map((t) =>
          t.jobId === jobId ? { ...t, status: 'failed' } : t
        ),
      }));
    }
  }

  return {
    theme: getInitialTheme(),
    sidebarOpen: true,
    mobileSidebarOpen: false,
    cmdOpen: false,

    subtitles: [],
    currentSubtitle: '',
    initError: '',

    problems: [],
    problemsDirty: false,
    selectedIdx: null,
    activeView: 'overview',
    problemTab: 'statement',
    filterQuery: '',

    coverConfig: { ...DEFAULT_COVER },
    coverDirty: false,

    pdfPageCount: 0,
    pdfRefresh: Date.now(),

    saveStatus: '',
    isCompiling: false,
    isDistributing: false,
    distributeRemediation: null,

    health: null,
    healthLoading: false,
    healthError: '',

    coverage: null,
    coverageLoading: false,
    coverageError: '',

    sandboxInfo: null,
    sandboxRunning: false,
    sandboxCancelling: false,
    sandboxJobId: null,
    sandboxJobKey: '',
    sandboxJobProblemId: null,
    sandboxCache: {},

    submissionRunning: false,
    submissionJobId: null,
    submissionJobKey: '',
    submissionJobProblemId: null,
    submissionCache: {},

    taskDrawerOpen: false,
    actionTasks: [],
    toast: { show: false, msg: '', type: 'success' },

    toggleTheme: () => {
      const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('probhub-theme', next);
      } catch {
        // ignore
      }
      set({ theme: next });
    },

    setSidebarOpen: (open) => set({ sidebarOpen: open }),
    setMobileSidebarOpen: (open) => set({ mobileSidebarOpen: open }),
    setCmdOpen: (open) => set({ cmdOpen: open }),
    setActiveView: (view) => {
      set({ activeView: view, mobileSidebarOpen: false });
      if (view === 'contest-health') void get().loadHealth();
    },
    setProblemTab: (tab) => {
      set({ problemTab: tab });
      if (tab === 'sandbox') void get().refreshSandboxInfo();
      if (tab === 'health') void get().loadHealth();
      if (tab === 'coverage') void get().loadCoverage();
    },
    setFilterQuery: (q) => set({ filterQuery: q }),
    clearDistributeRemediation: () => set({ distributeRemediation: null }),

    showToast: (msg, type = 'success', duration = 3200) => {
      if (toastTimer) clearTimeout(toastTimer);
      set({ toast: { show: true, msg, type } });
      toastTimer = setTimeout(() => {
        set((s) => ({ toast: { ...s.toast, show: false } }));
      }, duration);
    },

    initApp: async () => {
      document.documentElement.dataset.theme = get().theme;
      try {
        const subs = await fetchSubtitles();
        set({ subtitles: subs, initError: '' });
        if (subs.length > 0) {
          await loadSubtitle(subs[0]);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '无法加载排版集';
        set({ initError: msg });
        get().showToast(msg, 'error', 8000);
      }
    },

    switchSubtitle: async (subtitle) => {
      const { currentSubtitle, problemsDirty, coverDirty } = get();
      if (currentSubtitle && currentSubtitle !== subtitle && (problemsDirty || coverDirty)) {
        const ok = await get().saveNow();
        if (!ok) return;
      }
      await loadSubtitle(subtitle);
    },

    reloadCurrentSubtitle: async () => {
      const sub = get().currentSubtitle;
      if (!sub) return;
      await loadSubtitle(sub);
      get().showToast('已从磁盘重新加载最新工作区数据', 'success');
    },

    selectProblem: (index, tab) => {
      const nextTab = tab ?? get().problemTab;
      set({
        selectedIdx: index,
        activeView: 'problem',
        problemTab: nextTab,
        mobileSidebarOpen: false,
      });
      if (nextTab === 'sandbox') void get().refreshSandboxInfo();
      if (nextTab === 'health' && !get().health) void get().loadHealth();
      if (nextTab === 'coverage' && !get().coverage) void get().loadCoverage();
    },

    selectProblemById: (id, tab) => {
      const idx = get().problems.findIndex((p) => p._id === id);
      if (idx >= 0) {
        get().selectProblem(idx, tab);
      }
    },

    updateProblem: (index, updater) => {
      set((state) => {
        if (!state.problems[index]) return state;
        const next = [...state.problems];
        next[index] = updater(next[index]);
        return { problems: next, problemsDirty: true };
      });
      scheduleSave();
    },

    reorderProblems: (oldIndex, newIndex) => {
      if (oldIndex === newIndex) return;
      set((state) => {
        const next = [...state.problems];
        const [moved] = next.splice(oldIndex, 1);
        if (!moved) return state;
        next.splice(newIndex, 0, moved);
        let nextSelected = state.selectedIdx;
        if (nextSelected === oldIndex) {
          nextSelected = newIndex;
        } else if (nextSelected !== null) {
          if (oldIndex < nextSelected && newIndex >= nextSelected) nextSelected -= 1;
          else if (oldIndex > nextSelected && newIndex <= nextSelected) nextSelected += 1;
        }
        return { problems: next, selectedIdx: nextSelected, problemsDirty: true };
      });
      scheduleSave();
    },

    updateCoverConfig: (patch) => {
      set((state) => ({
        coverConfig: { ...state.coverConfig, ...patch },
        coverDirty: true,
      }));
      scheduleCoverSave();
    },

    saveNow: async () => {
      if (saveTimer) clearTimeout(saveTimer);
      if (coverSaveTimer) clearTimeout(coverSaveTimer);
      return enqueueWriter(async () => {
        const ok1 = await performSave();
        const ok2 = await performCoverSave();
        return ok1 && ok2;
      });
    },

    compilePdf: async () => {
      const sub = get().currentSubtitle;
      if (!sub) return false;
      if (saveTimer) clearTimeout(saveTimer);
      if (coverSaveTimer) clearTimeout(coverSaveTimer);
      set({ isCompiling: true });

      return enqueueWriter(async () => {
        const savedOk = (await performSave()) && (await performCoverSave());
        if (!savedOk) {
          set({ isCompiling: false });
          return false;
        }
        try {
          const { data } = await compilePreviewPdf(sub);
          set({ isCompiling: false });
          if (data.success) {
            set({ pdfRefresh: Date.now() });
            void get().loadPdfPages();
            get().showToast(`[${sub}] Typst 预览编译成功`, 'success');
            return true;
          }
          const msg = data.message || data.error || 'Typst 编译失败';
          const sug = data.suggestion ? `建议：${data.suggestion}` : '建议：查看终端报错信息。';
          get().showToast(`${msg}。${sug}`, 'error', 8000);
          return false;
        } catch {
          set({ isCompiling: false });
          get().showToast('编译请求失败，请确认 WebUI 服务仍在运行。', 'error', 7000);
          return false;
        }
      });
    },

    distributePdfs: async () => {
      const sub = get().currentSubtitle;
      if (!sub) return false;
      if (saveTimer) clearTimeout(saveTimer);
      if (coverSaveTimer) clearTimeout(coverSaveTimer);
      set({ isDistributing: true, distributeRemediation: null });

      return enqueueWriter(async () => {
        const savedOk = (await performSave()) && (await performCoverSave());
        if (!savedOk) {
          set({ isDistributing: false });
          return false;
        }
        try {
          const { data } = await distributeContestPdfs(sub);
          set({ isDistributing: false });
          if (data.success) {
            let msg = `[${sub}] 正式分发完成`;
            if (Array.isArray(data.distributed) && data.distributed.length > 0) {
              const okCount = data.distributed.filter((d) => d.status === 'ok').length;
              msg += ` — 已生成 ${okCount}/${data.distributed.length} 份单题 PDF`;
            }
            get().showToast(msg, 'success', 4500);
            void get().loadHealth();
            void get().loadCoverage();
            return true;
          }
          if (data.remediation) {
            set({ distributeRemediation: data.remediation });
          }
          get().showToast(data.error || '正式分发失败', 'error', 7000);
          return false;
        } catch {
          set({ isDistributing: false });
          get().showToast('正式分发请求失败', 'error', 6000);
          return false;
        }
      });
    },

    loadPdfPages: async () => {
      const sub = get().currentSubtitle;
      if (!sub) {
        set({ pdfPageCount: 0 });
        return;
      }
      try {
        const pages = await fetchPdfPageCount(sub);
        if (get().currentSubtitle === sub) {
          set({ pdfPageCount: pages });
        }
      } catch {
        // keep 0
      }
    },

    loadHealth: async () => {
      const sub = get().currentSubtitle;
      if (!sub) return;
      set({ healthLoading: true, healthError: '' });
      try {
        const data = await fetchHealth(sub);
        if (get().currentSubtitle === sub) {
          set({ health: data, healthLoading: false });
        }
      } catch (err) {
        if (get().currentSubtitle === sub) {
          set({
            health: null,
            healthLoading: false,
            healthError: err instanceof Error ? err.message : '健康状态请求失败',
          });
        }
      }
    },

    loadCoverage: async () => {
      const sub = get().currentSubtitle;
      if (!sub) return;
      set({ coverageLoading: true, coverageError: '' });
      try {
        const data = await fetchCoverage(sub);
        if (get().currentSubtitle === sub) {
          set({ coverage: data, coverageLoading: false });
        }
      } catch (err) {
        if (get().currentSubtitle === sub) {
          set({
            coverage: null,
            coverageLoading: false,
            coverageError: err instanceof Error ? err.message : '覆盖摘要请求失败',
          });
        }
      }
    },

    refreshSandboxInfo: async () => {
      const { currentSubtitle, selectedIdx } = get();
      if (!currentSubtitle || selectedIdx === null) {
        set({ sandboxInfo: null });
        return;
      }
      try {
        const info = await fetchSandboxProblemInfo(currentSubtitle, selectedIdx);
        if (get().currentSubtitle === currentSubtitle && get().selectedIdx === selectedIdx) {
          set({ sandboxInfo: info });
        }
      } catch {
        set({ sandboxInfo: { matched: false, reason: '网络异常' } });
      }
    },

    runSandbox: async () => {
      const { currentSubtitle, selectedIdx, problems } = get();
      if (!currentSubtitle || selectedIdx === null) return;
      const saved = await get().saveNow();
      if (!saved) return;

      const latestProblems = get().problems;
      const prob = latestProblems[selectedIdx] ?? problems[selectedIdx];
      const problemId = prob?._id ?? null;
      const jobKey = problemJobKey(currentSubtitle, prob, selectedIdx);
      if (sandboxPollTimer) clearTimeout(sandboxPollTimer);

      set({
        sandboxRunning: true,
        sandboxCancelling: false,
        sandboxJobId: null,
        sandboxJobKey: jobKey,
        sandboxJobProblemId: problemId,
      });

      try {
        const { data } = await startSandboxJob(currentSubtitle, selectedIdx);
        if (!data.success || !data.job_id) {
          set({ sandboxRunning: false, sandboxJobId: null, sandboxJobProblemId: null });
          const msg =
            data.code === 'queue_full'
              ? '评测队列已满，请稍后重试。'
              : data.error || '沙箱启动失败';
          get().showToast(msg, 'error', 6000);
          return;
        }
        set({ sandboxJobId: data.job_id, sandboxJobKey: jobKey, sandboxJobProblemId: problemId });
        void pollSandbox(data.job_id, jobKey, currentSubtitle);
      } catch {
        set({ sandboxRunning: false, sandboxJobId: null, sandboxJobProblemId: null });
        get().showToast('沙箱启动请求失败', 'error', 6000);
      }
    },

    cancelSandbox: async () => {
      const { sandboxJobId, sandboxRunning, sandboxCancelling } = get();
      if (!sandboxJobId || !sandboxRunning || sandboxCancelling) return;
      set({ sandboxCancelling: true });
      try {
        const data = await cancelSandboxJob(sandboxJobId);
        if (!data.success) throw new Error(data.error || '取消失败');
      } catch (err) {
        set({ sandboxCancelling: false });
        get().showToast(err instanceof Error ? err.message : '取消失败', 'error');
      }
    },

    runSubmission: async (file) => {
      const { currentSubtitle, selectedIdx } = get();
      if (!currentSubtitle || selectedIdx === null) return;
      const saved = await get().saveNow();
      if (!saved) return;
      const { currentSubtitle: latestSubtitle, selectedIdx: latestIdx, problems } = get();
      if (!latestSubtitle || latestSubtitle !== currentSubtitle || latestIdx === null) return;

      const prob = problems[latestIdx];
      const problemId = prob?._id ?? null;
      const jobKey = problemJobKey(latestSubtitle, prob, latestIdx);
      if (submissionPollTimer) clearTimeout(submissionPollTimer);

      set((s) => ({
        submissionRunning: true,
        submissionJobId: null,
        submissionJobKey: jobKey,
        submissionJobProblemId: problemId,
        submissionCache: {
          ...s.submissionCache,
          [jobKey]: { result: null, logs: '', verdict: 'PENDING', finishedAt: '' },
        },
      }));

      try {
        const { ok, data } = await startSubmissionJob(latestSubtitle, latestIdx, file);
        if (!ok || !data.success || !data.job_id) {
          const msg =
            data.code === 'queue_full'
              ? '评测队列已满，请稍后重试。'
              : data.error || '临时提交启动失败';
          throw new Error(msg);
        }
        set({ submissionJobId: data.job_id, submissionJobKey: jobKey, submissionJobProblemId: problemId });
        void pollSubmission(data.job_id, jobKey, latestSubtitle);
      } catch (err) {
        set((s) => ({
          submissionRunning: false,
          submissionJobId: null,
          submissionJobProblemId: null,
          submissionCache: {
            ...s.submissionCache,
            [jobKey]: {
              result: null,
              logs: '',
              verdict: 'FAIL',
              finishedAt: '',
            },
          },
        }));
        get().showToast(err instanceof Error ? err.message : '提交失败', 'error', 6000);
      }
    },

    cancelSubmission: async () => {
      const { submissionJobId, submissionRunning } = get();
      if (!submissionJobId || !submissionRunning) return;
      try {
        const data = await cancelSubmissionJob(submissionJobId);
        if (!data.success) throw new Error(data.error || '取消失败');
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '取消失败', 'error');
      }
    },

    setTaskDrawerOpen: (open) => set({ taskDrawerOpen: open }),

    runWorkspaceAction: async ({
      action,
      label,
      problemId = null,
      params = {},
      saveBeforeRun = false,
      openDrawer = true,
    }) => {
      const subtitle = get().currentSubtitle;
      if (!subtitle) return null;
      if (saveBeforeRun) {
        const ok = await get().saveNow();
        if (!ok || get().currentSubtitle !== subtitle) return null;
      }

      try {
        const { ok, data } = await startWorkspaceAction(subtitle, action, {
          problem_id: problemId,
          params,
        });
        if (!ok || !data.success || !data.job_id) {
          const msg =
            data.code === 'queue_full'
              ? '后台任务队列已满，请稍后重试。'
              : data.error || `${label} 启动失败`;
          get().showToast(msg, 'error', 6000);
          return null;
        }
        if (get().currentSubtitle !== subtitle) {
          return null;
        }
        const jobId = data.job_id;
        const item: ActionTaskItem = {
          jobId,
          action,
          actionCode: data.action_code ?? null,
          problemId: data.problem_id ?? problemId,
          label,
          displayCommand: data.display_command || '',
          status: 'queued',
          startedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
          logs: '',
          result: null,
        };
        set((st) => ({
          taskDrawerOpen: openDrawer ? true : st.taskDrawerOpen,
          actionTasks: [item, ...st.actionTasks].slice(0, 32),
        }));
        void pollAction(jobId, subtitle);
        return jobId;
      } catch {
        get().showToast(`${label} 请求失败`, 'error', 6000);
        return null;
      }
    },

    cancelWorkspaceAction: async (jobId) => {
      try {
        const data = await cancelWorkspaceActionJob(jobId);
        if (!data.success) throw new Error(data.error || '取消失败');
        const nextStatus = data.status || 'cancelling';
        set((st) => ({
          actionTasks: st.actionTasks.map((t) =>
            t.jobId === jobId ? { ...t, status: nextStatus } : t
          ),
        }));
      } catch (err) {
        get().showToast(err instanceof Error ? err.message : '取消失败', 'error');
      }
    },
  };
});
