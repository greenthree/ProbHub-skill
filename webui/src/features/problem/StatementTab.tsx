import { ChevronDown, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PdfViewer } from '../../components/PdfViewer';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { DIFFICULTY_LEVELS, copyToClipboard, problemLetter } from '../../utils/format';
import { renderMarkdownToElement } from '../../utils/markdown';

type SectionFilter = 'all' | 'description' | 'input' | 'output' | 'samples' | 'notes';

function MarkdownBlock({
  text,
  subtitle,
  problemId,
}: {
  text?: string;
  subtitle: string;
  problemId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      renderMarkdownToElement(ref.current, text, subtitle, problemId);
    }, 80);
    return () => clearTimeout(timer);
  }, [text, subtitle, problemId]);

  return <div ref={ref} className="statement-prose text-[13.5px]" />;
}

export function StatementTab() {
  const { problems, selectedIdx, currentSubtitle, updateProblem, showToast } = useWorkspaceStore();

  const [metaCollapsed, setMetaCollapsed] = useState(false);
  const [rightMode, setRightMode] = useState<'live' | 'pdf'>('live');
  const [sectionFilter, setSectionFilter] = useState<SectionFilter>('all');
  const [tagDraft, setTagDraft] = useState('');
  const [splitRatio, setSplitRatio] = useState(50);

  const splitContainerRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);

  const prob = selectedIdx !== null ? problems[selectedIdx] : undefined;
  const probTime = Number(prob?.problem?.time_limit) > 0 ? Number(prob?.problem?.time_limit) : 1;
  const probMem =
    Number(prob?.problem?.memory_limit) > 0 ? Math.round(Number(prob?.problem?.memory_limit)) : 256;

  const [timeDraft, setTimeDraft] = useState(String(probTime));
  const [memoryDraft, setMemoryDraft] = useState(String(probMem));

  useEffect(() => {
    setTimeDraft(String(probTime));
  }, [prob?._id, selectedIdx, probTime]);

  useEffect(() => {
    setMemoryDraft(String(probMem));
  }, [prob?._id, selectedIdx, probMem]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const pct = Math.min(72, Math.max(28, ((e.clientX - rect.left) / rect.width) * 100));
      setSplitRatio(pct);
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  if (selectedIdx === null || !prob) return null;
  const letter = problemLetter(selectedIdx);
  const tags = Array.isArray(prob.problem?.tags) ? prob.problem.tags : [];
  const samples = Array.isArray(prob.problem?.samples) ? prob.problem.samples : [];
  const hasQuote = prob.statement?.quote !== undefined;
  const diffIdx =
    typeof prob.problem?.difficulty === 'number' &&
    prob.problem.difficulty >= 0 &&
    prob.problem.difficulty <= 5
      ? prob.problem.difficulty
      : 3;
  const timeLimit = probTime;
  const memoryLimit = probMem;

  const commitTimeDraft = (raw: string) => {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0.1) {
      updateProblem(selectedIdx, (p) => ({
        ...p,
        problem: { ...p.problem, time_limit: parsed },
      }));
    } else {
      setTimeDraft(String(timeLimit));
    }
  };

  const commitMemoryValue = (value: number) => {
    const rounded = Math.round(value);
    if (Number.isFinite(rounded) && rounded >= 1) {
      setMemoryDraft(String(rounded));
      updateProblem(selectedIdx, (p) => ({
        ...p,
        problem: { ...p.problem, memory_limit: rounded },
      }));
    } else {
      setMemoryDraft(String(memoryLimit));
    }
  };

  const commitTag = () => {
    const clean = tagDraft.trim().replace(/,/g, '').trim();
    if (!clean) {
      setTagDraft('');
      return;
    }
    if (!tags.includes(clean)) {
      updateProblem(selectedIdx, (p) => ({
        ...p,
        problem: { ...p.problem, tags: [...tags, clean] },
      }));
    }
    setTagDraft('');
  };

  const removeTag = (tagIdx: number) => {
    updateProblem(selectedIdx, (p) => ({
      ...p,
      problem: { ...p.problem, tags: tags.filter((_, i) => i !== tagIdx) },
    }));
  };

  const showSection = (sec: Exclude<SectionFilter, 'all'>) =>
    sectionFilter === 'all' || sectionFilter === sec;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Collapsible Metadata Ribbon */}
      <div className="shrink-0 surface border-b px-4 py-2">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMetaCollapsed((c) => !c)}
            className="flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {metaCollapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>元信息配置 (标题 / 限制 / 难度 / 标签 / 引言)</span>
          </button>

          <div className="inline-flex rounded-md p-0.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px]">
            <button
              type="button"
              onClick={() => setRightMode('live')}
              className="px-2.5 py-0.5 rounded transition-colors"
              style={
                rightMode === 'live'
                  ? { background: 'var(--bg-surface)', color: 'var(--accent)', fontWeight: 600 }
                  : { color: 'var(--text-muted)' }
              }
            >
              实时题面渲染
            </button>
            <button
              type="button"
              onClick={() => setRightMode('pdf')}
              className="px-2.5 py-0.5 rounded transition-colors"
              style={
                rightMode === 'pdf'
                  ? { background: 'var(--bg-surface)', color: 'var(--accent)', fontWeight: 600 }
                  : { color: 'var(--text-muted)' }
              }
            >
              PDF 对照
            </button>
          </div>
        </div>

        {!metaCollapsed && (
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="block text-[10.5px] text-[var(--text-muted)] mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  value={prob.problem?.display_name || ''}
                  onChange={(e) =>
                    updateProblem(selectedIdx, (p) => ({
                      ...p,
                      problem: { ...p.problem, display_name: e.target.value },
                    }))
                  }
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-[12.5px]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[10.5px] text-[var(--text-muted)] mb-1 whitespace-nowrap">
                  时间限制 (s)
                </label>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={timeDraft}
                  onChange={(e) => {
                    const next = e.target.value;
                    setTimeDraft(next);
                    const parsed = Number(next);
                    if (next.trim() !== '' && Number.isFinite(parsed) && parsed >= 0.1) {
                      updateProblem(selectedIdx, (p) => ({
                        ...p,
                        problem: { ...p.problem, time_limit: parsed },
                      }));
                    }
                  }}
                  onBlur={() => commitTimeDraft(timeDraft)}
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-[12.5px] font-mono tabular-nums"
                />
              </div>
              <div className="md:col-span-3">
                <div className="flex items-center justify-between gap-1.5 mb-1">
                  <label className="block text-[10.5px] text-[var(--text-muted)] whitespace-nowrap">
                    内存限制 (MB)
                  </label>
                  <div className="flex items-center gap-1 shrink-0">
                    {[256, 512, 1024].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => commitMemoryValue(preset)}
                        className="px-1.5 rounded text-[9.5px] font-mono border transition-colors"
                        style={
                          memoryLimit === preset
                            ? {
                                background: 'var(--accent-soft)',
                                borderColor: 'var(--accent)',
                                color: 'var(--accent)',
                              }
                            : {
                                background: 'var(--bg-input)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-muted)',
                              }
                        }
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  min={256}
                  step={64}
                  value={memoryDraft}
                  onChange={(e) => {
                    const next = e.target.value;
                    setMemoryDraft(next);
                    const parsed = Number(next);
                    if (next.trim() !== '' && Number.isFinite(parsed) && parsed >= 1) {
                      updateProblem(selectedIdx, (p) => ({
                        ...p,
                        problem: { ...p.problem, memory_limit: Math.round(parsed) },
                      }));
                    }
                  }}
                  onBlur={() => commitMemoryValue(Number(memoryDraft))}
                  className="input-field w-full rounded-md px-2.5 py-1.5 text-[12.5px] font-mono tabular-nums"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-[10.5px] text-[var(--text-muted)] mb-1">
                  难度阶梯
                </label>
                <div className="grid grid-cols-6 gap-1">
                  {DIFFICULTY_LEVELS.map((lv, li) => (
                    <button
                      key={lv.label}
                      type="button"
                      onClick={() =>
                        updateProblem(selectedIdx, (p) => ({
                          ...p,
                          problem: { ...p.problem, difficulty: li },
                        }))
                      }
                      title={lv.label}
                      className="py-1 rounded text-[11px] font-medium border transition-colors"
                      style={{
                        background: diffIdx === li ? lv.bg : 'var(--bg-input)',
                        borderColor: diffIdx === li ? lv.color : 'var(--border-subtle)',
                        color: diffIdx === li ? lv.color : 'var(--text-muted)',
                      }}
                    >
                      {lv.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-[var(--text-muted)] mr-1">标签:</span>
                {tags.map((t, ti) => (
                  <span
                    key={`${t}-${ti}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium"
                  >
                    <span>{t}</span>
                    <button
                      type="button"
                      onClick={() => removeTag(ti)}
                      className="hover:text-[var(--danger)] leading-none"
                    >
                      &times;
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      commitTag();
                    } else if (e.key === 'Backspace' && !tagDraft && tags.length > 0) {
                      removeTag(tags.length - 1);
                    }
                  }}
                  placeholder="+ 回车添加标签"
                  className="input-field rounded px-2 py-0.5 text-[11px] w-28"
                />
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer text-[11.5px] text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={hasQuote}
                  onChange={(e) =>
                    updateProblem(selectedIdx, (p) => {
                      const nextStatement = { ...p.statement };
                      if (e.target.checked) {
                        nextStatement.quote = { text: '', source: '' };
                      } else {
                        delete nextStatement.quote;
                      }
                      return { ...p, statement: nextStatement };
                    })
                  }
                  className="accent-[var(--accent)]"
                />
                <span>启用题面引言 (Quote)</span>
              </label>
            </div>

            {hasQuote && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 p-2.5 rounded-lg elevated border">
                <input
                  type="text"
                  value={prob.statement?.quote?.text || ''}
                  onChange={(e) =>
                    updateProblem(selectedIdx, (p) => ({
                      ...p,
                      statement: {
                        ...p.statement,
                        quote: { text: e.target.value, source: p.statement?.quote?.source || '' },
                      },
                    }))
                  }
                  placeholder="引言内容..."
                  className="md:col-span-2 input-field rounded-md px-2.5 py-1 text-[12px]"
                />
                <input
                  type="text"
                  value={prob.statement?.quote?.source || ''}
                  onChange={(e) =>
                    updateProblem(selectedIdx, (p) => ({
                      ...p,
                      statement: {
                        ...p.statement,
                        quote: { text: p.statement?.quote?.text || '', source: e.target.value },
                      },
                    }))
                  }
                  placeholder="——《出处》"
                  className="input-field rounded-md px-2.5 py-1 text-[12px]"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Resizable Split Pane */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden"
      >
        {/* Left Editor Pane */}
        <div
          className="flex flex-col min-h-0 overflow-hidden"
          style={{ flex: `0 0 ${splitRatio}%` }}
        >
          <div className="h-9 shrink-0 surface border-b px-3 flex items-center gap-1 overflow-x-auto text-[11.5px]">
            {(
              [
                ['all', '全部章节'],
                ['description', '题目描述'],
                ['input', '输入格式'],
                ['output', '输出格式'],
                ['samples', `样例 (${samples.length})`],
                ['notes', '提示与范围'],
              ] as Array<[SectionFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSectionFilter(id)}
                className="px-2 py-1 rounded shrink-0 transition-colors"
                style={
                  sectionFilter === id
                    ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                    : { color: 'var(--text-muted)' }
                }
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {showSection('description') && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Description · 题目描述
                </label>
                <textarea
                  rows={7}
                  value={prob.statement?.description || ''}
                  onChange={(e) =>
                    updateProblem(selectedIdx, (p) => ({
                      ...p,
                      statement: { ...p.statement, description: e.target.value },
                    }))
                  }
                  className="input-field w-full rounded-lg p-3 font-mono text-[12.5px] leading-relaxed resize-y"
                />
              </div>
            )}

            {showSection('input') && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Input Format · 输入格式
                </label>
                <textarea
                  rows={4}
                  value={prob.statement?.input || ''}
                  onChange={(e) =>
                    updateProblem(selectedIdx, (p) => ({
                      ...p,
                      statement: { ...p.statement, input: e.target.value },
                    }))
                  }
                  className="input-field w-full rounded-lg p-3 font-mono text-[12.5px] leading-relaxed resize-y"
                />
              </div>
            )}

            {showSection('output') && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Output Format · 输出格式
                </label>
                <textarea
                  rows={3}
                  value={prob.statement?.output || ''}
                  onChange={(e) =>
                    updateProblem(selectedIdx, (p) => ({
                      ...p,
                      statement: { ...p.statement, output: e.target.value },
                    }))
                  }
                  className="input-field w-full rounded-lg p-3 font-mono text-[12.5px] leading-relaxed resize-y"
                />
              </div>
            )}

            {showSection('samples') && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Samples · 样例组
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateProblem(selectedIdx, (p) => ({
                        ...p,
                        problem: {
                          ...p.problem,
                          samples: [...samples, { input: '', output: '' }],
                        },
                      }))
                    }
                    className="btn-secondary px-2.5 py-1 rounded text-[11px] text-[var(--accent)] flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>添加样例</span>
                  </button>
                </div>

                {samples.length === 0 ? (
                  <div className="text-[12px] text-[var(--text-muted)] italic py-6 text-center border border-dashed border-[var(--border-subtle)] rounded-lg">
                    暂无样例，点击上方按钮添加
                  </div>
                ) : (
                  samples.map((sample, si) => (
                    <div key={si} className="surface border rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] font-semibold text-[var(--accent)]">
                          Sample #{si + 1}
                        </span>
                        {samples.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateProblem(selectedIdx, (p) => ({
                                ...p,
                                problem: {
                                  ...p.problem,
                                  samples: samples.filter((_, i) => i !== si),
                                },
                              }))
                            }
                            className="text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)] flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>移除</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <div className="text-[10px] text-[var(--text-muted)] mb-1">Input</div>
                          <textarea
                            rows={3}
                            value={sample.input || ''}
                            onChange={(e) =>
                              updateProblem(selectedIdx, (p) => {
                                const next = [...samples];
                                next[si] = { ...next[si], input: e.target.value };
                                return { ...p, problem: { ...p.problem, samples: next } };
                              })
                            }
                            className="input-field w-full rounded p-2 font-mono text-[12px]"
                          />
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--text-muted)] mb-1">Output</div>
                          <textarea
                            rows={3}
                            value={sample.output || ''}
                            onChange={(e) =>
                              updateProblem(selectedIdx, (p) => {
                                const next = [...samples];
                                next[si] = { ...next[si], output: e.target.value };
                                return { ...p, problem: { ...p.problem, samples: next } };
                              })
                            }
                            className="input-field w-full rounded p-2 font-mono text-[12px]"
                          />
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {showSection('notes') && (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1.5">
                  Notes & Constraints · 提示与数据范围
                </label>
                <textarea
                  rows={4}
                  value={prob.statement?.notes || ''}
                  onChange={(e) =>
                    updateProblem(selectedIdx, (p) => ({
                      ...p,
                      statement: { ...p.statement, notes: e.target.value },
                    }))
                  }
                  className="input-field w-full rounded-lg p-3 font-mono text-[12.5px] leading-relaxed resize-y"
                />
              </div>
            )}
          </div>
        </div>

        {/* Drag Handle */}
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            draggingRef.current = true;
          }}
          title="拖拽调整分栏比例"
          className="hidden lg:block resizer-handle shrink-0 border-l border-[var(--border-subtle)]"
        />

        {/* Right Preview Pane */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden surface border-t lg:border-t-0">
          {rightMode === 'pdf' ? (
            <PdfViewer
              initialPage={selectedIdx + 1}
              title={`PDF 对照 · 全卷分页预览 (Problem ${letter})`}
            />
          ) : (
            <>
              <div className="h-9 shrink-0 border-b border-[var(--border-subtle)] px-4 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <span>完整题面实时渲染预览</span>
                <span className="font-mono">{prob._id || ''}</span>
              </div>
              <div className="flex-1 overflow-y-auto p-6">
                <article className="max-w-2xl mx-auto space-y-5">
                  <header className="pb-4 border-b border-[var(--border-subtle)] text-center">
                    <h2 className="font-serif text-2xl font-bold">
                      {letter}. {prob.problem?.display_name || '未命名题目'}
                    </h2>
                    <div className="mt-2 flex items-center justify-center gap-4 text-[12px] font-mono text-[var(--text-muted)] tabular-nums">
                      <span>时间限制：{timeLimit} s</span>
                      <span>内存限制：{memoryLimit} MB</span>
                    </div>
                  </header>

                  {hasQuote && prob.statement?.quote?.text && (
                    <blockquote className="border-l-2 border-[var(--accent)] pl-3.5 py-1.5 italic text-[13px] text-[var(--text-secondary)] bg-[var(--accent-soft)] rounded-r-md">
                      <p className="whitespace-pre-line">{prob.statement.quote.text}</p>
                      {prob.statement.quote.source && (
                        <div className="not-italic text-right text-[11.5px] text-[var(--text-muted)] mt-1">
                          {prob.statement.quote.source}
                        </div>
                      )}
                    </blockquote>
                  )}

                  <section>
                    <h3 className="font-serif text-[15px] font-semibold mb-1.5 text-[var(--accent)]">
                      题目描述
                    </h3>
                    <MarkdownBlock
                      text={prob.statement?.description}
                      subtitle={currentSubtitle}
                      problemId={prob._id}
                    />
                  </section>

                  <section>
                    <h3 className="font-serif text-[15px] font-semibold mb-1.5 text-[var(--accent)]">
                      输入格式
                    </h3>
                    <MarkdownBlock
                      text={prob.statement?.input}
                      subtitle={currentSubtitle}
                      problemId={prob._id}
                    />
                  </section>

                  <section>
                    <h3 className="font-serif text-[15px] font-semibold mb-1.5 text-[var(--accent)]">
                      输出格式
                    </h3>
                    <MarkdownBlock
                      text={prob.statement?.output}
                      subtitle={currentSubtitle}
                      problemId={prob._id}
                    />
                  </section>

                  {samples.length > 0 && (
                    <section className="space-y-3">
                      <h3 className="font-serif text-[15px] font-semibold text-[var(--accent)]">
                        样例
                      </h3>
                      {samples.map((s, si) => (
                        <div key={si} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="elevated border rounded-lg overflow-hidden">
                            <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                              <span>Sample Input #{si + 1}</span>
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await copyToClipboard(s.input || '');
                                  showToast(ok ? '已复制样例输入' : '复制失败', ok ? 'success' : 'error');
                                }}
                                className="hover:text-[var(--accent)]"
                                title="复制输入"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                            <pre className="p-3 font-mono text-[12px] overflow-x-auto m-0">
                              {s.input || ' '}
                            </pre>
                          </div>
                          <div className="elevated border rounded-lg overflow-hidden">
                            <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                              <span>Sample Output #{si + 1}</span>
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await copyToClipboard(s.output || '');
                                  showToast(ok ? '已复制样例输出' : '复制失败', ok ? 'success' : 'error');
                                }}
                                className="hover:text-[var(--accent)]"
                                title="复制输出"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                            <pre className="p-3 font-mono text-[12px] overflow-x-auto m-0">
                              {s.output || ' '}
                            </pre>
                          </div>
                        </div>
                      ))}
                    </section>
                  )}

                  {prob.statement?.notes && (
                    <section>
                      <h3 className="font-serif text-[15px] font-semibold mb-1.5 text-[var(--accent)]">
                        提示与数据范围
                      </h3>
                      <MarkdownBlock
                        text={prob.statement.notes}
                        subtitle={currentSubtitle}
                        problemId={prob._id}
                      />
                    </section>
                  )}
                </article>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
