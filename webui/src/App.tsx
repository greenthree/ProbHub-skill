import { Copy, Play, X } from 'lucide-react';
import { useEffect } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { Sidebar } from './components/Sidebar';
import { TaskDrawer } from './components/TaskDrawer';
import { Toast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { ContestHealthView } from './features/contest-health/ContestHealthView';
import { OverviewView } from './features/overview/OverviewView';
import { ProblemStudio } from './features/problem/ProblemStudio';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { copyToClipboard } from './utils/format';

export function App() {
  const {
    activeView,
    initApp,
    initError,
    setCmdOpen,
    saveNow,
    showToast,
    distributeRemediation,
    clearDistributeRemediation,
    problems,
    runWorkspaceAction,
  } = useWorkspaceStore();

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(true);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveNow().then((ok) => {
          if (ok) showToast('已保存当前修改', 'success', 2000);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCmdOpen, saveNow, showToast]);

  const remediationCmd = Array.isArray(distributeRemediation?.command)
    ? distributeRemediation.command.join(' ')
    : '';

  return (
    <div className="h-screen overflow-hidden flex flex-col text-[13px]">
      <TopBar />

      {distributeRemediation && (
        <div
          className="shrink-0 border-b px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px]"
          style={{
            background: 'var(--danger-soft)',
            borderColor: 'var(--danger)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-semibold" style={{ color: 'var(--danger)' }}>
              分发受阻：
            </span>
            <span>{distributeRemediation.description || distributeRemediation.action_code}</span>
            {remediationCmd && (
              <code className="font-mono text-[11px] px-2 py-0.5 rounded bg-black/25 text-[var(--accent)] break-all">
                {remediationCmd}
              </code>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {(() => { const candidateId = Array.isArray(distributeRemediation.command) ? distributeRemediation.command[2] : ''; const validTarget = Boolean(candidateId && problems.some((p) => p._id === candidateId)); return Boolean(distributeRemediation.action_code && validTarget); })() && (
              <button
                type="button"
                onClick={() => {
                  const targetProb = distributeRemediation.command?.[2] || null;
                  void runWorkspaceAction({
                    action: 'remediation',
                    label: `${targetProb || '题目'} · 一键修复`,
                    problemId: targetProb,
                    params: { action_code: distributeRemediation.action_code },
                    saveBeforeRun: true,
                  });
                }}
                className="btn-primary px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1"
              >
                <Play className="w-3 h-3" />
                <span>一键执行</span>
              </button>
            )}
            {remediationCmd && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(remediationCmd);
                  showToast(ok ? '已复制修复命令' : '复制失败', ok ? 'success' : 'error');
                }}
                className="btn-secondary px-2 py-1 rounded text-[11px] flex items-center gap-1"
              >
                <Copy className="w-3 h-3" />
                <span>复制命令</span>
              </button>
            )}
            <button
              type="button"
              onClick={clearDistributeRemediation}
              aria-label="关闭修复提示"
              className="p-1 rounded hover:bg-black/15 text-[var(--text-secondary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        <Sidebar />

        <main className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[var(--bg-canvas)]">
          {initError ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div
                className="max-w-lg rounded-xl border p-5 text-[13px] space-y-2"
                style={{
                  background: 'var(--danger-soft)',
                  borderColor: 'var(--danger)',
                  color: 'var(--danger)',
                }}
              >
                <div className="font-semibold">工作区初始化失败</div>
                <div>{initError}</div>
              </div>
            </div>
          ) : (
            <>
              {activeView === 'overview' && <OverviewView />}
              {activeView === 'contest-health' && <ContestHealthView />}
              {activeView === 'problem' && <ProblemStudio />}
            </>
          )}
        </main>
        <TaskDrawer />
      </div>

      <CommandPalette />
      <Toast />
    </div>
  );
}
