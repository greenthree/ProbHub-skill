import {
  AlertTriangle,
  ChevronDown,
  FileText,
  Moon,
  PackageCheck,
  PanelLeft,
  Search,
  Sun,
  Terminal,
} from 'lucide-react';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

export function TopBar() {
  const {
    theme,
    toggleTheme,
    sidebarOpen,
    setSidebarOpen,
    mobileSidebarOpen,
    setMobileSidebarOpen,
    setCmdOpen,
    subtitles,
    currentSubtitle,
    switchSubtitle,
    saveStatus,
    saveNow,
    reloadCurrentSubtitle,
    isCompiling,
    isDistributing,
    compilePdf,
    distributePdfs,
    sandboxRunning,
    submissionRunning,
    sandboxJobProblemId,
    submissionJobProblemId,
    selectProblemById,
    setActiveView,
    setProblemTab,
    taskDrawerOpen,
    setTaskDrawerOpen,
    actionTasks,
  } = useWorkspaceStore();

  const handleToggleSidebar = () => {
    if (window.innerWidth >= 1024) {
      setSidebarOpen(!sidebarOpen);
    } else {
      setMobileSidebarOpen(!mobileSidebarOpen);
    }
  };

  const activeJobLabel = sandboxRunning
    ? '沙箱评测运行中...'
    : submissionRunning
      ? '临时提交评测中...'
      : isCompiling
        ? 'Typst 编译中...'
        : isDistributing
          ? '正式分发中...'
          : '';

  return (
    <header className="h-12 shrink-0 surface border-b px-3 flex items-center justify-between gap-2 z-30">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={handleToggleSidebar}
          title="折叠/展开侧栏"
          className="p-1.5 rounded-md hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        {/* Unified ProbHub Brand Logo */}
        <div className="flex items-center select-none shrink-0">
          <img
            src="/webui/assets/logo.svg"
            alt="ProbHub"
            className="h-7 w-auto block"
          />
        </div>

        <span className="text-[var(--border-strong)] hidden sm:inline">/</span>

        {/* Subtitle / Collection Switcher */}
        {subtitles.length > 0 ? (
          <div className="relative flex items-center">
            <select
              aria-label="当前排版集"
              value={currentSubtitle}
              onChange={(e) => void switchSubtitle(e.target.value)}
              className="input-field rounded-md pl-2.5 pr-7 py-1 text-[12px] font-medium cursor-pointer appearance-none"
            >
              {subtitles.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] absolute right-2 pointer-events-none" />
          </div>
        ) : (
          <span
            className="text-[11.5px] font-mono px-2 py-0.5 rounded"
            style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            未检测到排版集
          </span>
        )}

        {/* Save / Conflict Status Pill */}
        {saveStatus === 'conflict' ? (
          <button
            type="button"
            onClick={() => void reloadCurrentSubtitle()}
            className="hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium"
            style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
            title="点击重新加载磁盘最新数据"
          >
            <AlertTriangle className="w-3 h-3" />
            <span>409 修订冲突 · 点击刷新</span>
          </button>
        ) : saveStatus === 'error' ? (
          <button
            type="button"
            onClick={() => void saveNow()}
            className="hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium"
            style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            <span>⚠ 保存失败 · 点击重试</span>
          </button>
        ) : saveStatus === 'saving' ? (
          <span
            className="hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium"
            style={{ background: 'var(--warning-soft)', color: 'var(--warning)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
            <span>保存中...</span>
          </span>
        ) : (
          <span
            className="hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium"
            style={{ background: 'var(--success-soft)', color: 'var(--success)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            <span>{saveStatus === 'saved' ? '已保存' : '就绪'}</span>
          </span>
        )}

        {/* Live Background Job Indicator */}
        {activeJobLabel && (
          <button
            type="button"
            onClick={() => {
              const targetId = submissionRunning ? submissionJobProblemId : sandboxJobProblemId;
              if (sandboxRunning || submissionRunning) {
                if (targetId) {
                  selectProblemById(targetId, 'sandbox');
                } else {
                  setActiveView('problem');
                  setProblemTab('sandbox');
                }
              }
            }}
            className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono font-medium"
            style={{ background: 'var(--info-soft)', color: 'var(--info)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
            <span>{activeJobLabel}</span>
          </button>
        )}
      </div>

      {/* Right Action Group */}
      <div className="flex items-center gap-1.5 shrink-0">
        {(() => {
          const runningActions = actionTasks.filter(
            (item) => item.status === 'queued' || item.status === 'running' || item.status === 'cancelling'
          ).length;
          return (
            <button
              type="button"
              onClick={() => setTaskDrawerOpen(!taskDrawerOpen)}
              title="打开/关闭后台任务队列"
              className="btn-secondary px-2.5 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${runningActions > 0 ? 'animate-pulse' : ''}`}
                style={{
                  background: runningActions > 0 ? 'var(--accent)' : 'var(--text-muted)',
                }}
              />
              <Terminal className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span className="hidden sm:inline font-mono text-[11.5px] tabular-nums">
                {runningActions > 0 ? `运行中 ${runningActions}` : `任务 (${actionTasks.length})`}
              </span>
            </button>
          );
        })()}
        <button
          type="button"
          onClick={() => setCmdOpen(true)}
          className="hidden lg:inline-flex items-center gap-2 px-2.5 py-1 rounded-md input-field text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <Search className="w-3.5 h-3.5" />
          <span>命令面板</span>
          <kbd className="font-mono text-[10px] px-1 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
            Ctrl K
          </kbd>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? '切换到明亮模式' : '切换到暗夜模式'}
          title={theme === 'dark' ? '切换到明亮模式' : '切换到护眼暗夜模式'}
          className="btn-secondary px-2.5 py-1.5 rounded-md text-[12px] flex items-center gap-1.5"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-[var(--accent)]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[var(--accent)]" />
          )}
          <span className="hidden sm:inline text-[11.5px]">{theme === 'dark' ? '浅色' : '暗色'}</span>
        </button>

        <button
          type="button"
          onClick={() => void compilePdf()}
          disabled={isCompiling || !currentSubtitle}
          className="btn-secondary px-2.5 py-1.5 rounded-md text-[12px] font-medium flex items-center gap-1.5 disabled:opacity-45"
        >
          <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>{isCompiling ? '编译中...' : '编译预览'}</span>
        </button>

        <button
          type="button"
          onClick={() => void distributePdfs()}
          disabled={isDistributing || !currentSubtitle}
          className="btn-primary px-3 py-1.5 rounded-md text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-45"
        >
          <PackageCheck className="w-3.5 h-3.5" />
          <span>{isDistributing ? '分发中...' : '正式分发'}</span>
        </button>
      </div>
    </header>
  );
}
