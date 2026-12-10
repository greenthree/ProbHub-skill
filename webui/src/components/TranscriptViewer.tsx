import { AlertTriangle, ChevronDown, ChevronRight, Eye } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type {
  SandboxTranscriptItem,
  TranscriptEntry,
  TranscriptRound,
  TranscriptView,
} from '../types/probhub';
import { badgeStyleForStatus, formatBytes } from '../utils/format';

function visualizeWhitespace(text: string): string {
  return text
    .replace(/\r/g, '␍')
    .replace(/\t/g, '→   ')
    .replace(/ /g, '·')
    .replace(/\n/g, '↵\n');
}

export function normalizeToTranscriptView(
  item: SandboxTranscriptItem | TranscriptView | null | undefined
): TranscriptView | null {
  if (!item) return null;
  if ('rounds' in item && Array.isArray(item.rounds)) {
    return item as TranscriptView;
  }
  const sb = item as SandboxTranscriptItem;
  if (sb.transcript_view && Array.isArray(sb.transcript_view.rounds)) {
    return sb.transcript_view;
  }
  const rawEntries: TranscriptEntry[] = Array.isArray(sb.entries) ? sb.entries : [];
  if (rawEntries.length === 0) return null;

  const grouped = new Map<number, TranscriptEntry[]>();
  for (const entry of rawEntries) {
    const passIdx = typeof entry.pass === 'number' && entry.pass > 0 ? entry.pass : 1;
    const list = grouped.get(passIdx) || [];
    list.push(entry);
    grouped.set(passIdx, list);
  }
  const keys = [...grouped.keys()].sort((a, b) => a - b);
  const status = sb.status || 'AC';
  const rounds: TranscriptRound[] = keys.map((idx, pos) => ({
    index: idx,
    label: keys.length > 1 ? `Pass ${idx}` : 'Interactive Session',
    status: pos === keys.length - 1 ? status : 'AC',
    entries: grouped.get(idx) || [],
  }));
  return {
    mode: sb.judge_type || (keys.length > 1 ? 'multi-pass-interactive' : 'interactive'),
    status,
    timeout_kind: sb.timeout_kind ?? null,
    transcript_bytes: sb.transcript_bytes ?? 0,
    transcript_limit: sb.transcript_limit ?? 65536,
    transcript_truncated: Boolean(sb.truncated),
    rounds,
  };
}

interface TranscriptViewerProps {
  transcript: TranscriptView;
  title?: string;
  headerActions?: ReactNode;
  compact?: boolean;
}

export function TranscriptViewer({
  transcript,
  title,
  headerActions,
  compact = false,
}: TranscriptViewerProps) {
  const [showWhitespace, setShowWhitespace] = useState(false);
  const [expandedRounds, setExpandedRounds] = useState<Record<number, boolean>>({});

  useEffect(() => {
    const next: Record<number, boolean> = {};
    const singleRound = transcript.rounds.length <= 1;
    for (const round of transcript.rounds) {
      next[round.index] = singleRound || round.status !== 'AC';
    }
    setExpandedRounds(next);
  }, [transcript]);

  const toggleRound = (index: number) => {
    setExpandedRounds((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const totalRounds = transcript.rounds.length;
  const lastRoundIndex = totalRounds > 0 ? transcript.rounds[totalRounds - 1].index : -1;

  return (
    <div className="surface border rounded-xl overflow-hidden text-[12px]">
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] elevated flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {title && <span className="font-semibold text-[12px] truncate">{title}</span>}
          <span className="px-1.5 py-0.5 rounded font-mono text-[10.5px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
            {transcript.mode}
          </span>
          <span
            className="px-2 py-0.5 rounded font-mono text-[10.5px] font-semibold"
            style={badgeStyleForStatus(transcript.status)}
          >
            {transcript.status}
          </span>
          {transcript.timeout_kind && (
            <span
              className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold"
              style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}
            >
              timeout: {transcript.timeout_kind}
            </span>
          )}
          <span className="font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
            {formatBytes(transcript.transcript_bytes)}
            {transcript.transcript_limit > 0
              ? ` / ${formatBytes(transcript.transcript_limit)}`
              : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowWhitespace((v) => !v)}
            aria-pressed={showWhitespace}
            className="px-2 py-1 rounded text-[11px] font-mono flex items-center gap-1 border transition-colors"
            style={
              showWhitespace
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
            <Eye className="w-3 h-3" />
            <span>显示 \n/\r/·</span>
          </button>
          {headerActions}
        </div>
      </div>

      {/* Rounds */}
      <div className="divide-y divide-[var(--border-subtle)]">
        {transcript.rounds.length === 0 ? (
          <div className="px-4 py-6 text-center text-[11.5px] text-[var(--text-muted)]">
            暂无双向交互记录。
          </div>
        ) : (
          transcript.rounds.map((round) => {
            const isOpen = Boolean(expandedRounds[round.index]);
            const isLastRound = round.index === lastRoundIndex;
            return (
              <div key={round.index}>
                <button
                  type="button"
                  onClick={() => toggleRound(round.index)}
                  className="w-full px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span className="font-mono font-semibold text-[11.5px]">{round.label}</span>
                    <span
                      className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold"
                      style={badgeStyleForStatus(round.status)}
                    >
                      {round.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                    {typeof round.duration_ms === 'number' && <span>{round.duration_ms} ms</span>}
                    {typeof round.bytes_in === 'number' && (
                      <span>← {formatBytes(round.bytes_in)}</span>
                    )}
                    {typeof round.bytes_out === 'number' && (
                      <span>→ {formatBytes(round.bytes_out)}</span>
                    )}
                    <span>{round.entries.length} 条</span>
                  </div>
                </button>

                {isOpen && (
                  <div
                    className={`px-3.5 pb-3 pt-1 space-y-2 ${
                      compact ? 'max-h-64' : 'max-h-96'
                    } overflow-y-auto`}
                  >
                    <div className="grid grid-cols-2 gap-2 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] pb-1 border-b border-[var(--border-subtle)]">
                      <div>← Interactor / Driver → Solution</div>
                      <div className="text-right">Solution → Interactor / Driver →</div>
                    </div>

                    {round.entries.length === 0 ? (
                      <div className="py-3 text-center text-[11px] text-[var(--text-muted)]">
                        本轮无已捕获字节
                      </div>
                    ) : (
                      round.entries.map((entry, idx) => {
                        const isFromJudge = entry.direction === 'interactor_to_solution';
                        const rendered = showWhitespace
                          ? visualizeWhitespace(entry.data)
                          : entry.data;
                        return (
                          <div
                            key={`${round.index}-${idx}`}
                            className={`flex ${isFromJudge ? 'justify-start' : 'justify-end'}`}
                          >
                            <div
                              className="max-w-[84%] rounded-lg border px-2.5 py-1.5 space-y-0.5"
                              style={
                                isFromJudge
                                  ? {
                                      background: 'var(--accent-soft)',
                                      borderColor: 'var(--border-strong)',
                                    }
                                  : {
                                      background: 'var(--bg-elevated)',
                                      borderColor: 'var(--border-subtle)',
                                    }
                              }
                            >
                              <div
                                className={`text-[9.5px] font-mono ${
                                  isFromJudge
                                    ? 'text-[var(--accent)]'
                                    : 'text-[var(--text-muted)] text-right'
                                }`}
                              >
                                {isFromJudge ? '← Judge / Interactor' : 'Solution →'}
                              </div>
                              <pre className="m-0 font-mono text-[11px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-all">
                                {rendered}
                              </pre>
                            </div>
                          </div>
                        );
                      })
                    )}

                    {/* Exception Breakpoint Divider */}
                    {isLastRound && transcript.timeout_kind === 'idle' && (
                      <div
                        className="mt-2 rounded-lg border border-dashed px-3 py-2 flex items-center gap-2 text-[11.5px] font-medium"
                        style={{
                          background: 'var(--warning-soft)',
                          borderColor: 'var(--warning)',
                          color: 'var(--warning)',
                        }}
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>空闲超时（疑似未 flush 或双方互相等待死锁）</span>
                      </div>
                    )}
                    {isLastRound && transcript.timeout_kind === 'total' && (
                      <div
                        className="mt-2 rounded-lg border border-dashed px-3 py-2 flex items-center gap-2 text-[11.5px] font-medium"
                        style={{
                          background: 'var(--danger-soft)',
                          borderColor: 'var(--danger)',
                          color: 'var(--danger)',
                        }}
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>总时间超限（total timeout）</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Truncation Footer */}
      {transcript.transcript_truncated && (
        <div
          className="px-3.5 py-2 border-t border-[var(--border-subtle)] text-[11px] font-mono flex items-center gap-2"
          style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            已记录 {transcript.transcript_bytes} / {transcript.transcript_limit}{' '}
            bytes，后续内容已按预算截断
          </span>
        </div>
      )}
    </div>
  );
}
