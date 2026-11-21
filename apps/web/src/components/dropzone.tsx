'use client';

import { FileSpreadsheet, UploadCloud, X } from 'lucide-react';
import { useId, useRef, useState, type DragEvent } from 'react';
import { cn } from '@/lib/utils';

const ACCEPT = '.csv,.txt,.tsv,.xlsx';

function size(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Drag-and-drop (or click) file picker with a glowing hover state. */
export function Dropzone({
  file,
  onFile,
}: {
  file: File | null;
  onFile: (f: File | null) => void;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const dropped = e.dataTransfer.files[0];
    if (dropped) onFile(dropped);
  }

  if (file) {
    return (
      <div
        data-testid="selected-file"
        className="animate-pop flex items-center gap-3 rounded-xl border border-accent/40 bg-accent-soft/30 px-4 py-3"
      >
        <FileSpreadsheet className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{file.name}</p>
          <p className="text-xs text-muted">{size(file.size)}</p>
        </div>
        <button
          type="button"
          aria-label="Remove file"
          onClick={() => {
            onFile(null);
            if (input.current) input.current.value = '';
          }}
          className="rounded-md p-1.5 text-muted outline-none hover:bg-surface-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <label
      htmlFor={inputId}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cn(
        'group flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-[border-color,background-color,box-shadow,transform] duration-300',
        over
          ? 'scale-[1.01] border-accent bg-accent-soft/40 shadow-[0_0_60px_-20px_var(--glow)]'
          : 'border-border hover:border-accent/50 hover:bg-surface-raised/40',
      )}
    >
      <span
        className={cn(
          'rounded-full bg-accent-soft p-3 text-accent transition-transform duration-300 group-hover:-translate-y-0.5',
          over && '-translate-y-1 shadow-[0_0_30px_var(--glow)]',
        )}
      >
        <UploadCloud className="h-6 w-6" aria-hidden="true" />
      </span>
      <span className="text-sm font-medium">Drop your broker export here, or browse</span>
      <span className="text-xs text-muted">CSV or Excel (.xlsx), up to 10 MB</span>
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        data-testid="file-input"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
    </label>
  );
}
