import { Copy, RefreshCw } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { badgeStyleForStatus, copyToClipboard, statusLabel } from '../../utils/format';

export function ContestHealthView() {
  const { health, healthLoading, healthError, loadHealth, selectProblemById, showToast } =
    useWorkspaceStore();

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

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5 max-w-6xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[16px] font-semibold">全卷交付与健康总览</h1>
          <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
            只读摘要由 ProbHub Core 提供；本机校准不代表 Linux/DOMjudge 保证。点击任意行可跳转至单题诊断。
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHealth()}
          disabled={healthLoading}
          className="btn-secondary px-3 py-1.5 rounded-md text-[12px] flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
          <span>{healthLoading ? '刷新中...' : '刷新状态'}</span>
        </button>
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
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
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

          {/* Aggregated Remediations */}
          {allRemediations.length > 0 && (
            <div className="surface border rounded-xl p-4 space-y-3">
              <div className="text-[12px] font-semibold">全卷待修复命令 (一键复制)</div>
              <div className="space-y-2">
                {allRemediations.map((rem, idx) => {
                  const cmd = Array.isArray(rem.command) ? rem.command.join(' ') : '';
                  return (
                    <div
                      key={`${rem.problemId}-${rem.action_code}-${idx}`}
                      className="elevated border rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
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
                          <code className="block font-mono text-[11.5px] text-[var(--text-secondary)] mt-1 break-all">
                            {cmd}
                          </code>
                        )}
                      </div>
                      {cmd && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(cmd)}
                          className="btn-secondary px-2.5 py-1 rounded text-[11px] flex items-center gap-1 shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          <span>复制命令</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
