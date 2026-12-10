import { Play, Square, UploadCloud } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TranscriptViewer, normalizeToTranscriptView } from '../../components/TranscriptViewer';
import { problemJobKey, useWorkspaceStore } from '../../store/useWorkspaceStore';
import type { SandboxCaseResult } from '../../types/probhub';
import { badgeStyleForStatus } from '../../utils/format';

export function SandboxTab() {
  const {
    currentSubtitle,
    problems,
    selectedIdx,
    sandboxInfo,
    sandboxRunning,
    sandboxCancelling,
    sandboxJobId,
    sandboxJobKey,
    sandboxCache,
    runSandbox,
    cancelSandbox,
    submissionRunning,
    submissionJobId,
    submissionJobKey,
    submissionCache,
    runSubmission,
    cancelSubmission,
    showToast,
  } = useWorkspaceStore();

  const [matrixFilter, setMatrixFilter] = useState<'all' | 'non-ac'>('all');
  const [selectedCell, setSelectedCell] = useState<SandboxCaseResult | null>(null);
  const [selectedSubCase, setSelectedSubCase] = useState<string | null>(null);
  const [sandboxLogOpen, setSandboxLogOpen] = useState(false);

  const [subMode, setSubMode] = useState<'paste' | 'upload'>('paste');
  const [pasteCode, setPasteCode] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [subLogOpen, setSubLogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentProb = selectedIdx !== null ? problems[selectedIdx] : undefined;
  const key = problemJobKey(currentSubtitle, currentProb, selectedIdx);
  const isCurrentSandboxJob = sandboxRunning && sandboxJobKey === key;
  const isOtherSandboxJob = sandboxRunning && sandboxJobKey !== key;
  const isCurrentSubmissionJob = submissionRunning && submissionJobKey === key;
  const isOtherSubmissionJob = submissionRunning && submissionJobKey !== key;

  useEffect(() => {
    setSelectedCell(null);
    setSelectedSubCase(null);
    setPasteCode('');
    setUploadFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [key]);

  const sbCached = key ? sandboxCache[key] : undefined;
  const subCached = key ? submissionCache[key] : undefined;

  const sandboxResult = sbCached?.result ?? null;
  const sandboxLogs = sbCached?.logs ?? '';
  const sandboxLastRunAt = sbCached?.finishedAt ?? '';

  const submissionResult = subCached?.result ?? null;
  const submissionLogs = subCached?.logs ?? '';
  const submissionVerdict = subCached?.verdict ?? 'PENDING';
  const submissionLastRunAt = subCached?.finishedAt ?? '';

  const failedCompiles = useMemo(
    () => (sandboxResult?.compiles || []).filter((c) => c.ok === false),
    [sandboxResult]
  );

  const roleCards = useMemo(() => {
    if (!sandboxResult) return [];
    const summaries = Object.values(sandboxResult.summaries || {});
    const compiles = sandboxResult.compiles || [];
    const validatorEvents = sandboxResult.validator || [];
    const compileFailed = (kind: string) => compiles.some((c) => c.kind === kind && c.ok === false);
    const compileSkipped = (kind: string) => compiles.some((c) => c.kind === kind && c.ok === null);
    const compileItem = (kind: string) => compiles.find((c) => c.kind === kind);
    const sumFor = (kind: string) => summaries.filter((s) => s.kind === kind);
    const detailFor = (items: typeof summaries) =>
      items.length
        ? items
            .map((s) => {
              const exp = s.expectation || {};
              const hasFate = Object.keys(exp).length > 0;
              const fate = hasFate ? ` · fate ${exp.ok ? 'PASS' : 'FAIL'}` : '';
              const st = s.stats || {};
              return `${s.program}: AC ${st.AC || 0}, WA ${st.WA || 0}, TLE ${st.TLE || 0}, MLE ${st.MLE || 0}, RE ${st.RE || 0}${fate}`;
            })
            .join(' · ')
        : 'No run';
    const expectationOk = (items: typeof summaries) =>
      items.length > 0 && items.every((s) => s.expectation?.ok === true);

    const std = sumFor('std');
    const brute = sumFor('brute');
    const wrong = sumFor('wrong');
    const validatorOk = validatorEvents.length > 0 && validatorEvents.every((v) => v.ok);

    return [
      {
        key: 'validator',
        title: 'Validator',
        status: compileFailed('validator')
          ? 'CE'
          : compileSkipped('validator')
            ? 'SKIP'
            : validatorOk
              ? 'PASS'
              : 'FAIL',
        detail: compileSkipped('validator')
          ? `${compileItem('validator')?.file || 'validator'} not found`
          : `${validatorEvents.filter((v) => v.ok).length}/${validatorEvents.length} cases valid`,
      },
      {
        key: 'std',
        title: 'Standard',
        status: compileFailed('std') ? 'CE' : std.length ? (expectationOk(std) ? 'PASS' : 'FAIL') : 'FAIL',
        detail: detailFor(std),
      },
      {
        key: 'brute',
        title: 'Brute',
        status: compileFailed('brute')
          ? 'CE'
          : brute.length
            ? expectationOk(brute)
              ? 'PASS'
              : 'FAIL'
            : 'SKIP',
        detail: detailFor(brute),
      },
      {
        key: 'wrong',
        title: 'Wrong',
        status: compileFailed('wrong')
          ? 'CE'
          : wrong.length
            ? expectationOk(wrong)
              ? 'PASS'
              : 'FAIL'
            : 'SKIP',
        detail: detailFor(wrong),
      },
    ];
  }, [sandboxResult]);

  const matrixPrograms = useMemo(() => {
    const cases = sandboxResult?.cases || [];
    return [...new Set(cases.map((c) => c.program))];
  }, [sandboxResult]);

  const matrixRows = useMemo(() => {
    const cases = sandboxResult?.cases || [];
    const map: Record<
      string,
      { caseName: string; groups: string[]; results: Record<string, SandboxCaseResult> }
    > = {};
    cases.forEach((c) => {
      if (!map[c.case]) {
        map[c.case] = { caseName: c.case, groups: [], results: {} };
      }
      map[c.case].groups = [...new Set([...map[c.case].groups, ...(c.groups || [])])];
      map[c.case].results[c.program] = c;
    });
    const all = Object.values(map).sort((a, b) =>
      a.caseName.localeCompare(b.caseName, undefined, { numeric: true })
    );
    if (matrixFilter === 'non-ac') {
      return all.filter((r) => Object.values(r.results).some((res) => res.status !== 'AC'));
    }
    return all;
  }, [sandboxResult, matrixFilter]);

  const expectationRows = useMemo(() => {
    const exp = sandboxResult?.expectations || {};
    return Object.values(exp).sort((a, b) => String(a.program).localeCompare(String(b.program)));
  }, [sandboxResult]);

  const submissionCompile = useMemo(() => {
    const list = submissionResult?.compiles || [];
    return [...list].reverse().find((c) => c.kind === 'std') || null;
  }, [submissionResult]);

  const submissionCases = useMemo(() => {
    return (submissionResult?.cases || []).filter((c) => c.kind === 'std');
  }, [submissionResult]);

  const sandboxTranscriptMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof normalizeToTranscriptView>>();
    for (const item of sandboxResult?.transcripts || []) {
      const view = normalizeToTranscriptView(item);
      if (view && item.program && item.case) {
        map.set(`${item.program}::${item.case}`, view);
      }
    }
    return map;
  }, [sandboxResult]);

  const selectedCellTranscript = useMemo(() => {
    if (!selectedCell) return null;
    return sandboxTranscriptMap.get(`${selectedCell.program}::${selectedCell.case}`) ?? null;
  }, [selectedCell, sandboxTranscriptMap]);

  const submissionTranscriptMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof normalizeToTranscriptView>>();
    for (const item of submissionResult?.transcripts || []) {
      const view = normalizeToTranscriptView(item);
      if (view && item.case) {
        map.set(item.case, view);
      }
    }
    return map;
  }, [submissionResult]);

  const activeSubTranscriptCase = useMemo(() => {
    if (selectedSubCase && submissionTranscriptMap.has(selectedSubCase)) {
      return selectedSubCase;
    }
    const firstNonAc = submissionCases.find(
      (c) => c.status !== 'AC' && submissionTranscriptMap.has(c.case)
    );
    if (firstNonAc) return firstNonAc.case;
    const firstWithTx = submissionCases.find((c) => submissionTranscriptMap.has(c.case));
    return firstWithTx ? firstWithTx.case : null;
  }, [selectedSubCase, submissionCases, submissionTranscriptMap]);

  const activeSubTranscript = activeSubTranscriptCase
    ? submissionTranscriptMap.get(activeSubTranscriptCase) ?? null
    : null;

  const handleSubmissionRun = () => {
    if (subMode === 'paste') {
      if (!pasteCode.trim()) {
        showToast('请先粘贴 C++ 源码', 'warning');
        return;
      }
      const file = new File([pasteCode], 'submission.cpp', { type: 'text/x-c++src' });
      void runSubmission(file);
    } else {
      if (!uploadFile) {
        showToast('请先选择一个 .cpp 文件', 'warning');
        return;
      }
      void runSubmission(uploadFile);
    }
  };

  if (selectedIdx === null) return null;

  return (
    <div className="flex-1 overflow-y-auto p-5 space-y-5 max-w-6xl w-full mx-auto">
      {!sandboxInfo || !sandboxInfo.matched ? (
        <div className="surface border rounded-xl p-5 text-[13px] text-[var(--text-secondary)]">
          {sandboxInfo && !sandboxInfo.matched
            ? '未找到 Schema v1 题目目录，请检查 `.probhub/workspace.yaml` 中该题的 `directory` 配置。'
            : '正在读取题目沙箱状态...'}
        </div>
      ) : (
        <>
          {/* 5-KPI Strip + Run Button */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 flex-1 min-w-[280px]">
              <div className="surface border rounded-lg p-3">
                <div className="text-[10.5px] text-[var(--text-muted)]">Problem Dir</div>
                <div className="font-mono text-[12px] font-medium truncate mt-0.5">
                  {sandboxInfo.dir || '-'}
                </div>
              </div>
              <div className="surface border rounded-lg p-3">
                <div className="text-[10.5px] text-[var(--text-muted)]">Test Data</div>
                <div className="font-mono text-[12px] font-medium mt-0.5 tabular-nums">
                  {sandboxInfo.data_count ?? 0} cases{' '}
                  <span className="text-[var(--text-muted)]">
                    ({sandboxInfo.sample_count ?? 0}/{sandboxInfo.secret_count ?? 0})
                  </span>
                </div>
              </div>
              <div className="surface border rounded-lg p-3">
                <div className="text-[10.5px] text-[var(--text-muted)]">Limits</div>
                <div className="font-mono text-[12px] font-medium mt-0.5 tabular-nums">
                  {sandboxInfo.limits?.time ?? 1}s / {sandboxInfo.limits?.memory ?? 256}MB
                </div>
              </div>
              <div className="surface border rounded-lg p-3">
                <div className="text-[10.5px] text-[var(--text-muted)]">Validator</div>
                <div
                  className="font-mono text-[12px] font-medium mt-0.5 truncate"
                  style={{
                    color: sandboxInfo.files?.validator ? 'var(--success)' : 'var(--text-muted)',
                  }}
                >
                  {sandboxInfo.files?.validator || 'missing'}
                </div>
              </div>
              <div className="surface border rounded-lg p-3">
                <div className="text-[10.5px] text-[var(--text-muted)]">Solutions</div>
                <div className="font-mono text-[12px] font-medium mt-0.5 tabular-nums">
                  {sandboxInfo.files?.std?.length ?? 0} std ·{' '}
                  {sandboxInfo.files?.brute?.length ?? 0} brute ·{' '}
                  {sandboxInfo.files?.wrong?.length ?? 0} wrong
                </div>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1 shrink-0">
              <button
                type="button"
                onClick={() => (isCurrentSandboxJob ? void cancelSandbox() : void runSandbox())}
                disabled={
                  isOtherSandboxJob ||
                  (isCurrentSandboxJob && (sandboxCancelling || !sandboxJobId)) ||
                  (!sandboxRunning && !sandboxInfo.runnable)
                }
                className="btn-primary px-4 py-2.5 rounded-lg text-[12.5px] font-semibold flex items-center gap-2 disabled:opacity-45"
              >
                {isCurrentSandboxJob ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>
                  {isOtherSandboxJob
                    ? '其他题目评测中...'
                    : isCurrentSandboxJob && sandboxCancelling
                      ? '正在取消...'
                      : isCurrentSandboxJob
                        ? sandboxJobId
                          ? '取消沙箱评测'
                          : '正在入队...'
                        : '运行沙箱评测'}
                </span>
              </button>
              {sandboxLastRunAt && (
                <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                  上次运行 {sandboxLastRunAt}
                </span>
              )}
            </div>
          </div>

          {/* 4 Role Summary Cards */}
          {sandboxResult && roleCards.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {roleCards.map((card) => (
                <div key={card.key} className="surface border rounded-xl p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold">{card.title}</span>
                    <span
                      className="px-2 py-0.5 rounded font-mono text-[10.5px] font-semibold"
                      style={badgeStyleForStatus(card.status)}
                    >
                      {card.status}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[var(--text-muted)] leading-relaxed break-words">
                    {card.detail}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Explicit Compile Error Panel */}
          {failedCompiles.length > 0 && (
            <div
              className="rounded-xl border p-4 space-y-2.5"
              style={{ background: 'var(--danger-soft)', borderColor: 'var(--danger)' }}
            >
              <div className="text-[12px] font-semibold" style={{ color: 'var(--danger)' }}>
                编译失败 ({failedCompiles.length})
              </div>
              {failedCompiles.map((c, idx) => (
                <div key={`${c.kind}-${c.file || idx}`} className="space-y-1">
                  <div className="font-mono text-[11.5px]" style={{ color: 'var(--text-primary)' }}>
                    [{c.kind}] {c.file || 'source'}
                  </div>
                  <pre className="p-2.5 rounded-lg bg-black/30 text-[11px] font-mono text-[var(--text-primary)] overflow-auto max-h-40 whitespace-pre-wrap m-0">
                    {c.stderr || 'compiler failed'}
                  </pre>
                </div>
              ))}
            </div>
          )}

          {/* Case Verdict Matrix */}
          {matrixRows.length > 0 && (
            <div className="surface border rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] font-semibold">用例评测矩阵</span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    点击任意状态胶囊查看详细耗时、内存与反馈
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMatrixFilter('all')}
                    className="px-2 py-0.5 rounded"
                    style={
                      matrixFilter === 'all'
                        ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    全部
                  </button>
                  <button
                    type="button"
                    onClick={() => setMatrixFilter('non-ac')}
                    className="px-2 py-0.5 rounded"
                    style={
                      matrixFilter === 'non-ac'
                        ? { background: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    仅非 AC
                  </button>
                </div>
              </div>

              <div className="overflow-auto max-h-[360px]">
                <table className="w-full text-left text-[12px]">
                  <thead className="sticky top-0 elevated border-b border-[var(--border-subtle)] font-mono text-[11px] text-[var(--text-muted)] z-10">
                    <tr>
                      <th className="px-4 py-2">Case</th>
                      {matrixPrograms.map((prog) => (
                        <th key={prog} className="px-3 py-2">
                          {prog}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {matrixRows.map((row) => (
                      <tr key={row.caseName}>
                        <td className="px-4 py-2 font-mono">
                          <div>{row.caseName}</div>
                          {row.groups.length > 0 && (
                            <div className="text-[10px] text-[var(--accent)]">
                              {row.groups.join(', ')}
                            </div>
                          )}
                        </td>
                        {matrixPrograms.map((prog) => {
                          const cell = row.results[prog];
                          if (!cell) {
                            return (
                              <td key={prog} className="px-3 py-2 text-[var(--text-muted)]">
                                -
                              </td>
                            );
                          }
                          const isSelected =
                            selectedCell?.case === cell.case &&
                            selectedCell?.program === cell.program;
                          const hasTranscript = sandboxTranscriptMap.has(
                            `${cell.program}::${cell.case}`
                          );
                          return (
                            <td key={prog} className="px-3 py-2">
                              <button
                                type="button"
                                onClick={() => setSelectedCell(cell)}
                                className="px-2 py-0.5 rounded font-mono text-[11px] tabular-nums transition-transform hover:scale-105 inline-flex items-center gap-1"
                                style={{
                                  ...badgeStyleForStatus(cell.status),
                                  outline: isSelected ? '2px solid var(--accent)' : undefined,
                                  outlineOffset: isSelected ? '1px' : undefined,
                                }}
                              >
                                <span>
                                  {cell.status} {Number(cell.time ?? 0).toFixed(3)}s
                                </span>
                                {hasTranscript && (
                                  <span
                                    title="含交互/通信 Transcript"
                                    className="px-1 rounded text-[9px] bg-black/20"
                                  >
                                    TX
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {selectedCell && (
                <div className="px-4 py-3 border-t border-[var(--border-subtle)] elevated space-y-3 text-[12px]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5 font-mono">
                      <span
                        className="px-2 py-0.5 rounded font-semibold"
                        style={badgeStyleForStatus(selectedCell.status)}
                      >
                        {selectedCell.status}
                      </span>
                      <span>
                        {selectedCell.program} @ {selectedCell.case}
                      </span>
                      <span className="text-[var(--text-muted)] tabular-nums">
                        {Number(selectedCell.time ?? 0).toFixed(3)}s
                        {selectedCell.memory != null
                          ? ` · ${Number(selectedCell.memory).toFixed(1)} MiB`
                          : ''}
                        {selectedCell.passes_executed != null
                          ? ` · ${selectedCell.passes_executed} passes`
                          : ''}
                      </span>
                    </div>
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      消息：<code className="font-mono text-[var(--text-primary)]">{selectedCell.message || '-'}</code>
                    </div>
                  </div>
                  {selectedCellTranscript && (
                    <TranscriptViewer
                      transcript={selectedCellTranscript}
                      title={`${selectedCell.program} @ ${selectedCell.case}`}
                      compact
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {/* Expectations + Isolated Submission */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Expectations */}
            {expectationRows.length > 0 && (
              <div className="surface border rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
                  <span className="text-[12px] font-semibold">宿命断言 (Expectations)</span>
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    {expectationRows.length} programs
                  </span>
                </div>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {expectationRows.map((exp) => {
                    const hit =
                      exp.first_forbidden || exp.first_expected_match || exp.first_non_ac || null;
                    return (
                      <div
                        key={exp.program}
                        className="px-4 py-2.5 flex items-center justify-between gap-2 text-[12px]"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-medium">{exp.program}</div>
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                            status {(exp.expected_statuses || []).join('/')} · forbid{' '}
                            {(exp.forbidden_statuses || []).join('/') || '-'} ·{' '}
                            <span className="text-[var(--accent)]">
                              {exp.groups?.length ? exp.groups.join(', ') : 'all cases'}
                            </span>
                          </div>
                          {hit && (
                            <div className="text-[11px] font-mono text-[var(--text-secondary)] mt-0.5">
                              {hit.case} → {hit.status}
                            </div>
                          )}
                        </div>
                        <span
                          className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold shrink-0"
                          style={badgeStyleForStatus(exp.ok ? 'PASS' : 'FAIL')}
                        >
                          {exp.ok ? 'PASS' : 'FAIL'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Isolated Quick Submission */}
            {sandboxInfo.runnable && (
              <div
                className={`surface border rounded-xl p-4 space-y-3 ${
                  expectationRows.length === 0 ? 'lg:col-span-2' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] font-semibold">临时提交评测</span>
                    <span
                      className="px-1.5 py-0.5 rounded font-mono text-[10px]"
                      style={{ background: 'var(--success-soft)', color: 'var(--success)' }}
                    >
                      isolated
                    </span>
                    {submissionLastRunAt && (
                      <span className="text-[10.5px] font-mono text-[var(--text-muted)]">
                        {submissionLastRunAt}
                      </span>
                    )}
                  </div>
                  <div className="inline-flex rounded p-0.5 bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSubMode('paste')}
                      className="px-2 py-0.5 rounded"
                      style={
                        subMode === 'paste'
                          ? { background: 'var(--bg-surface)', color: 'var(--accent)', fontWeight: 600 }
                          : { color: 'var(--text-muted)' }
                      }
                    >
                      粘贴代码
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubMode('upload')}
                      className="px-2 py-0.5 rounded"
                      style={
                        subMode === 'upload'
                          ? { background: 'var(--bg-surface)', color: 'var(--accent)', fontWeight: 600 }
                          : { color: 'var(--text-muted)' }
                      }
                    >
                      上传 .cpp
                    </button>
                  </div>
                </div>

                {subMode === 'paste' ? (
                  <textarea
                    rows={6}
                    value={pasteCode}
                    onChange={(e) => setPasteCode(e.target.value)}
                    placeholder="直接粘贴 UTF-8 C++ 源码，前端会自动打包为 submission.cpp 隔离评测..."
                    className="input-field w-full rounded-lg p-2.5 font-mono text-[11.5px] leading-relaxed"
                  />
                ) : (
                  <label className="flex flex-col items-center justify-center py-7 px-4 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-input)] cursor-pointer hover:border-[var(--accent)] transition-colors">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".cpp,text/x-c++src"
                      className="hidden"
                      onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                    />
                    <UploadCloud className="w-6 h-6 text-[var(--accent)] mb-1.5" />
                    <span className="text-[12px] font-medium">
                      {uploadFile ? uploadFile.name : '点击选择单个 UTF-8 .cpp 文件（最大 1 MiB）'}
                    </span>
                    <span className="text-[10.5px] text-[var(--text-muted)] mt-0.5">
                      仅进入 .probhub/submissions/&lt;task-id&gt;，不会覆盖原有 code/
                    </span>
                  </label>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    评测完成后自动清理临时工作区
                  </span>
                  <div className="flex items-center gap-2">
                    {isCurrentSubmissionJob && (
                      <button
                        type="button"
                        onClick={() => void cancelSubmission()}
                        disabled={!submissionJobId}
                        className="btn-secondary px-3 py-1.5 rounded-md text-[12px]"
                        style={{ color: 'var(--danger)' }}
                      >
                        取消
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSubmissionRun}
                      disabled={submissionRunning}
                      className="btn-primary px-3.5 py-1.5 rounded-md text-[12px] font-semibold disabled:opacity-45"
                    >
                      {isOtherSubmissionJob
                        ? '其他题目提交评测中...'
                        : isCurrentSubmissionJob
                          ? '评测中...'
                          : '提交评测'}
                    </button>
                  </div>
                </div>

                {(submissionResult || isCurrentSubmissionJob) && (
                  <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="flex flex-wrap items-center gap-2.5 text-[12px]">
                      <span
                        className="px-2.5 py-0.5 rounded font-mono font-semibold"
                        style={badgeStyleForStatus(submissionVerdict)}
                      >
                        {submissionVerdict}
                      </span>
                      {submissionResult?.submission?.workspace_cleaned && (
                        <span className="text-[11px]" style={{ color: 'var(--success)' }}>
                          临时工作区已清理
                        </span>
                      )}
                      {submissionResult?.submission?.cleanup_error && (
                        <span className="text-[11px]" style={{ color: 'var(--danger)' }}>
                          清理失败：{submissionResult.submission.cleanup_error}
                        </span>
                      )}
                    </div>

                    {submissionCompile && submissionCompile.ok === false && (
                      <pre
                        className="p-3 rounded-lg font-mono text-[11px] overflow-auto max-h-40 whitespace-pre-wrap"
                        style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
                      >
                        {submissionCompile.stderr || '编译失败'}
                      </pre>
                    )}

                    {submissionCases.length > 0 && (
                      <div className="max-h-56 overflow-auto rounded-lg border border-[var(--border-subtle)]">
                        <table className="w-full text-left text-[11px]">
                          <thead className="sticky top-0 elevated text-[var(--text-muted)]">
                            <tr>
                              <th className="px-3 py-1.5">Case</th>
                              <th className="px-3 py-1.5">Verdict</th>
                              <th className="px-3 py-1.5">Time</th>
                              <th className="px-3 py-1.5">Mem</th>
                              <th className="px-3 py-1.5">Message</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-subtle)]">
                            {submissionCases.map((c) => {
                              const hasTx = submissionTranscriptMap.has(c.case);
                              const isSelected = activeSubTranscriptCase === c.case;
                              return (
                                <tr
                                  key={c.case}
                                  onClick={() => hasTx && setSelectedSubCase(c.case)}
                                  className={hasTx ? 'cursor-pointer hover:bg-[var(--bg-hover)]' : ''}
                                  style={isSelected ? { background: 'var(--accent-soft)' } : undefined}
                                >
                                  <td className="px-3 py-1.5 font-mono">
                                    <span>{c.case}</span>
                                    {hasTx && (
                                      <span className="ml-1.5 px-1 rounded text-[9px] bg-[var(--accent-soft)] text-[var(--accent)]">
                                        TX
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-3 py-1.5">
                                    <span
                                      className="px-1.5 py-0.5 rounded font-mono"
                                      style={badgeStyleForStatus(c.status)}
                                    >
                                      {c.status}
                                    </span>
                                  </td>
                                  <td className="px-3 py-1.5 font-mono tabular-nums">
                                    {Number(c.time ?? 0).toFixed(3)}s
                                  </td>
                                  <td className="px-3 py-1.5 font-mono tabular-nums">
                                    {c.memory == null ? '-' : `${Number(c.memory).toFixed(1)} MiB`}
                                  </td>
                                  <td className="px-3 py-1.5 text-[var(--text-muted)]">
                                    {c.message || '-'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {activeSubTranscript && activeSubTranscriptCase && (
                      <TranscriptViewer
                        transcript={activeSubTranscript}
                        title={`临时提交 · ${activeSubTranscriptCase}`}
                        compact
                      />
                    )}

                    {submissionLogs && (
                      <div
                        className="rounded-lg overflow-hidden border border-[var(--border-subtle)]"
                        style={{ background: 'var(--terminal-bg)' }}
                      >
                        <button
                          type="button"
                          onClick={() => setSubLogOpen((o) => !o)}
                          className="w-full px-3 py-1.5 flex justify-between text-[11px] font-mono text-[#a1a7b3]"
                        >
                          <span>提交日志</span>
                          <span>{subLogOpen ? '收起' : '展开'}</span>
                        </button>
                        {subLogOpen && (
                          <pre className="px-3 pb-3 max-h-48 overflow-auto text-[11px] font-mono text-[#d1d5db] whitespace-pre-wrap m-0">
                            {submissionLogs}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Collapsible Raw Sandbox Logs */}
          <div
            className="rounded-xl overflow-hidden border border-[var(--border-subtle)]"
            style={{ background: 'var(--terminal-bg)' }}
          >
            <button
              type="button"
              onClick={() => setSandboxLogOpen((o) => !o)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-[11.5px] font-mono text-[#a1a7b3]"
            >
              <span>原始沙箱日志 (stdout / stderr)</span>
              <span>{sandboxLogOpen ? '收起' : '展开'}</span>
            </button>
            {sandboxLogOpen && (
              <pre className="px-4 pb-3.5 max-h-72 overflow-auto text-[11.5px] font-mono text-[#d1d5db] whitespace-pre-wrap m-0">
                {sandboxLogs || '暂无日志。'}
              </pre>
            )}
          </div>
        </>
      )}
    </div>
  );
}
