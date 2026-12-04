import { useMemo } from 'react';
import { PdfViewer } from '../../components/PdfViewer';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { CoverConfig } from '../../types/probhub';
import { DIFFICULTY_LEVELS } from '../../utils/format';

const COVER_FIELDS: Array<{ key: keyof CoverConfig; label: string; mono?: boolean }> = [
  { key: 'title', label: '比赛标题' },
  { key: 'subtitle', label: '副标题' },
  { key: 'author', label: '作者 / 单位' },
  { key: 'date', label: '日期' },
  { key: 'logo', label: '校徽文件', mono: true },
  { key: 'logo_width', label: '校徽宽度', mono: true },
  { key: 'logo_space_above', label: '校徽上方间距 (可为负)', mono: true },
  { key: 'logo_space_below', label: '校徽下方间距', mono: true },
];

export function OverviewView() {
  const { currentSubtitle, problems, coverConfig, updateCoverConfig } = useWorkspaceStore();

  const difficultyCounts = useMemo(() => {
    const counts = [0, 0, 0, 0, 0, 0];
    problems.forEach((p) => {
      const d =
        typeof p.problem?.difficulty === 'number' &&
        p.problem.difficulty >= 0 &&
        p.problem.difficulty <= 5
          ? p.problem.difficulty
          : 3;
      counts[d] += 1;
    });
    return counts;
  }, [problems]);

  const maxCount = Math.max(1, ...difficultyCounts);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    problems.forEach((p) => {
      if (Array.isArray(p.problem?.tags)) {
        p.problem.tags.forEach((t) => set.add(t));
      }
    });
    return [...set].sort();
  }, [problems]);

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
      {/* Left: Cover Form + Stats */}
      <div className="w-full lg:w-[46%] overflow-y-auto p-5 space-y-5 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-[16px] font-semibold">比赛概览与封面设置</h1>
            <p className="text-[12px] text-[var(--text-muted)] mt-0.5">
              {currentSubtitle || '未选择排版集'} · {problems.length} 道题目
            </p>
          </div>
          <span className="font-mono text-[11px] px-2 py-1 rounded bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
            Schema v1
          </span>
        </div>

        {/* Cover Settings */}
        <section className="surface border rounded-xl p-4 space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
            Typst 封面参数
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {COVER_FIELDS.map(({ key, label, mono }) => (
              <div key={String(key)}>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">{label}</label>
                <input
                  type="text"
                  value={String(coverConfig[key] ?? '')}
                  onChange={(e) => updateCoverConfig({ [key]: e.target.value })}
                  className={`input-field w-full rounded-md px-2.5 py-1.5 text-[12.5px] ${
                    mono ? 'font-mono' : ''
                  }`}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Difficulty Distribution */}
        <section className="surface border rounded-xl p-4 space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
            难度阶梯分布
          </div>
          <div className="space-y-2">
            {DIFFICULTY_LEVELS.map((lv, idx) => {
              const count = difficultyCounts[idx];
              return (
                <div key={lv.label} className="flex items-center gap-3">
                  <span
                    className="w-20 text-right font-mono text-[11px] shrink-0"
                    style={{ color: lv.color }}
                  >
                    {lv.label}
                  </span>
                  <div className="flex-1 h-4 rounded bg-[var(--bg-elevated)] overflow-hidden">
                    <div
                      className="h-full rounded transition-all duration-300"
                      style={{
                        width: `${(count / maxCount) * 100}%`,
                        background: lv.color,
                        opacity: count > 0 ? 0.9 : 0,
                      }}
                    />
                  </div>
                  <span className="w-5 text-right font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Algorithm Tags */}
        {allTags.length > 0 && (
          <section className="surface border rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                算法标签覆盖
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {allTags.length} 种
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {allTags.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-1 rounded-md text-[11px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                >
                  {tag}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Right: Full Multi-Page PDF Viewer */}
      <div className="flex-1 min-h-[400px] flex flex-col overflow-hidden">
        <PdfViewer initialPage={0} title="全卷 PDF 分页预览" />
      </div>
    </div>
  );
}
