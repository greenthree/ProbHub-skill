import { RefreshCw } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { CoverageRecipe } from '../../types/probhub';
import { badgeStyleForStatus, formatBytes, formatRatio, statusLabel } from '../../utils/format';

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
  const { problems, selectedIdx, coverage, coverageLoading, coverageError, loadCoverage } =
    useWorkspaceStore();

  if (selectedIdx === null || !problems[selectedIdx]) return null;
  const prob = problems[selectedIdx];
  const item = (coverage?.problems || []).find((c) => c.id === prob._id);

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

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5 max-w-5xl w-full mx-auto">
      <div className="flex items-center justify-between gap-2">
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
          {/* 4 KPI Cards */}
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

          {/* Data Groups Table */}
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

          {/* Recipes & Wrong Solutions */}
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

          {/* Judge QA & Save Impact */}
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
    </div>
  );
}
