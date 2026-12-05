import { Archive, Copy, FileSearch, Layers, Play, RefreshCw, Square, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchWorkspacePackages } from '../../api/client';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { WorkspacePackageItem } from '../../types/probhub';
import { badgeStyleForStatus, copyToClipboard, formatBytes, statusLabel } from '../../utils/format';

export function ContestHealthView() {
  const {
    currentSubtitle,
    health,
    healthLoading,
    healthError,
    loadHealth,
    selectProblemById,
    showToast,
    actionTasks,
    runWorkspaceAction,
    cancelWorkspaceAction,
  } = useWorkspaceStore();

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [packages, setPackages] = useState<WorkspacePackageItem[]>([]);
  const [packagesLoading, setPackagesLoading] = useState(false);
  const [selectedZip, setSelectedZip] = useState('');
  const [requirePdf, setRequirePdf] = useState(true);
  const [verifyProblemId, setVerifyProblemId] = useState('');

  useEffect(() => {
    setVerifyOpen(false);
    setPackages([]);
    setSelectedZip('');
    setVerifyProblemId('');
    setPackagesLoading(false);
  }, [currentSubtitle]);

  const deliveryItems = health?.delivery?.items || [];
  const problems = health?.problems || [];
  const allRemediations = problems
    .flatMap((p) =>
      (p.remediations || []).slice(0, 3).map((r) => ({
        problemId: p.id,
        problemName: p.name,
        ...r,
      }))
    )
    .slice(0, 20);

  const handleCopy = async (cmd: string) => {
    const ok = await copyToClipboard(cmd);
    showToast(ok ? '已复制修复命令' : '复制失败，请手动复制', ok ? 'success' : 'error');
  };

  const openVerifyModal = async () => {
    setVerifyOpen(true);
    const subtitleAtOpen = currentSubtitle;
    if (!subtitleAtOpen) return;
    setPackagesLoading(true);
    const list = await fetchWorkspacePackages(subtitleAtOpen);
    if (useWorkspaceStore.getState().currentSubtitle !== subtitleAtOpen) return;
    setPackages(list);
    setSelectedZip(list[0]?.path || '');
    setPackagesLoading(false);
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5 max-w-6xl w-full mx-auto">
      {/* Contest Delivery Action Header */}
      <div className="surface border rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[16px] font-semibold">全卷交付与健康总览</h1>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
            支持一键执行修复建议，以及全卷总装、批量打包与 DOMjudge ZIP 校验。点击题目行可进入单题诊断。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={healthLoading}
            className="btn-secondary px-2.5 py-1.5 rounded-md text-[12px] flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
            <span>{healthLoading ? '刷新中' : '刷新'}</span>
          </button>
          <button
            type="button"
            disabled={!currentSubtitle}
            onClick={() => void openVerifyModal()}
            className="btn-secondary px-3 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5 disabled:opacity-45"
          >
            <FileSearch className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>校验 ZIP</span>
          </button>
          <button
            type="button"
            disabled={!currentSubtitle}
            onClick={() =>
              void runWorkspaceAction({
                action: 'package',
                label: '全卷批量打包 (package)',
                saveBeforeRun: true,
              })
            }
            className="btn-secondary px-3 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5 disabled:opacity-45"
          >
            <Archive className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>批量打包</span>
          </button>
          <button
            type="button"
            disabled={!currentSubtitle}
            onClick={() =>
              void runWorkspaceAction({
                action: 'assemble',
                label: '全卷总装 (assemble)',
                saveBeforeRun: true,
              })
            }
            className="btn-primary px-3.5 py-1.5 rounded-md text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-45"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>全卷总装 (Assemble)</span>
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

      {health && !healthError && (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="surface border rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">Generation 状态</div>
              <div className="font-mono text-[14px] font-semibold mt-1">
                {health.generation?.state || 'none'}
              </div>
            </div>
            <div className="surface border rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">完整度 (Complete)</div>
              <div
                className="font-mono text-[14px] font-semibold mt-1"
                style={{
                  color: health.generation?.complete ? 'var(--success)' : 'var(--warning)',
                }}
              >
                {health.generation?.complete ? 'yes' : 'no'}
              </div>
            </div>
            <div className="surface border rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">全部 Sealed</div>
              <div
                className="font-mono text-[14px] font-semibold mt-1"
                style={{
                  color: health.generation?.all_sealed ? 'var(--success)' : 'var(--warning)',
                }}
              >
                {health.generation?.all_sealed ? 'yes' : 'no'}
              </div>
            </div>
            <div className="surface border rounded-xl p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">交付总状态</div>
              <div className="mt-1">
                <span
                  className="px-2 py-0.5 rounded font-mono text-[12px] font-semibold"
                  style={badgeStyleForStatus(health.delivery?.state || 'unknown')}
                >
                  {health.delivery?.state || 'unknown'}
                </span>
              </div>
            </div>
          </div>

          {/* Delivery Matrix */}
          {deliveryItems.length > 0 && (
            <div className="surface border rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
                <span className="text-[12px] font-semibold">正式交付清单 (Delivery Matrix)</span>
                <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                  {deliveryItems.length} 题
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12px]">
                  <thead className="elevated border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-4 py-2.5">题目</th>
                      <th className="px-3 py-2.5">Sealed</th>
                      <th className="px-3 py-2.5">QA</th>
                      <th className="px-3 py-2.5">Evidence</th>
                      <th className="px-3 py-2.5">PDF</th>
                      <th className="px-3 py-2.5">ZIP</th>
                      <th className="px-3 py-2.5">Manifest</th>
                      <th className="px-3 py-2.5">Requires</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {deliveryItems.map((item, idx) => {
                      const reqText = Array.isArray(item.requires)
                        ? item.requires.join(', ')
                        : item.requires || '—';
                      return (
                        <tr
                          key={item.id || idx}
                          onClick={() => item.id && selectProblemById(item.id, 'health')}
                          className="hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-2.5 font-mono font-medium">
                            {item.id || '—'}
                          </td>
                          {(['sealed', 'qa', 'evidence', 'pdf', 'zip', 'manifest'] as const).map(
                            (field) => (
                              <td key={field} className="px-3 py-2.5">
                                <span
                                  className="px-2 py-0.5 rounded font-mono text-[11px]"
                                  style={badgeStyleForStatus(item[field])}
                                >
                                  {statusLabel(item[field])}
                                </span>
                              </td>
                            )
                          )}
                          <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--accent)]">
                            {reqText}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Global One-Click Remediations */}
          {allRemediations.length > 0 && (
            <div className="surface border rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
                <span className="text-[12px] font-semibold">
                  全卷待执行修复建议 ({allRemediations.length})
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">点一下直接执行</span>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {allRemediations.map((rem, idx) => {
                  const cmd = Array.isArray(rem.command) ? rem.command.join(' ') : '';
                  const running = actionTasks.find(
                    (t) =>
                      t.action === 'remediation' &&
                      t.problemId === rem.problemId &&
                      t.actionCode === rem.action_code &&
                      (t.status === 'queued' || t.status === 'running' || t.status === 'cancelling')
                  );
                  return (
                    <div
                      key={`${rem.problemId}-${rem.action_code}-${idx}`}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[12px] font-medium">
                          <span className="font-mono text-[var(--accent)] mr-1.5">
                            {rem.problemId}
                          </span>
                          {rem.description || rem.action_code}
                          {rem.manual_review_required && (
                            <span
                              className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded"
                              style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
                            >
                              需人工复核
                            </span>
                          )}
                        </div>
                        {cmd && (
                          <code className="block font-mono text-[11px] text-[var(--text-muted)] mt-1 break-all">
                            {cmd}
                          </code>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {cmd && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(cmd)}
                            title="复制命令"
                            className="btn-secondary p-1.5 rounded text-[var(--text-muted)]"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {running ? (
                          <button
                            type="button"
                            onClick={() => void cancelWorkspaceAction(running.jobId)}
                            className="btn-danger-outline px-2.5 py-1 rounded text-[11px] flex items-center gap-1"
                          >
                            <Square className="w-3 h-3" />
                            <span>取消</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void runWorkspaceAction({
                                action: 'remediation',
                                label: `${rem.problemId} · ${rem.action_code}`,
                                problemId: rem.problemId,
                                params: { action_code: rem.action_code },
                                saveBeforeRun: true,
                              })
                            }
                            className={`${
                              rem.manual_review_required ? 'btn-secondary' : 'btn-primary'
                            } px-3 py-1 rounded text-[11.5px] font-semibold flex items-center gap-1`}
                          >
                            <Play className="w-3 h-3" />
                            <span>{rem.manual_review_required ? '复核后重跑' : '一键执行'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* Verify Package Modal */}
      {verifyOpen && (
        <div
          onClick={() => setVerifyOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md surface border border-[var(--border-strong)] rounded-xl overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-[13px] font-semibold">校验 DOMjudge ZIP (verify-package)</span>
              <button
                type="button"
                onClick={() => setVerifyOpen(false)}
                className="text-[var(--text-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-[12px]">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  工作区已有 ZIP 压缩包
                </label>
                {packagesLoading ? (
                  <div className="text-[11.5px] text-[var(--text-muted)] py-2">正在扫描工作区 ZIP...</div>
                ) : packages.length === 0 ? (
                  <div className="text-[11.5px] text-[var(--text-muted)] py-2">
                    未在工作区发现 `.zip` 文件，请先执行「批量打包」或「单题打包」。
                  </div>
                ) : (
                  <select
                    value={selectedZip}
                    onChange={(e) => setSelectedZip(e.target.value)}
                    className="input-field w-full rounded px-2.5 py-1.5 font-mono text-[11.5px]"
                  >
                    {packages.map((pkg) => (
                      <option key={pkg.path} value={pkg.path}>
                        {pkg.path} ({formatBytes(pkg.size_bytes)})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  关联题目深度校验 Validator (--problem，可选)
                </label>
                <select
                  value={verifyProblemId}
                  onChange={(e) => setVerifyProblemId(e.target.value)}
                  className="input-field w-full rounded px-2.5 py-1.5 font-mono text-[11.5px]"
                >
                  <option value="">不关联（仅校验压缩包结构）</option>
                  {problems.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.id} · {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requirePdf}
                  onChange={(e) => setRequirePdf(e.target.checked)}
                  className="accent-[var(--accent)]"
                />
                <span>强制要求包含题面 PDF (--require-pdf)</span>
              </label>
            </div>
            <div className="px-4 py-3 border-t border-[var(--border-subtle)] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVerifyOpen(false)}
                className="btn-secondary px-3 py-1.5 rounded-md text-[12px]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={!selectedZip}
                onClick={() => {
                  setVerifyOpen(false);
                  void runWorkspaceAction({
                    action: 'verify-package',
                    label: `校验 ${selectedZip}`,
                    problemId: verifyProblemId || null,
                    params: {
                      zip_path: selectedZip,
                      require_pdf: requirePdf,
                    },
                  });
                }}
                className="btn-primary px-3.5 py-1.5 rounded-md text-[12px] font-semibold disabled:opacity-45"
              >
                开始校验
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
