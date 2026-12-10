import { Activity, FileEdit, Layers, PlayCircle } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { ProblemTab } from '../../types/probhub';
import { DIFFICULTY_LEVELS, problemLetter } from '../../utils/format';
import { CoverageTab } from './CoverageTab';
import { ProblemHealthTab } from './ProblemHealthTab';
import { SandboxTab } from './SandboxTab';
import { StatementTab } from './StatementTab';

const TABS: Array<{ id: ProblemTab; label: string; Icon: typeof FileEdit }> = [
  { id: 'statement', label: '题面编辑', Icon: FileEdit },
  { id: 'sandbox', label: '沙箱评测', Icon: PlayCircle },
  { id: 'health', label: '健康与封存', Icon: Activity },
  { id: 'coverage', label: '数据与测试', Icon: Layers },
];

export function ProblemStudio() {
  const { problems, selectedIdx, problemTab, setProblemTab, health } = useWorkspaceStore();

  if (selectedIdx === null || !problems[selectedIdx]) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[var(--text-muted)]">
        <p className="text-[14px] font-medium text-[var(--text-secondary)]">请从左侧选择一道题目</p>
        <p className="text-[12px] mt-1">选择后即可进行题面编辑、沙箱评测、健康诊断与数据覆盖核查</p>
      </div>
    );
  }

  const prob = problems[selectedIdx];
  const letter = problemLetter(selectedIdx);
  const diffIdx =
    typeof prob.problem?.difficulty === 'number' &&
    prob.problem.difficulty >= 0 &&
    prob.problem.difficulty <= 5
      ? prob.problem.difficulty
      : 3;
  const diff = DIFFICULTY_LEVELS[diffIdx];
  const tl = Number(prob.problem?.time_limit) > 0 ? Number(prob.problem?.time_limit) : 1;
  const ml = Number(prob.problem?.memory_limit) > 0 ? Math.round(Number(prob.problem?.memory_limit)) : 256;

  const probHealth = health?.problems?.find((h) => h.id === prob._id);
  const hasHealthWarn =
    probHealth &&
    ((probHealth.lint?.errors?.length || 0) > 0 ||
      !['current', 'passed', 'sealed'].includes(probHealth.artifacts?.state || ''));

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Unified Problem Header & Sub-tabs */}
      <div className="shrink-0 surface border-b px-4 pt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 pb-2.5 min-w-0">
          <span className="font-mono text-[12px] font-bold px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] shrink-0">
            Problem {letter}
          </span>
          <h1 className="text-[14.5px] font-semibold truncate">
            {prob.problem?.display_name || prob._id || '未命名题目'}
          </h1>
          <span
            className="hidden sm:inline font-mono text-[11px] px-1.5 py-0.5 rounded shrink-0"
            style={{ background: diff.bg, color: diff.color }}
          >
            {diff.label}
          </span>
          <span className="hidden md:inline font-mono text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
            {tl}s / {ml}MB
          </span>
        </div>

        <div className="flex items-center gap-1 -mb-px">
          {TABS.map(({ id, label, Icon }) => {
            const active = problemTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setProblemTab(id)}
                className="px-3 py-2 text-[12.5px] font-medium flex items-center gap-1.5 border-b-2 transition-colors"
                style={{
                  borderColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
                {id === 'health' && hasHealthWarn && (
                  <span
                    className="w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center"
                    style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
                  >
                    !
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-tab Body */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {problemTab === 'statement' && <StatementTab />}
        {problemTab === 'sandbox' && <SandboxTab />}
        {problemTab === 'health' && <ProblemHealthTab />}
        {problemTab === 'coverage' && <CoverageTab />}
      </div>
    </div>
  );
}
