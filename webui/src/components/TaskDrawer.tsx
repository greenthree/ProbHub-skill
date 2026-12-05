import { Terminal, X } from 'lucide-react';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { badgeStyleForStatus } from '../utils/format';

export function TaskDrawer() {
  const {
    taskDrawerOpen,
    setTaskDrawerOpen,
    actionTasks,
    cancelWorkspaceAction,
    selectProblemById,
  } = useWorkspaceStore();

  if (!taskDrawerOpen) return null;

  return (
    <aside className="fixed lg:static right-0 top-12 bottom-0 w-full max-w-[380px] lg:w-[360px] shrink-0 surface border-l z-30 flex flex-col min-h-0 shadow-2xl">
      <div className="h-11 shrink-0 px-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Terminal className="w-4 h-4 text-[var(--accent)]" />
          <span className="text-[12.5px] font-semibold">后台任务队列</span>
          <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)] tabular-nums">
            {actionTasks.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setTaskDrawerOpen(false)}
          aria-label="关闭任务抽屉"
          className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {actionTasks.length === 0 ? (
          <div className="py-10 text-center text-[12px] text-[var(--text-muted)]">
            暂无后台任务记录
          </div>
        ) : (
          actionTasks.map((task) => {
            const isActive =
              task.status === 'queued' ||
              task.status === 'running' ||
              task.status === 'cancelling';
            return (
              <div
                key={task.jobId}
                className="elevated border rounded-lg p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12px] font-semibold truncate">{task.label}</div>
                    <div className="font-mono text-[10.5px] text-[var(--text-muted)] mt-0.5 tabular-nums">
                      {task.startedAt} · {task.action}
                    </div>
                  </div>
                  <span
                    className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold shrink-0"
                    style={badgeStyleForStatus(task.status)}
                  >
                    {task.status}
                  </span>
                </div>

                {isActive && (
                  <div className="h-1.5 rounded-full shimmer-track">
                    <div className="shimmer-bar" />
                  </div>
                )}

                {task.displayCommand && (
                  <code className="block font-mono text-[10.5px] text-[var(--text-muted)] break-all">
                    {task.displayCommand}
                  </code>
                )}

                {task.logs && (
                  <pre
                    className="rounded p-2 font-mono text-[10.5px] text-[#cfd5df] overflow-x-auto max-h-32 whitespace-pre-wrap m-0"
                    style={{ background: 'var(--terminal-bg)' }}
                  >
                    {task.logs}
                  </pre>
                )}

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  {task.problemId ? (
                    <button
                      type="button"
                      onClick={() => {
                        const targetTab =
                          task.action === 'gen' || task.action === 'stress' || task.action === 'mutation'
                            ? 'coverage'
                            : task.action === 'judge' || task.action === 'sample-check'
                              ? 'sandbox'
                              : 'health';
                        selectProblemById(task.problemId!, targetTab);
                      }}
                      className="text-[11px] text-[var(--accent)] hover:underline"
                    >
                      定位到题目
                    </button>
                  ) : (
                    <span />
                  )}
                  {isActive && (
                    <button
                      type="button"
                      onClick={() => void cancelWorkspaceAction(task.jobId)}
                      disabled={task.status === 'cancelling'}
                      className="btn-danger-outline px-2 py-0.5 rounded text-[11px] font-medium disabled:opacity-50"
                    >
                      {task.status === 'cancelling' ? '取消中...' : '取消任务'}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
