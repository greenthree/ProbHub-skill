export interface DifficultyLevel {
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
}

export const DIFFICULTY_LEVELS: DifficultyLevel[] = [
  { label: 'Very Easy', shortLabel: '签到', color: '#9b7ec4', bg: 'rgba(155,126,196,0.18)' },
  { label: 'Easy', shortLabel: '简单', color: '#5a8ec0', bg: 'rgba(90,142,192,0.18)' },
  { label: 'Easy-Medium', shortLabel: '偏易', color: '#46b97c', bg: 'rgba(70,185,124,0.18)' },
  { label: 'Medium', shortLabel: '中等', color: '#d4a03c', bg: 'rgba(212,160,60,0.18)' },
  { label: 'Medium-Hard', shortLabel: '较难', color: '#e08840', bg: 'rgba(224,136,64,0.18)' },
  { label: 'Hard', shortLabel: '困难', color: '#e5645c', bg: 'rgba(229,100,92,0.18)' },
];

export function problemLetter(index: number): string {
  let value = Number(index) + 1;
  if (!Number.isFinite(value) || value <= 0) return '?';
  let result = '';
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

export function badgeStyleForStatus(status: unknown): { background: string; color: string } {
  if (status === true) {
    return { background: 'var(--success-soft)', color: 'var(--success)' };
  }
  if (status === false) {
    return { background: 'var(--danger-soft)', color: 'var(--danger)' };
  }
  const s = String(status ?? '').toLowerCase();
  if (['ac', 'pass', 'passed', 'ok', 'current', 'sealed', 'ready', 'complete', 'done', 'matched', 'verified', 'not-configured'].includes(s)) {
    return { background: 'var(--success-soft)', color: 'var(--success)' };
  }
  if (['tle', 'ole', 'stale', 'warn', 'warning', 'partial', 'pending', 'draft', 'missing', 'unknown', 'skip', 'queued', 'running'].includes(s)) {
    return { background: 'var(--warning-soft)', color: 'var(--warning)' };
  }
  if (['wa', 'mle', 're', 'ce', 'fail', 'failed', 'error', 'mismatch', 'survived'].includes(s)) {
    return { background: 'var(--danger-soft)', color: 'var(--danger)' };
  }
  return { background: 'var(--bg-elevated)', color: 'var(--text-secondary)' };
}

export function statusLabel(value: unknown): string {
  if (value === true) return '通过';
  if (value === false) return '未通过';
  return value == null || value === '' ? '—' : String(value);
}

export function formatBytes(value: unknown): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '—';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KiB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MiB`;
}

export function formatRatio(value: unknown): string {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return '—';
  const ratio = parsed > 1 ? parsed / 100 : parsed;
  return `${Math.round(Math.max(0, Math.min(1, ratio)) * 100)}%`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    document.body.removeChild(ta);
    return false;
  }
}
