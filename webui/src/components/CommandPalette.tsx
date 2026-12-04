import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { problemLetter } from '../utils/format';

interface CommandItem {
  id: string;
  label: string;
  hint: string;
  run: () => void;
}

export function CommandPalette() {
  const {
    cmdOpen,
    setCmdOpen,
    problems,
    selectProblem,
    setActiveView,
    toggleTheme,
    compilePdf,
    distributePdfs,
  } = useWorkspaceStore();

  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cmdOpen) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [cmdOpen]);

  const commands = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'nav-overview',
        label: '前往：比赛概览与封面 (PDF 预览)',
        hint: 'View',
        run: () => setActiveView('overview'),
      },
      {
        id: 'nav-health',
        label: '前往：全卷交付与健康总览',
        hint: 'View',
        run: () => setActiveView('contest-health'),
      },
      {
        id: 'act-compile',
        label: '执行：编译全卷 PDF 预览',
        hint: 'Action',
        run: () => void compilePdf(),
      },
      {
        id: 'act-distribute',
        label: '执行：正式分发 PDF 与压缩包',
        hint: 'Action',
        run: () => void distributePdfs(),
      },
      {
        id: 'act-theme',
        label: '切换：浅色 / 深色主题',
        hint: 'Theme',
        run: () => toggleTheme(),
      },
    ];

    problems.forEach((p, idx) => {
      base.push({
        id: `prob-${idx}`,
        label: `题目 ${problemLetter(idx)} · ${p.problem?.display_name || p._id || '未命名'}`,
        hint: 'Problem',
        run: () => selectProblem(idx),
      });
    });

    return base;
  }, [problems, setActiveView, compilePdf, distributePdfs, toggleTheme, selectProblem]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(q));
  }, [commands, query]);

  const clampedIdx = filtered.length > 0 ? Math.min(activeIdx, filtered.length - 1) : 0;

  useEffect(() => {
    if (!cmdOpen) return;
    const onNavKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' && filtered.length > 0) {
        e.preventDefault();
        setActiveIdx((i) => (i + 1) % filtered.length);
      } else if (e.key === 'ArrowUp' && filtered.length > 0) {
        e.preventDefault();
        setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
      } else if (e.key === 'Enter' && filtered.length > 0) {
        e.preventDefault();
        setCmdOpen(false);
        filtered[clampedIdx].run();
      }
    };
    window.addEventListener('keydown', onNavKey);
    return () => window.removeEventListener('keydown', onNavKey);
  }, [cmdOpen, filtered, clampedIdx, setCmdOpen]);

  if (!cmdOpen) return null;

  return (
    <div
      onClick={() => setCmdOpen(false)}
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/60 px-4"
    >
      <div
        role="dialog"
        aria-label="命令面板"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg surface border border-[var(--border-strong)] rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 border-b border-[var(--border-subtle)]">
          <Search className="w-4 h-4 text-[var(--accent)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="跳转到题目、切换视图或执行操作..."
            className="w-full bg-transparent text-[13px] text-[var(--text-primary)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCmdOpen(false)}
            className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]"
          >
            ESC
          </button>
        </div>

        <div role="listbox" className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="px-3 py-5 text-center text-[12px] text-[var(--text-muted)]">
              无匹配命令
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const isActive = idx === clampedIdx;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  data-active={isActive ? 'true' : 'false'}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    setCmdOpen(false);
                    cmd.run();
                  }}
                  className={`w-full px-3 py-2 rounded-lg text-left flex items-center justify-between text-[12.5px] transition-colors ${
                    isActive ? 'font-medium ring-1 ring-[var(--accent)]' : ''
                  }`}
                  style={{
                    background: isActive ? 'var(--accent-soft)' : undefined,
                    color: isActive ? 'var(--accent)' : undefined,
                  }}
                >
                  <span className="truncate">{cmd.label}</span>
                  <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0 ml-2">
                    {cmd.hint}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
