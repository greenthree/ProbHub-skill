import { useWorkspaceStore } from '../store/useWorkspaceStore';

export function Toast() {
  const { toast } = useWorkspaceStore();
  if (!toast.show) return null;

  const color =
    toast.type === 'error'
      ? 'var(--danger)'
      : toast.type === 'warning'
        ? 'var(--warning)'
        : 'var(--success)';

  return (
    <div
      role="status"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 max-w-xl px-4 py-2.5 rounded-lg border text-[12.5px] font-medium shadow-xl"
      style={{
        background: 'var(--bg-surface)',
        borderColor: toast.type === 'success' ? 'var(--border-strong)' : color,
      }}
    >
      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
      <span className="leading-relaxed">{toast.msg}</span>
    </div>
  );
}
