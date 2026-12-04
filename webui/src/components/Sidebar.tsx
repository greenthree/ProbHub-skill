import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Filter, LayoutDashboard, ShieldCheck } from 'lucide-react';
import { useMemo } from 'react';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import type { EditorProblem } from '../types/probhub';
import { DIFFICULTY_LEVELS, problemLetter } from '../utils/format';

function getHealthDotColor(state?: string): string {
  if (!state) return 'var(--text-muted)';
  const s = state.toLowerCase();
  if (['current', 'passed', 'ok', 'sealed'].includes(s)) return 'var(--success)';
  if (['stale', 'warning', 'draft', 'missing', 'unknown'].includes(s)) return 'var(--warning)';
  return 'var(--danger)';
}

interface SortableProblemItemProps {
  id: string;
  prob: EditorProblem;
  index: number;
  isSelected: boolean;
  healthState?: string;
  dragDisabled: boolean;
  onSelect: () => void;
}

function SortableProblemItem({
  id,
  prob,
  index,
  isSelected,
  healthState,
  dragDisabled,
  onSelect,
}: SortableProblemItemProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled: dragDisabled,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
    background: isSelected ? 'var(--accent-soft)' : 'transparent',
    borderColor: isSelected ? 'var(--accent)' : 'transparent',
  };

  const diffIdx =
    typeof prob.problem?.difficulty === 'number' &&
    prob.problem.difficulty >= 0 &&
    prob.problem.difficulty <= 5
      ? prob.problem.difficulty
      : 3;
  const diff = DIFFICULTY_LEVELS[diffIdx];
  const tags = Array.isArray(prob.problem?.tags) ? prob.problem.tags : [];

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onSelect}
      className="group flex items-center gap-2 px-2.5 py-2 rounded-md cursor-pointer border transition-colors select-none hover:bg-[var(--bg-hover)]"
    >
      <span
        className="font-mono text-[11px] font-bold w-4 text-center shrink-0"
        style={{ color: isSelected ? 'var(--accent)' : 'var(--text-muted)' }}
      >
        {problemLetter(index)}
      </span>
      <span
        className="w-1 h-4 rounded-full shrink-0"
        style={{ background: diff.color }}
        title={`难度：${diff.label}`}
      />
      <div className="min-w-0 flex-1">
        <div
          className="text-[12.5px] font-medium truncate"
          style={{ color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)' }}
        >
          {prob.problem?.display_name || prob._id || '未命名题目'}
        </div>
        {tags.length > 0 && (
          <div className="flex items-center gap-1 mt-0.5 overflow-hidden">
            {tags.slice(0, 2).map((t) => (
              <span
                key={t}
                className="text-[10px] px-1 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] truncate"
              >
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ background: getHealthDotColor(healthState) }}
        title={`健康状态：${healthState || '未知'}`}
      />
    </div>
  );
}

export function Sidebar() {
  const {
    sidebarOpen,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    activeView,
    setActiveView,
    problems,
    selectedIdx,
    selectProblem,
    reorderProblems,
    filterQuery,
    setFilterQuery,
    health,
  } = useWorkspaceStore();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const healthById = useMemo(() => {
    const map = new Map<string, string>();
    (health?.problems || []).forEach((item) => {
      const hasErr = (item.lint?.errors?.length || 0) > 0;
      map.set(item.id, hasErr ? 'error' : item.artifacts?.state || 'unknown');
    });
    return map;
  }, [health]);

  const issueCount = useMemo(() => {
    return (health?.problems || []).filter((item) => {
      const s = item.artifacts?.state || '';
      return (item.lint?.errors?.length || 0) > 0 || !['current', 'passed', 'sealed'].includes(s);
    }).length;
  }, [health]);

  const itemIds = useMemo(
    () => problems.map((p, idx) => p._id || `prob-${idx}`),
    [problems]
  );

  const q = filterQuery.trim().toLowerCase();
  const filteredEntries = useMemo(() => {
    return problems
      .map((prob, index) => ({ prob, index, id: itemIds[index] }))
      .filter(({ prob, index }) => {
        if (!q) return true;
        const letter = problemLetter(index).toLowerCase();
        const name = (prob.problem?.display_name || '').toLowerCase();
        const tags = (prob.problem?.tags || []).join(' ').toLowerCase();
        return `${letter} ${name} ${tags}`.includes(q);
      });
  }, [problems, itemIds, q]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = itemIds.indexOf(String(active.id));
    const newIndex = itemIds.indexOf(String(over.id));
    if (oldIndex >= 0 && newIndex >= 0) {
      reorderProblems(oldIndex, newIndex);
    }
  };

  if (!sidebarOpen && !mobileSidebarOpen) {
    return null;
  }

  return (
    <>
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 bg-black/50 z-20 lg:hidden"
        />
      )}

      <aside
        className={`w-[260px] shrink-0 surface border-r flex flex-col min-h-0 z-20 transition-transform duration-200 fixed lg:static inset-y-12 left-0 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } ${sidebarOpen ? 'lg:translate-x-0' : 'lg:hidden'}`}
      >
        {/* Contest-level Navigation */}
        <div className="p-2.5 border-b border-[var(--border-subtle)] space-y-1">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            比赛级视图
          </div>
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-left text-[12.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              background: activeView === 'overview' ? 'var(--accent-soft)' : undefined,
              color: activeView === 'overview' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-2">
              <LayoutDashboard className="w-4 h-4" />
              <span>比赛概览与封面</span>
            </span>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('contest-health')}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-left text-[12.5px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              background: activeView === 'contest-health' ? 'var(--accent-soft)' : undefined,
              color: activeView === 'contest-health' ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            <span className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>全卷交付与健康</span>
            </span>
            {health && (
              <span
                className="text-[10px] font-mono px-1.5 py-0.5 rounded"
                style={{
                  background: issueCount > 0 ? 'var(--warning-soft)' : 'var(--success-soft)',
                  color: issueCount > 0 ? 'var(--warning)' : 'var(--success)',
                }}
              >
                {issueCount > 0 ? `${issueCount} 待处理` : '就绪'}
              </span>
            )}
          </button>
        </div>

        {/* Filter */}
        <div className="px-2.5 pt-2.5 pb-1.5 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              题目列表 (可拖拽排序)
            </span>
            <span className="text-[10px] font-mono text-[var(--text-muted)] tabular-nums">
              {problems.length} 题
            </span>
          </div>
          <div className="relative">
            <Filter className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-2" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="筛选题名或标签..."
              className="input-field w-full rounded-md pl-8 pr-2.5 py-1 text-[12px]"
            />
          </div>
        </div>

        {/* Sortable Problem List */}
        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
          {filteredEntries.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-[var(--text-muted)]">
              {problems.length === 0 ? '当前排版集为空' : '无匹配题目'}
            </div>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext items={itemIds} strategy={verticalListSortingStrategy}>
                {filteredEntries.map(({ prob, index, id }) => (
                  <SortableProblemItem
                    key={id}
                    id={id}
                    prob={prob}
                    index={index}
                    isSelected={activeView === 'problem' && selectedIdx === index}
                    healthState={prob._id ? healthById.get(prob._id) : undefined}
                    dragDisabled={Boolean(q)}
                    onSelect={() => selectProblem(index)}
                  />
                ))}
              </SortableContext>
            </DndContext>
          )}
        </div>

        {/* Legend */}
        <div className="px-3 py-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--text-muted)]">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ background: 'var(--success)' }} />
            就绪
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ background: 'var(--warning)' }} />
            Stale
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ background: 'var(--danger)' }} />
            异常
          </span>
        </div>
      </aside>
    </>
  );
}
