import { ChevronLeft, ChevronRight, FileText, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

interface PdfViewerProps {
  initialPage?: number;
  title?: string;
}

export function PdfViewer({ initialPage = 0, title = '全卷 PDF 预览' }: PdfViewerProps) {
  const { currentSubtitle, pdfPageCount, pdfRefresh, theme, compilePdf, isCompiling } =
    useWorkspaceStore();

  const [page, setPage] = useState(initialPage);
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    setPage(initialPage);
  }, [initialPage]);

  useEffect(() => {
    setPage((prev) => {
      if (pdfPageCount <= 0) return 0;
      return Math.min(Math.max(0, prev), pdfPageCount - 1);
    });
  }, [pdfPageCount]);

  if (!currentSubtitle || pdfPageCount <= 0) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
        <div className="w-12 h-12 rounded-xl elevated border flex items-center justify-center mb-3 text-[var(--text-muted)]">
          <FileText className="w-5 h-5" />
        </div>
        <p className="text-[13px] font-medium text-[var(--text-secondary)]">尚未生成预览 PDF</p>
        <p className="text-[11.5px] text-[var(--text-muted)] mt-1 mb-4">
          点击「编译预览」即可通过 Typst 生成全卷分页预览
        </p>
        <button
          type="button"
          onClick={() => void compilePdf()}
          disabled={isCompiling || !currentSubtitle}
          className="btn-secondary px-3.5 py-1.5 rounded-md text-[12px] font-medium"
        >
          {isCompiling ? '编译中...' : '立即编译预览'}
        </button>
      </div>
    );
  }

  const pageUrl = `/api/pdf-page/${encodeURIComponent(currentSubtitle)}/${page}?t=${pdfRefresh}`;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--bg-canvas)]" data-testid="cover-preview">
      <div className="h-10 shrink-0 surface border-b px-3 flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-[var(--text-secondary)] truncate">
          {title}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page <= 0}
            className="btn-secondary p-1 rounded disabled:opacity-40"
            title="上一页"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <select
            aria-label="选择页码"
            value={page}
            onChange={(e) => setPage(Number(e.target.value))}
            className="input-field rounded px-1.5 py-0.5 text-[11px] font-mono tabular-nums"
          >
            {Array.from({ length: pdfPageCount }, (_, i) => (
              <option key={i} value={i}>
                {i + 1} / {pdfPageCount}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setPage((p) => Math.min(pdfPageCount - 1, p + 1))}
            disabled={page >= pdfPageCount - 1}
            className="btn-secondary p-1 rounded disabled:opacity-40"
            title="下一页"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <span className="text-[var(--border-strong)] mx-0.5">|</span>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(60, z - 10))}
            className="btn-secondary p-1 rounded"
            title="缩小"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] tabular-nums w-9 text-center text-[var(--text-secondary)]">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(150, z + 10))}
            className="btn-secondary p-1 rounded"
            title="放大"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-5 flex justify-center items-start">
        <div
          className="relative rounded-sm overflow-hidden shadow-2xl border border-black/15 bg-white shrink-0"
          style={{ width: `${Math.round((560 * zoom) / 100)}px`, maxWidth: '100%' }}
        >
          <img
            src={pageUrl}
            alt={`PDF 第 ${page + 1} 页`}
            className="w-full h-auto block"
            style={{
              filter: theme === 'light' ? 'none' : 'brightness(0.92) contrast(0.96)',
            }}
          />
          {theme === 'dark' && (
            <div className="absolute inset-0 bg-black/15 pointer-events-none" />
          )}
        </div>
      </div>
    </div>
  );
}
