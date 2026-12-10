import { Database, FlaskConical, GitBranch, Play, RefreshCw, RotateCcw, Save, Square, X, Zap } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchStressArtifactDetail, fetchStressArtifacts } from '../../api/client';
import { TranscriptViewer } from '../../components/TranscriptViewer';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type {
  CoverageRecipe,
  StressCounterexampleDetail,
  StressCounterexampleSummary,
} from '../../types/probhub';
import { badgeStyleForStatus, formatBytes, formatRatio, statusLabel } from '../../utils/format';

const MUTATION_OPERATOR_LIST: Array<{ id: string; label: string }> = [
  { id: 'comparison-boundary', label: '比较边界 (comparison-boundary)' },
  { id: 'boolean-negation', label: '布尔取反 (boolean-negation)' },
  { id: 'integer-boundary', label: '整数边界 (integer-boundary)' },
];

function recipeLabel(recipe: CoverageRecipe): string {
  const parts = [recipe.recipe_hash ? `recipe ${recipe.recipe_hash}` : 'recipe'];
  if (recipe.generator) parts.push(`generator: ${recipe.generator}`);
  if (recipe.manual) parts.push('manual');
  if (Array.isArray(recipe.groups) && recipe.groups.length) {
    parts.push(`groups: ${recipe.groups.join(', ')}`);
  }
  return parts.join(' · ');
}

function asList(value: string[] | string | undefined): string[] {
  if (Array.isArray(value)) return value;
  return value ? [String(value)] : [];
}

export function CoverageTab() {
  const {
    currentSubtitle,
    problems,
    selectedIdx,
    coverage,
    coverageLoading,
    coverageError,
    loadCoverage,
    sandboxInfo,
    refreshSandboxInfo,
    actionTasks,
    runWorkspaceAction,
    cancelWorkspaceAction,
    showToast,
  } = useWorkspaceStore();

  // Engineering control state
  const [genCaseFilter, setGenCaseFilter] = useState('');
  const [genConfirmOpen, setGenConfirmOpen] = useState(false);

  const [stressMode, setStressMode] = useState<'brute' | 'against'>('brute');
  const [stressAgainst, setStressAgainst] = useState('');
  const [stressRounds, setStressRounds] = useState('100');
  const [stressSeed, setStressSeed] = useState('12345');
  const [fixateCase, setFixateCase] = useState('secret_hack_01');
  const [fixateGroup, setFixateGroup] = useState('hack');

  const [mutMaxMutants, setMutMaxMutants] = useState('64');
  const [mutJobs, setMutJobs] = useState('1');
  const [mutTimeout, setMutTimeout] = useState('120');
  const [mutNoCache, setMutNoCache] = useState(false);
  const [mutOperators, setMutOperators] = useState<string[]>([]);

  const [stressArtifacts, setStressArtifacts] = useState<StressCounterexampleSummary[]>([]);
  const [activeArtifactDetail, setActiveArtifactDetail] = useState<StressCounterexampleDetail | null>(null);
  const [artifactLoading, setArtifactLoading] = useState(false);
  const [transcriptRole, setTranscriptRole] = useState<'accepted' | 'brute'>('accepted');

  const activeProblemId = selectedIdx !== null ? problems[selectedIdx]?._id || '' : '';

  const loadStressArtifactsList = useCallback(async () => {
    if (!currentSubtitle || !activeProblemId) {
      setStressArtifacts([]);
      setActiveArtifactDetail(null);
      return;
    }
    const subAtCall = currentSubtitle;
    const pidAtCall = activeProblemId;
    setArtifactLoading(true);
    try {
      const { artifacts, latest } = await fetchStressArtifacts(subAtCall, pidAtCall);
      const st = useWorkspaceStore.getState();
      const latestPid = st.selectedIdx !== null ? st.problems[st.selectedIdx]?._id || '' : '';
      if (st.currentSubtitle !== subAtCall || latestPid !== pidAtCall) return;
      setStressArtifacts(artifacts);
      setActiveArtifactDetail(latest);
      if (latest?.brute_transcript && latest.brute_transcript.status !== 'AC') {
        setTranscriptRole('brute');
      } else {
        setTranscriptRole('accepted');
      }
    } finally {
      setArtifactLoading(false);
    }
  }, [currentSubtitle, activeProblemId]);

  const handleSelectArtifact = async (artifactName: string) => {
    if (!currentSubtitle || !activeProblemId) return;
    const subAtCall = currentSubtitle;
    const pidAtCall = activeProblemId;
    setArtifactLoading(true);
    try {
      const detail = await fetchStressArtifactDetail(subAtCall, pidAtCall, artifactName);
      const st = useWorkspaceStore.getState();
      const latestPid = st.selectedIdx !== null ? st.problems[st.selectedIdx]?._id || '' : '';
      if (st.currentSubtitle !== subAtCall || latestPid !== pidAtCall) return;
      setActiveArtifactDetail(detail);
      if (detail?.brute_transcript && detail.brute_transcript.status !== 'AC') {
        setTranscriptRole('brute');
      } else {
        setTranscriptRole('accepted');
      }
    } finally {
      setArtifactLoading(false);
    }
  };

  useEffect(() => {
    setGenCaseFilter('');
    setGenConfirmOpen(false);
    setStressAgainst('');
    setFixateCase('secret_hack_01');
    setFixateGroup('hack');
    setMutOperators([]);
    setStressArtifacts([]);
    setActiveArtifactDetail(null);
    setTranscriptRole('accepted');
    if (selectedIdx !== null) {
      void refreshSandboxInfo();
    }
    void loadStressArtifactsList();
  }, [currentSubtitle, activeProblemId, selectedIdx, refreshSandboxInfo, loadStressArtifactsList]);

  const prob = selectedIdx !== null ? problems[selectedIdx] : undefined;
  const problemId = prob?._id || '';
  const item = (coverage?.problems || []).find((c) => c.id === problemId);

  const groups = item?.coverage?.groups || [];
  const recipes = item?.coverage?.recipes || [];
  const wrongRows = item?.wrong || item?.coverage?.wrong || [];
  const qa = item?.judge_qa || item?.coverage?.judge_qa || {};
  const impact = item?.impact || item?.coverage?.impact || {};
  const secretSummary = item?.coverage?.secret_summary;
  const secretCases =
    secretSummary?.cases ?? groups.reduce((acc, g) => acc + (Number(g.secret_cases) || 0), 0);
  const ungroupedSecret = Number(item?.coverage?.ungrouped_secret_cases) || 0;
  const manualReviewCount = Array.isArray(qa.manual_review_probes)
    ? qa.manual_review_probes.length
    : Array.isArray(qa.probes)
      ? qa.probes.filter((p) => p?.manual_review_required).length
      : qa.manual_review_required
        ? 1
        : 0;

  const wrongCandidates = useMemo(() => {
    const fromSandbox = sandboxInfo?.files?.wrong || [];
    const fromCoverage = (item?.wrong || item?.coverage?.wrong || [])
      .map((w) => w.program)
      .filter((v): v is string => Boolean(v));
    return [...new Set([...fromSandbox, ...fromCoverage])];
  }, [sandboxInfo, item]);

  const latestStressTask = useMemo(
    () =>
      actionTasks.find(
        (t) =>
          t.action === 'stress' &&
          t.problemId === problemId &&
          (t.status === 'success' || t.status === 'failed')
      ),
    [actionTasks, problemId]
  );

  const runningStressTask = useMemo(
    () =>
      actionTasks.find(
        (t) =>
          t.action === 'stress' &&
          t.problemId === problemId &&
          (t.status === 'queued' || t.status === 'running' || t.status === 'cancelling')
      ),
    [actionTasks, problemId]
  );

  useEffect(() => {
    if (latestStressTask?.jobId) {
      void loadStressArtifactsList();
    }
  }, [latestStressTask?.jobId, latestStressTask?.status, loadStressArtifactsList]);

  const latestMutTask = useMemo(
    () =>
      actionTasks.find(
        (t) =>
          t.action === 'mutation' &&
          t.problemId === problemId &&
          (t.status === 'success' || t.status === 'failed')
      ),
    [actionTasks, problemId]
  );

  if (!prob) return null;

  const toggleOperator = (op: string) => {
    setMutOperators((prev) =>
      prev.includes(op) ? prev.filter((x) => x !== op) : [...prev, op]
    );
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5 max-w-6xl w-full mx-auto">
      {/* Asymmetric Data & Test Engineering Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-5 items-start">
        <div className="space-y-4">
          {/* 1. Data Generation (gen) */}
          <section className="surface border rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[var(--accent)]" />
                <span className="text-[13px] font-semibold">数据生成 (CYaRon · gen)</span>
              </div>
              <span className="font-mono text-[10.5px] text-[var(--text-muted)]">先预览再写盘</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2 items-end">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  指定用例过滤 (--case，逗号分隔，留空全量)
                </label>
                <input
                  type="text"
                  value={genCaseFilter}
                  onChange={(e) => setGenCaseFilter(e.target.value)}
                  placeholder="例如 secret_01, secret_02"
                  className="input-field w-full rounded-md px-2.5 py-1.5 font-mono text-[12px]"
                />
              </div>
              <button
                type="button"
                disabled={!problemId}
                onClick={() =>
                  void runWorkspaceAction({
                    action: 'gen',
                    label: `${problemId} · 数据生成演练`,
                    problemId,
                    params: { apply: false, cases: genCaseFilter },
                  })
                }
                className="btn-secondary px-3 py-1.5 rounded-md text-[12px] font-medium disabled:opacity-45"
              >
                演练预览
              </button>
              <button
                type="button"
                disabled={!problemId}
                onClick={() => setGenConfirmOpen(true)}
                className="btn-primary px-3 py-1.5 rounded-md text-[12px] font-semibold disabled:opacity-45"
              >
                生成并写入
              </button>
            </div>
          </section>

          {/* 2. Stress Testing & Hack Fixation */}
          <section className="surface border rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-[var(--accent)]" />
                <span className="text-[13px] font-semibold">对拍与 Hack 猎杀 (stress)</span>
              </div>
              <div className="inline-flex rounded-md p-0.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px]">
                <button
                  type="button"
                  onClick={() => setStressMode('brute')}
                  className="px-2 py-0.5 rounded"
                  style={
                    stressMode === 'brute'
                      ? { background: 'var(--bg-surface)', color: 'var(--accent)', fontWeight: 600 }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  对比暴力
                </button>
                <button
                  type="button"
                  onClick={() => setStressMode('against')}
                  className="px-2 py-0.5 rounded"
                  style={
                    stressMode === 'against'
                      ? { background: 'var(--bg-surface)', color: 'var(--accent)', fontWeight: 600 }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  猎杀错解
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  轮次 (--rounds)
                </label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={stressRounds}
                  onChange={(e) => setStressRounds(e.target.value)}
                  className="input-field w-full rounded-md px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  主种子 (--seed)
                </label>
                <input
                  type="number"
                  min={0}
                  value={stressSeed}
                  onChange={(e) => setStressSeed(e.target.value)}
                  className="input-field w-full rounded-md px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
                />
              </div>
              {stressMode === 'against' ? (
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    目标错解 (--against)
                  </label>
                  {wrongCandidates.length > 0 ? (
                    <select
                      value={stressAgainst || wrongCandidates[0]}
                      onChange={(e) => setStressAgainst(e.target.value)}
                      className="input-field w-full rounded-md px-2 py-1.5 font-mono text-[11.5px]"
                    >
                      {wrongCandidates.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={stressAgainst}
                      onChange={(e) => setStressAgainst(e.target.value)}
                      placeholder="wa.cpp"
                      className="input-field w-full rounded-md px-2 py-1.5 font-mono text-[11.5px]"
                    />
                  )}
                </div>
              ) : (
                <div className="hidden sm:block" />
              )}
              <button
                type="button"
                disabled={!problemId}
                onClick={() => {
                  const target =
                    stressMode === 'against'
                      ? (stressAgainst || wrongCandidates[0] || '').trim()
                      : '';
                  if (stressMode === 'against' && !target) {
                    showToast('请先选择或输入目标错解路径（如 code/wa.cpp）', 'warning');
                    return;
                  }
                  void runWorkspaceAction({
                    action: 'stress',
                    label: `${problemId} · 对拍 (${stressRounds} 轮)`,
                    problemId,
                    params: {
                      rounds: Number(stressRounds) || 100,
                      seed: stressSeed.trim() !== '' && Number.isFinite(Number(stressSeed)) ? Number(stressSeed) : 12345,
                      against: target || undefined,
                    },
                    saveBeforeRun: true,
                  });
                }}
                className="btn-primary px-3 py-1.5 rounded-md text-[12px] font-semibold flex items-center justify-center gap-1.5 col-span-2 sm:col-span-1 disabled:opacity-45"
              >
                <Play className="w-3.5 h-3.5" />
                <span>启动对拍</span>
              </button>
            </div>

            {/* One-Click Hunt & Fixate (--against + --fixate) */}
            <div className="pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
              <div>
                <label className="block text-[10.5px] text-[var(--text-muted)] mb-1">
                  命中即固化用例名 (--against + --fixate)
                </label>
                <input
                  type="text"
                  value={fixateCase}
                  onChange={(e) => setFixateCase(e.target.value)}
                  className="input-field w-full rounded px-2 py-1 font-mono text-[11.5px]"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-[var(--text-muted)] mb-1">
                  数据组 (--group)
                </label>
                <input
                  type="text"
                  value={fixateGroup}
                  onChange={(e) => setFixateGroup(e.target.value)}
                  className="input-field w-full rounded px-2 py-1 font-mono text-[11.5px]"
                />
              </div>
              <button
                type="button"
                disabled={!problemId || !fixateCase.trim()}
                onClick={() => {
                  const target = (stressAgainst || wrongCandidates[0] || '').trim();
                  if (!target) {
                    showToast('固化反例需指定目标错解 (--against)，请先切至「猎杀错解」并选择错解', 'warning');
                    return;
                  }
                  void runWorkspaceAction({
                    action: 'stress',
                    label: `${problemId} · 猎杀并固化 ${fixateCase.trim()}`,
                    problemId,
                    params: {
                      rounds: Number(stressRounds) || 100,
                      seed: stressSeed.trim() !== '' && Number.isFinite(Number(stressSeed)) ? Number(stressSeed) : 12345,
                      against: target,
                      fixate: fixateCase.trim(),
                      group: fixateGroup.trim() || undefined,
                    },
                    saveBeforeRun: true,
                  });
                }}
                className="btn-secondary px-3 py-1.5 rounded text-[11.5px] font-medium disabled:opacity-45"
              >
                猎杀并固化
              </button>
            </div>

            {latestStressTask && (
              <div className="text-[11px] font-mono text-[var(--text-muted)] flex items-center justify-between">
                <span>最近对拍：{latestStressTask.startedAt}</span>
                <span
                  className="px-1.5 py-0.5 rounded"
                  style={badgeStyleForStatus(latestStressTask.status)}
                >
                  {latestStressTask.status}
                </span>
              </div>
            )}
          </section>
        </div>

        {/* 3. Mutation Testing */}
        <section className="surface border rounded-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-[var(--accent)]" />
              <span className="text-[13px] font-semibold">变异测试 (Mutation Testing)</span>
            </div>
            <span className="font-mono text-[10.5px] text-[var(--text-muted)]">评估数据强度</span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                最大变异数
              </label>
              <input
                type="number"
                min={1}
                max={256}
                value={mutMaxMutants}
                onChange={(e) => setMutMaxMutants(e.target.value)}
                className="input-field w-full rounded-md px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                并发 (--jobs)
              </label>
              <select
                value={mutJobs}
                onChange={(e) => setMutJobs(e.target.value)}
                className="input-field w-full rounded-md px-2.5 py-1.5 font-mono text-[12px]"
              >
                <option value="1">1 worker</option>
                <option value="2">2 workers</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">超时 (s)</label>
              <input
                type="number"
                min={10}
                max={1800}
                value={mutTimeout}
                onChange={(e) => setMutTimeout(e.target.value)}
                className="input-field w-full rounded-md px-2.5 py-1.5 font-mono text-[12px] tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] text-[var(--text-muted)]">
              变异算子 (--operator，不选表示全部算子)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MUTATION_OPERATOR_LIST.map((op) => {
                const active = mutOperators.includes(op.id);
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => toggleOperator(op.id)}
                    className="px-2.5 py-1 rounded-md font-mono text-[11px] border transition-colors"
                    style={
                      active
                        ? {
                            background: 'var(--accent-soft)',
                            borderColor: 'var(--accent)',
                            color: 'var(--accent)',
                            fontWeight: 600,
                          }
                        : {
                            background: 'var(--bg-input)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-muted)',
                          }
                    }
                  >
                    {op.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <label className="inline-flex items-center gap-2 text-[11.5px] text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={mutNoCache}
                onChange={(e) => setMutNoCache(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>忽略缓存 (--no-cache)</span>
            </label>
            <button
              type="button"
              disabled={!problemId}
              onClick={() =>
                void runWorkspaceAction({
                  action: 'mutation',
                  label: `${problemId} · 变异测试`,
                  problemId,
                  params: {
                    max_mutants: Number(mutMaxMutants) || 64,
                    jobs: Number(mutJobs) || 1,
                    timeout: Number(mutTimeout) || 120,
                    no_cache: mutNoCache,
                    operators: mutOperators.length > 0 ? mutOperators : undefined,
                  },
                  saveBeforeRun: true,
                })
              }
              className="btn-primary px-3.5 py-1.5 rounded-md text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-45"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>运行变异测试</span>
            </button>
          </div>

          {latestMutTask ? (
            <div className="pt-3 border-t border-[var(--border-subtle)] text-[11.5px] font-mono flex items-center justify-between">
              <span className="text-[var(--text-secondary)]">
                最近变异测试 ({latestMutTask.startedAt})
              </span>
              <span
                className="px-2 py-0.5 rounded"
                style={badgeStyleForStatus(latestMutTask.status)}
              >
                {latestMutTask.status}
              </span>
            </div>
          ) : (
            <div className="pt-3 border-t border-[var(--border-subtle)] text-[11.5px] text-[var(--text-muted)]">
              在隔离副本中对标程注入微小变异，定位未被当前数据集击杀的薄弱边界；完整报告显示于任务抽屉。
            </div>
          )}
        </section>
      </div>

      {/* Stress Counterexamples & Unified Transcript Viewer */}
      {stressArtifacts.length > 0 && (
        <section className="surface border rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-semibold">Stress 反例与 Transcript 排障</span>
              <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] tabular-nums">
                {stressArtifacts.length} 条记录
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeArtifactDetail?.artifact || stressArtifacts[0]?.artifact || ''}
                onChange={(e) => void handleSelectArtifact(e.target.value)}
                className="input-field rounded px-2 py-1 font-mono text-[11px]"
              >
                {stressArtifacts.map((art) => (
                  <option key={art.artifact} value={art.artifact}>
                    {art.artifact} · {art.reason || art.kind}
                    {art.seed != null ? ` (seed=${art.seed})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void loadStressArtifactsList()}
                disabled={artifactLoading}
                className="btn-secondary px-2 py-1 rounded text-[11px] flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${artifactLoading ? 'animate-spin' : ''}`} />
                <span>刷新反例</span>
              </button>
            </div>
          </div>

          {activeArtifactDetail && (() => {
            const meta = activeArtifactDetail.metadata || {};
            const metaBrute = typeof meta.brute === 'string' ? meta.brute : '';
            const metaReason = typeof meta.reason === 'string' ? meta.reason : '';
            const metaMessage = typeof meta.message === 'string' ? meta.message : '';
            const replayable = meta.replayable !== false;
            const acceptedTx = activeArtifactDetail.accepted_transcript;
            const bruteTx = activeArtifactDetail.brute_transcript;
            const activeTx =
              transcriptRole === 'brute' && bruteTx
                ? bruteTx
                : acceptedTx || bruteTx || null;
            const fixateTarget = (metaBrute || stressAgainst || wrongCandidates[0] || '').trim();
            const activeSeed =
              typeof meta.seed === 'number'
                ? meta.seed
                : stressSeed.trim() !== '' && Number.isFinite(Number(stressSeed))
                  ? Number(stressSeed)
                  : 12345;

            const actionControls = (
              <div className="flex flex-wrap items-center gap-1.5">
                {runningStressTask ? (
                  <button
                    type="button"
                    disabled={runningStressTask.status === 'cancelling'}
                    onClick={() => void cancelWorkspaceAction(runningStressTask.jobId)}
                    className="btn-danger-outline px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1 disabled:opacity-50"
                  >
                    <Square className="w-3 h-3" />
                    <span>{runningStressTask.status === 'cancelling' ? '取消中...' : '取消任务'}</span>
                  </button>
                ) : (
                  <>
                    {replayable && (
                      <button
                        type="button"
                        onClick={() =>
                          void runWorkspaceAction({
                            action: 'stress',
                            label: `${problemId} · 重放反例`,
                            problemId,
                            params: {
                              replay: activeArtifactDetail.path,
                              against: metaBrute || undefined,
                            },
                            saveBeforeRun: true,
                          })
                        }
                        className="btn-secondary px-2.5 py-1 rounded text-[11px] font-medium flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3 text-[var(--accent)]" />
                        <span>Replay 重放</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!fixateCase.trim()}
                      onClick={() => {
                        if (!fixateTarget) {
                          showToast('固化为 secret 数据需先指定目标错解 (--against)', 'warning');
                          return;
                        }
                        void runWorkspaceAction({
                          action: 'stress',
                          label: `${problemId} · 固化反例 ${fixateCase.trim()}`,
                          problemId,
                          params: {
                            rounds: 1,
                            seed: activeSeed,
                            against: fixateTarget,
                            fixate: fixateCase.trim(),
                            group: fixateGroup.trim() || undefined,
                          },
                          saveBeforeRun: true,
                        });
                      }}
                      className="btn-primary px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 disabled:opacity-45"
                    >
                      <Save className="w-3 h-3" />
                      <span>Fixate 固化为 secret 数据</span>
                    </button>
                  </>
                )}
              </div>
            );

            return (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    {metaReason && (
                      <span
                        className="px-2 py-0.5 rounded font-semibold"
                        style={badgeStyleForStatus(meta.kind === 'infrastructure' ? 'FAIL' : 'WA')}
                      >
                        {metaReason}
                      </span>
                    )}
                    <span className="text-[var(--text-muted)]">{activeArtifactDetail.path}</span>
                    {metaMessage && (
                      <span className="text-[var(--text-secondary)] truncate max-w-md">
                        · {metaMessage}
                      </span>
                    )}
                  </div>
                  {!activeTx && actionControls}
                </div>

                {(acceptedTx || bruteTx) && (
                  <div className="space-y-2">
                    {acceptedTx && bruteTx && (
                      <div className="inline-flex rounded-md p-0.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] font-mono">
                        <button
                          type="button"
                          onClick={() => setTranscriptRole('accepted')}
                          className="px-2.5 py-0.5 rounded"
                          style={
                            transcriptRole === 'accepted'
                              ? { background: 'var(--bg-surface)', color: 'var(--accent)', fontWeight: 600 }
                              : { color: 'var(--text-muted)' }
                          }
                        >
                          Accepted ({acceptedTx.status})
                        </button>
                        <button
                          type="button"
                          onClick={() => setTranscriptRole('brute')}
                          className="px-2.5 py-0.5 rounded"
                          style={
                            transcriptRole === 'brute'
                              ? { background: 'var(--bg-surface)', color: 'var(--accent)', fontWeight: 600 }
                              : { color: 'var(--text-muted)' }
                          }
                        >
                          Brute / Against ({bruteTx.status})
                        </button>
                      </div>
                    )}
                    {activeTx && (
                      <TranscriptViewer
                        transcript={activeTx}
                        title={`${activeArtifactDetail.artifact} · ${
                          transcriptRole === 'brute' && bruteTx ? 'Brute / Target' : 'Accepted'
                        }`}
                        headerActions={actionControls}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </section>
      )}

      {/* Existing Read-Only Coverage Section */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <p className="text-[12px] text-[var(--text-muted)]">
          只读元数据摘要：展示数据组、recipe、错解覆盖、Judge QA probe 与保存影响预览（不展开 secret 内容）。
        </p>
        <button
          type="button"
          onClick={() => void loadCoverage()}
          disabled={coverageLoading}
          className="btn-secondary px-3 py-1.5 rounded-md text-[12px] flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${coverageLoading ? 'animate-spin' : ''}`} />
          <span>{coverageLoading ? '刷新中...' : '刷新摘要'}</span>
        </button>
      </div>

      {coverageError && (
        <div
          className="rounded-xl border p-4 text-[13px]"
          style={{
            background: 'var(--danger-soft)',
            borderColor: 'var(--danger)',
            color: 'var(--danger)',
          }}
        >
          {coverageError}
        </div>
      )}

      {!coverageError && !item && (
        <div className="surface border rounded-xl p-6 text-center text-[13px] text-[var(--text-muted)]">
          {coverageLoading ? '正在加载数据覆盖摘要...' : '当前题目暂无数据覆盖摘要。'}
        </div>
      )}

      {item && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="surface border rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">数据组</div>
              <div className="font-mono text-[15px] font-semibold mt-1 tabular-nums">
                {groups.length}
              </div>
            </div>
            <div className="surface border rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">
                Secret 用例 (未归组 {ungroupedSecret})
              </div>
              <div className="font-mono text-[15px] font-semibold mt-1 tabular-nums">
                {secretCases}
              </div>
            </div>
            <div className="surface border rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Secret 体积 (In / Ans)</div>
              <div className="font-mono text-[12.5px] font-semibold mt-1 tabular-nums">
                {formatBytes(secretSummary?.input_bytes)} / {formatBytes(secretSummary?.answer_bytes)}
              </div>
            </div>
            <div className="surface border rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Judge QA</div>
              <div className="mt-1 flex items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold"
                  style={badgeStyleForStatus(qa.state || 'unknown')}
                >
                  {qa.state || 'unknown'}
                </span>
                <span className="font-mono text-[11.5px] tabular-nums">
                  {qa.matched_case_count ?? '—'}/{qa.declared_cases ?? '—'}
                </span>
              </div>
            </div>
          </div>

          {groups.length > 0 && (
            <div className="surface border rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] text-[12px] font-semibold">
                数据组覆盖（仅元数据）
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="elevated border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-2">组名</th>
                      <th className="px-3 py-2">角色</th>
                      <th className="px-3 py-2">模式 / 目标</th>
                      <th className="px-3 py-2">Sample</th>
                      <th className="px-3 py-2">Secret</th>
                      <th className="px-4 py-2 w-44">Secret 占比</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {groups.map((g, gi) => {
                      const pctText = formatRatio(g.secret_ratio);
                      const pctNum = parseInt(pctText, 10) || 0;
                      return (
                        <tr key={g.name || gi}>
                          <td className="px-4 py-2 font-mono font-medium">{g.name || '—'}</td>
                          <td className="px-3 py-2 text-[var(--text-secondary)]">
                            {g.role || '—'}
                          </td>
                          <td className="px-3 py-2 text-[var(--text-muted)]">
                            {(g.patterns || []).join(', ') || '—'} ·{' '}
                            {(g.targets || []).join(', ') || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums">
                            {Number(g.sample_cases) || 0}
                          </td>
                          <td className="px-3 py-2 font-mono tabular-nums">
                            {Number(g.secret_cases) || 0}
                          </td>
                          <td className="px-4 py-2">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${pctNum}%`, background: 'var(--accent)' }}
                                />
                              </div>
                              <span className="font-mono text-[11px] tabular-nums w-9 text-right">
                                {pctText}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="surface border rounded-xl p-4 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                Recipe 对账
              </div>
              {recipes.length === 0 ? (
                <div className="text-[12px] text-[var(--text-muted)]">暂无 recipe 记录</div>
              ) : (
                recipes.map((r, ri) => (
                  <div
                    key={ri}
                    className="elevated border rounded-md px-3 py-2 flex items-center justify-between gap-2 font-mono text-[11.5px]"
                  >
                    <span className="truncate">{recipeLabel(r)}</span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] shrink-0"
                      style={badgeStyleForStatus(r.present === false ? 'missing' : 'ok')}
                    >
                      {r.present === false ? 'missing' : 'present'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="surface border rounded-xl p-4 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                错解覆盖
              </div>
              {wrongRows.length === 0 ? (
                <div className="text-[12px] text-[var(--text-muted)]">暂无错解覆盖数据</div>
              ) : (
                wrongRows.map((w, wi) => (
                  <div
                    key={w.program || wi}
                    className="elevated border rounded-md px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-medium truncate">{w.program || '—'}</div>
                      <div className="text-[10.5px] text-[var(--text-muted)]">
                        {w.matched_case_count ?? '—'} matched · groups{' '}
                        {(w.expected_groups || []).join(', ') || '—'}
                      </div>
                    </div>
                    <span
                      className="px-2 py-0.5 rounded font-mono text-[10.5px] shrink-0"
                      style={badgeStyleForStatus(w.state || 'unknown')}
                    >
                      {w.state || 'unknown'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="surface border rounded-xl p-4 space-y-1.5 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  Judge QA 详情
                </span>
                <span
                  className="px-2 py-0.5 rounded font-mono text-[10.5px]"
                  style={badgeStyleForStatus(qa.state || 'unknown')}
                >
                  {qa.state || 'unknown'}
                </span>
              </div>
              {qa.configured != null && (
                <div className="text-[var(--text-secondary)]">
                  configured: <span className="font-mono">{statusLabel(qa.configured)}</span>
                </div>
              )}
              {manualReviewCount > 0 && (
                <div style={{ color: 'var(--warning)' }}>
                  {manualReviewCount} 个 probe 需要人工复核
                </div>
              )}
            </div>

            <div className="surface border rounded-xl p-4 space-y-1.5 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                  保存影响预览
                </span>
                <span
                  className="px-2 py-0.5 rounded font-mono text-[10.5px]"
                  style={badgeStyleForStatus(
                    asList(impact.stale_fields).length > 0 ? 'stale' : 'current'
                  )}
                >
                  {asList(impact.stale_fields).length > 0 ? '需复核' : '无明显影响'}
                </span>
              </div>
              {impact.source_revision && (
                <div className="text-[var(--text-muted)] font-mono text-[11px]">
                  source revision: {impact.source_revision}
                </div>
              )}
              {asList(impact.stale_fields).length > 0 && (
                <div className="font-mono text-[11px]" style={{ color: 'var(--warning)' }}>
                  stale: {asList(impact.stale_fields).join(', ')}
                </div>
              )}
              {asList(impact.requires).length > 0 && (
                <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                  requires: {asList(impact.requires).join(', ')}
                </div>
              )}
              {impact.source_changed && (
                <div className="text-[11px]" style={{ color: 'var(--warning)' }}>
                  source changed — refresh required
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Gen --apply Confirmation Modal */}
      {genConfirmOpen && (
        <div
          onClick={() => setGenConfirmOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md surface border border-[var(--border-strong)] rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-[13px] font-semibold">确认生成并写入数据 (gen --apply)</span>
              <button
                type="button"
                onClick={() => setGenConfirmOpen(false)}
                className="text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-[12.5px] text-[var(--text-secondary)] leading-relaxed">
              此操作将调用 <code className="font-mono text-[var(--accent)]">{problemId}</code> 的生成器并将产出写入{' '}
              <code className="font-mono">data/secret/</code>，可能使既有封存快照变为 stale。确认继续？
            </div>
            <div className="px-4 py-3 border-t border-[var(--border-subtle)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGenConfirmOpen(false)}
                className="btn-secondary px-3 py-1.5 rounded-md text-[12px]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  setGenConfirmOpen(false);
                  void runWorkspaceAction({
                    action: 'gen',
                    label: `${problemId} · 生成并写入数据`,
                    problemId,
                    params: { apply: true, cases: genCaseFilter },
                    saveBeforeRun: true,
                  });
                }}
                className="btn-primary px-3.5 py-1.5 rounded-md text-[12px] font-semibold"
              >
                确认生成并写入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
