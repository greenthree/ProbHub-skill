import {
  Archive,
  Check,
  CheckCircle2,
  Copy,
  FileCheck2,
  Lock,
  Play,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { TranscriptViewer, normalizeToTranscriptView } from '../../components/TranscriptViewer';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { HealthRemediation, TranscriptView } from '../../types/probhub';
import { badgeStyleForStatus, copyToClipboard } from '../../utils/format';

function remediationButtonMeta(actionCode: string): { label: string; Icon: typeof Play } {
  switch (actionCode) {
    case 'refresh_calibration_evidence':
      return { label: '一键重跑校准', Icon: Play };
    case 'refresh_sealed_revision':
      return { label: '一键重新封存', Icon: Lock };
    case 'refresh_judge_qa_evidence':
      return { label: '重跑 Judge QA', Icon: CheckCircle2 };
    case 'review_constraint_contract':
    case 'repair_judge_qa_fixtures':
      return { label: '复核后重新 Lint', Icon: FileCheck2 };
    default:
      return { label: '执行修复', Icon: Play };
  }
}

export function ProblemHealthTab() {
  const {
    currentSubtitle,
    problems,
    selectedIdx,
    health,
    healthLoading,
    healthError,
    loadHealth,
    showToast,
    actionTasks,
    runWorkspaceAction,
    cancelWorkspaceAction,
  } = useWorkspaceStore();

  const [sealModalOpen, setSealModalOpen] = useState(false);
  const [sealRounds, setSealRounds] = useState('50');
  const [sealSeed, setSealSeed] = useState('12345');
  const [sealNoCache, setSealNoCache] = useState(true);
  const [selectedQaCaseId, setSelectedQaCaseId] = useState('');

  const activePid = selectedIdx !== null ? problems[selectedIdx]?._id || '' : '';
  useEffect(() => {
    setSealModalOpen(false);
    setSelectedQaCaseId('');
  }, [currentSubtitle, activePid]);

  const qaTranscriptEntries = useMemo(() => {
    if (!activePid) return [] as Array<{ id: string; view: TranscriptView }>;
    const qaTask = actionTasks.find(
      (t) =>
        (t.action === 'judge-qa' ||
          (t.action === 'remediation' && t.actionCode === 'refresh_judge_qa_evidence')) &&
        t.problemId === activePid &&
        t.result &&
        typeof t.result === 'object'
    );
    const rawResult = qaTask?.result as Record<string, unknown> | null | undefined;
    if (!rawResult) return [] as Array<{ id: string; view: TranscriptView }>;
    const problemPayload =
      rawResult.problems && typeof rawResult.problems === 'object'
        ? ((rawResult.problems as Record<string, unknown>)[activePid] as Record<string, unknown> | undefined)
        : rawResult;
    const viewsObj = (problemPayload?.transcript_views ?? rawResult.transcript_views) as
      | Record<string, unknown>
      | undefined;
    if (!viewsObj || typeof viewsObj !== 'object') return [] as Array<{ id: string; view: TranscriptView }>;
    const out: Array<{ id: string; view: TranscriptView }> = [];
    for (const [caseId, rawView] of Object.entries(viewsObj)) {
      const normalized = normalizeToTranscriptView(rawView as TranscriptView);
      if (normalized) out.push({ id: caseId, view: normalized });
    }
    return out;
  }, [actionTasks, activePid]);

  const activeQaTranscript = useMemo(() => {
    if (qaTranscriptEntries.length === 0) return null;
    return (
      qaTranscriptEntries.find((entry) => entry.id === selectedQaCaseId) ||
      qaTranscriptEntries.find((entry) => entry.view.status !== 'AC') ||
      qaTranscriptEntries[0]
    );
  }, [qaTranscriptEntries, selectedQaCaseId]);

  if (selectedIdx === null || !problems[selectedIdx]) return null;
  const prob = problems[selectedIdx];
  const problemId = prob._id || '';
  const item = health?.problems?.find((h) => h.id === problemId);

  const handleCopy = async (cmd: string) => {
    const ok = await copyToClipboard(cmd);
    showToast(ok ? '已复制修复命令' : '复制失败', ok ? 'success' : 'error');
  };

  const findRunningRemediation = (rem: HealthRemediation) =>
    actionTasks.find(
      (t) =>
        t.action === 'remediation' &&
        t.problemId === problemId &&
        t.actionCode === rem.action_code &&
        (t.status === 'queued' || t.status === 'running' || t.status === 'cancelling')
    );

  const triggerRemediation = (rem: HealthRemediation) => {
    if (!problemId) return;
    const meta = remediationButtonMeta(rem.action_code);
    void runWorkspaceAction({
      action: 'remediation',
      label: `${problemId} · ${meta.label}`,
      problemId,
      params: { action_code: rem.action_code },
      saveBeforeRun: true,
    });
  };

  const remediations = item?.remediations || [];

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5 max-w-6xl w-full mx-auto">
      {/* Single-Problem Action Bar */}
      <div className="surface border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[13px] font-semibold">单题校验与封存交付</div>
          <p className="text-[11.5px] text-[var(--text-muted)] mt-0.5">
            受控白名单队列执行，完成后自动同步健康与覆盖状态；本机校准不代表 Linux/DOMjudge 保证。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={healthLoading}
            className="btn-secondary px-2.5 py-1.5 rounded-md text-[12px] flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
            <span>{healthLoading ? '刷新中' : '刷新'}</span>
          </button>
          <button
            type="button"
            disabled={!problemId}
            onClick={() =>
              void runWorkspaceAction({
                action: 'lint',
                label: `${problemId} · Lint 校验`,
                problemId,
                saveBeforeRun: true,
              })
            }
            className="btn-secondary px-3 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5 disabled:opacity-45"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Lint 校验</span>
          </button>
          <button
            type="button"
            disabled={!problemId}
            onClick={() =>
              void runWorkspaceAction({
                action: 'judge-qa',
                label: `${problemId} · Judge QA`,
                problemId,
                params: { no_cache: true },
                saveBeforeRun: true,
              })
            }
            className="btn-secondary px-3 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5 disabled:opacity-45"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Judge QA</span>
          </button>
          <button
            type="button"
            disabled={!problemId}
            onClick={() =>
              void runWorkspaceAction({
                action: 'package',
                label: `${problemId} · 单题打包 ZIP`,
                problemId,
                saveBeforeRun: true,
              })
            }
            className="btn-secondary px-3 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5 disabled:opacity-45"
          >
            <Archive className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>单题打包 ZIP</span>
          </button>
          <button
            type="button"
            disabled={!problemId}
            onClick={() => setSealModalOpen(true)}
            className="btn-primary px-3.5 py-1.5 rounded-md text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-45"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>封存修订 (Seal)</span>
          </button>
        </div>
      </div>

      {healthError && (
        <div
          className="rounded-xl border p-4 text-[13px]"
          style={{
            background: 'var(--danger-soft)',
            borderColor: 'var(--danger)',
            color: 'var(--danger)',
          }}
        >
          {healthError}
        </div>
      )}

      {!healthError && !item && (
        <div className="surface border rounded-xl p-6 text-center text-[13px] text-[var(--text-muted)]">
          {healthLoading ? '正在加载健康状态...' : '未找到该题的健康摘要记录。'}
        </div>
      )}

      {item && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1fr] gap-5 items-start">
          {/* Left: One-Click Remediation Queue */}
          <section className="surface border rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[12.5px] font-semibold">可执行修复建议 (Remediation)</span>
                <span
                  className="font-mono text-[10.5px] px-1.5 py-0.5 rounded tabular-nums"
                  style={badgeStyleForStatus(remediations.length ? 'warning' : 'ok')}
                >
                  {remediations.length} 项
                </span>
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">点击直接执行</span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)]">
              {remediations.length === 0 ? (
                <div className="p-8 text-center space-y-1.5">
                  <div
                    className="w-9 h-9 mx-auto rounded-full flex items-center justify-center"
                    style={{ background: 'var(--success-soft)', color: 'var(--success)' }}
                  >
                    <Check className="w-4 h-4" />
                  </div>
                  <div className="text-[13px] font-semibold">当前题目无待修复项</div>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    证据链、约束对账与封存产物状态一致。
                  </p>
                </div>
              ) : (
                remediations.map((rem, idx) => {
                  const cmd = Array.isArray(rem.command) ? rem.command.join(' ') : '';
                  const meta = remediationButtonMeta(rem.action_code);
                  const runningTask = findRunningRemediation(rem);
                  const targetPath = (rem as HealthRemediation & { target_path?: string })
                    .target_path;

                  return (
                    <div key={`${rem.action_code}-${idx}`} className="p-4 space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                              {rem.action_code}
                            </span>
                            {rem.manual_review_required ? (
                              <span
                                className="text-[10.5px] px-1.5 py-0.5 rounded font-medium"
                                style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
                              >
                                需人工复核
                              </span>
                            ) : (
                              <span
                                className="text-[10.5px] px-1.5 py-0.5 rounded font-medium"
                                style={{
                                  background: 'var(--success-soft)',
                                  color: 'var(--success)',
                                }}
                              >
                                可自动执行
                              </span>
                            )}
                            {targetPath && (
                              <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                                {targetPath}
                              </span>
                            )}
                          </div>
                          <p className="text-[12.5px] text-[var(--text-primary)] leading-relaxed">
                            {rem.description || rem.action_code}
                          </p>
                          {cmd && (
                            <code className="block font-mono text-[11px] text-[var(--text-muted)] break-all">
                              {cmd}
                            </code>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {cmd && (
                            <button
                              type="button"
                              onClick={() => void handleCopy(cmd)}
                              title="复制 CLI 命令"
                              className="btn-secondary p-2 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {runningTask ? (
                            <button
                              type="button"
                              onClick={() => void cancelWorkspaceAction(runningTask.jobId)}
                              className="btn-danger-outline px-3 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5"
                            >
                              <Square className="w-3.5 h-3.5" />
                              <span>取消执行</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => triggerRemediation(rem)}
                              className={`${
                                rem.manual_review_required ? 'btn-secondary' : 'btn-primary'
                              } px-3 py-1.5 rounded-md text-[12px] font-semibold flex items-center gap-1.5`}
                            >
                              <meta.Icon className="w-3.5 h-3.5" />
                              <span>{meta.label}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {runningTask && (
                        <div className="space-y-1 pt-1">
                          <div className="h-1.5 rounded-full shimmer-track">
                            <div className="shimmer-bar" />
                          </div>
                          <div className="font-mono text-[10.5px] text-[var(--text-muted)]">
                            后台执行中 · 可在右侧任务抽屉查看实时日志
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right: 9-Check Matrix & Core Diagnostics */}
          <section className="surface border rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-semibold">9 项核心状态矩阵</span>
              <span
                className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold"
                style={badgeStyleForStatus(item.artifacts?.state)}
              >
                {item.artifacts?.state || 'unknown'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Sample', state: item.checks?.sample?.state },
                { label: 'Judge', state: item.checks?.judge?.state },
                { label: 'Judge QA', state: item.checks?.judge_qa?.state },
                { label: 'Stress', state: item.checks?.stress?.state },
                { label: 'Mutation', state: item.checks?.mutation?.state },
                { label: 'Evidence', state: item.evidence?.calibration?.state },
                { label: 'PDF', state: item.artifacts?.pdf },
                { label: 'ZIP', state: item.artifacts?.zip },
                { label: 'Manifest', state: item.artifacts?.manifest },
              ].map((chk) => (
                <div key={chk.label} className="elevated border rounded-lg px-2.5 py-2 flex flex-col gap-1">
                  <span className="text-[10.5px] text-[var(--text-muted)] font-mono uppercase">
                    {chk.label}
                  </span>
                  <span
                    className="self-start px-1.5 py-0.5 rounded font-mono text-[10.5px] font-medium"
                    style={badgeStyleForStatus(chk.state || 'unknown')}
                  >
                    {chk.state || 'unknown'}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2 text-[12px]">
              <div className="flex justify-between gap-3">
                <span className="text-[var(--text-muted)] shrink-0">Lint</span>
                <span className="font-mono tabular-nums text-right">
                  {item.lint?.errors?.length ?? 0} err / {item.lint?.warnings?.length ?? 0} warn
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--text-muted)] shrink-0">约束对账</span>
                <span className="font-mono text-right">
                  {item.constraints?.state || 'unknown'} / {item.constraints?.aggregate_state || 'unknown'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--text-muted)] shrink-0">Sealed Revision</span>
                <span className="font-mono truncate text-right">
                  {item.checkpoint?.revision_id || 'missing'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--text-muted)] shrink-0">Accepted 余量</span>
                <span className="font-mono text-right">
                  {item.evidence?.calibration?.accepted?.length &&
                  item.evidence.calibration.accepted[0].headroom_factor != null
                    ? `${item.evidence.calibration.accepted[0].program || 'accepted'} · ${Number(
                        item.evidence.calibration.accepted[0].headroom_factor
                      ).toFixed(2)}x TL`
                    : '暂无本机校准余量'}
                </span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[var(--text-muted)] shrink-0">资源击杀</span>
                <span className="font-mono text-right">
                  {item.evidence?.calibration?.resource_kills?.length
                    ? item.evidence.calibration.resource_kills
                        .map((k) => `${k.status || '?'} · ${k.program || '-'}`)
                        .join('；')
                    : '暂无 TLE / MLE / OLE 击杀证据'}
                </span>
              </div>
              {(item.artifacts?.stale_fields?.length || 0) > 0 && (
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--text-muted)] shrink-0">Stale 字段</span>
                  <span className="font-mono text-right" style={{ color: 'var(--warning)' }}>
                    {item.artifacts.stale_fields.join(', ')}
                  </span>
                </div>
              )}
            </div>

            {item.evidence?.calibration?.measurement_note && (
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed pt-1 border-t border-[var(--border-subtle)]">
                {item.evidence.calibration.measurement_note}
              </p>
            )}
          </section>
        </div>
      )}

      {/* Judge QA Interactive Transcript Viewer */}
      {item && activeQaTranscript && (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold">Judge QA 交互 Transcript 排障</span>
            {qaTranscriptEntries.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {qaTranscriptEntries.map((entry) => {
                  const active = entry.id === activeQaTranscript.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedQaCaseId(entry.id)}
                      className="px-2 py-0.5 rounded font-mono text-[11px] border"
                      style={
                        active
                          ? {
                              background: 'var(--accent-soft)',
                              borderColor: 'var(--accent)',
                              color: 'var(--accent)',
                              fontWeight: 600,
                            }
                          : {
                              background: 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-muted)',
                            }
                      }
                    >
                      {entry.id} ({entry.view.status})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <TranscriptViewer
            transcript={activeQaTranscript.view}
            title={`Judge QA · ${activeQaTranscript.id}`}
          />
        </section>
      )}

      {/* Seal Parameter Modal */}
      {sealModalOpen && (
        <div
          onClick={() => setSealModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md surface border border-[var(--border-strong)] rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-[13px] font-semibold">封存单题修订 (probhub seal)</span>
              <button
                type="button"
                onClick={() => setSealModalOpen(false)}
                className="text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-[12px]">
              <p className="text-[var(--text-secondary)]">
                对 <code className="font-mono text-[var(--accent)]">{problemId}</code> 执行全链路检验并写入 Sealed Checkpoint。
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    对拍轮次 (--rounds)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={sealRounds}
                    onChange={(e) => setSealRounds(e.target.value)}
                    className="input-field w-full rounded px-2.5 py-1.5 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    主种子 (--seed)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={sealSeed}
                    onChange={(e) => setSealSeed(e.target.value)}
                    className="input-field w-full rounded px-2.5 py-1.5 font-mono tabular-nums"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sealNoCache}
                  onChange={(e) => setSealNoCache(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>无缓存强制重跑 (--no-cache)</span>
              </label>
            </div>
            <div className="px-4 py-3 border-t border-[var(--border-subtle)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSealModalOpen(false)}
                className="btn-secondary px-3 py-1.5 rounded-md text-[12px]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  setSealModalOpen(false);
                  void runWorkspaceAction({
                    action: 'seal',
                    label: `${problemId} · 封存修订`,
                    problemId,
                    params: {
                      no_cache: sealNoCache,
                      rounds: Number(sealRounds) || undefined,
                      seed: sealSeed.trim() !== '' && Number.isFinite(Number(sealSeed)) ? Number(sealSeed) : 12345,
                    },
                    saveBeforeRun: true,
                  });
                }}
                className="btn-primary px-3.5 py-1.5 rounded-md text-[12px] font-semibold"
              >
                开始封存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
