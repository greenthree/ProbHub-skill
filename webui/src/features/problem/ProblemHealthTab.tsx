import { Copy, RefreshCw } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { badgeStyleForStatus, copyToClipboard } from '../../utils/format';

export function ProblemHealthTab() {
  const { problems, selectedIdx, health, healthLoading, healthError, loadHealth, showToast } =
    useWorkspaceStore();

  if (selectedIdx === null || !problems[selectedIdx]) return null;
  const prob = problems[selectedIdx];
  const item = health?.problems?.find((h) => h.id === prob._id);

  const handleCopy = async (cmd: string) => {
    const ok = await copyToClipboard(cmd);
    showToast(ok ? '已复制修复命令' : '复制失败', ok ? 'success' : 'error');
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5 max-w-5xl w-full mx-auto">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-[var(--text-muted)]">
          只读诊断摘要由 ProbHub Core 提供；本机校准不代表 Linux/DOMjudge 保证。
        </p>
        <button
          type="button"
          onClick={() => void loadHealth()}
          disabled={healthLoading}
          className="btn-secondary px-3 py-1.5 rounded-md text-[12px] flex items-center gap-1.5"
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

      {!healthError && !item && (
        <div className="surface border rounded-xl p-6 text-center text-[13px] text-[var(--text-muted)]">
          {healthLoading ? '正在加载健康状态...' : '未找到该题的健康摘要记录。'}
        </div>
      )}

      {item && (
        <>
          {/* 9-Check Status Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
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
              <div key={chk.label} className="surface border rounded-lg p-2.5 text-center">
                <div className="text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">{chk.label}</div>
                <div className="mt-1">
                  <span
                    className="inline-block whitespace-nowrap px-1.5 py-0.5 rounded font-mono text-[10.5px] font-medium"
                    style={badgeStyleForStatus(chk.state || 'unknown')}
                  >
                    {chk.state || 'unknown'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Core Metrics */}
          <div className="surface border rounded-xl p-4 space-y-3 text-[12.5px]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                核心校验与校准指标
              </span>
              <span
                className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold"
                style={badgeStyleForStatus(item.artifacts?.state)}
              >
                {item.artifacts?.state || 'unknown'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="elevated border rounded-lg p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Lint 检查</div>
                <div className="font-mono mt-1 tabular-nums">
                  {item.lint?.errors?.length ?? 0} errors / {item.lint?.warnings?.length ?? 0} warnings
                </div>
              </div>
              <div className="elevated border rounded-lg p-3">
                <div className="text-[11px] text-[var(--text-muted)]">约束对账</div>
                <div className="font-mono mt-1">
                  {item.constraints?.state || 'unknown'} / aggregate{' '}
                  {item.constraints?.aggregate_state || 'unknown'}
                </div>
              </div>
              <div className="elevated border rounded-lg p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Sealed Revision</div>
                <div className="font-mono mt-1 truncate">
                  {item.checkpoint?.revision_id || 'missing'}
                </div>
              </div>
              <div className="elevated border rounded-lg p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Accepted 余量</div>
                <div className="font-mono mt-1">
                  {item.evidence?.calibration?.accepted?.length &&
                  item.evidence.calibration.accepted[0].headroom_factor != null
                    ? `${item.evidence.calibration.accepted[0].program || 'accepted'} · ${Number(
                        item.evidence.calibration.accepted[0].headroom_factor
                      ).toFixed(2)}x TL`
                    : '暂无本机校准余量'}
                </div>
              </div>
            </div>

            <div className="text-[12px] text-[var(--text-secondary)]">
              资源击杀：
              <span className="font-mono ml-1">
                {item.evidence?.calibration?.resource_kills?.length
                  ? item.evidence.calibration.resource_kills
                      .map((k) => `${k.status || '?'} · ${k.program || '-'}`)
                      .join('；')
                  : '暂无 TLE / MLE / OLE 击杀证据'}
              </span>
            </div>

            {(item.artifacts?.stale_fields?.length || 0) > 0 && (
              <div className="text-[12px]">
                Stale 字段：
                <span className="font-mono ml-1" style={{ color: 'var(--warning)' }}>
                  {item.artifacts.stale_fields.join(', ')}
                </span>
              </div>
            )}

            {item.evidence?.calibration?.measurement_note && (
              <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                {item.evidence.calibration.measurement_note}
              </p>
            )}
          </div>

          {/* Remediations */}
          <div className="surface border rounded-xl p-4 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              修复建议 (Remediation)
            </div>
            {(item.remediations || []).length === 0 ? (
              <div className="text-[12.5px] py-2" style={{ color: 'var(--success)' }}>
                ✓ 当前题目无待修复项。
              </div>
            ) : (
              <div className="space-y-2">
                {(item.remediations || []).map((rem, idx) => {
                  const cmd = Array.isArray(rem.command) ? rem.command.join(' ') : '';
                  return (
                    <div
                      key={`${rem.action_code}-${idx}`}
                      className="elevated border rounded-lg p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium">
                          {rem.description || rem.action_code}
                          {rem.manual_review_required && (
                            <span
                              className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded"
                              style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
                            >
                              需要人工复核
                            </span>
                          )}
                        </div>
                        {cmd && (
                          <code className="block font-mono text-[11.5px] text-[var(--accent)] mt-1 break-all">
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
                          <span>复制</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
