'use client';

import { CheckCircle2, Download, Loader2, RotateCcw, Undo2, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { downloadText, errorReportCsv } from '@/lib/csv-export';
import { useImportJob, useUndoImport } from '@/lib/import-queries';
import { cn } from '@/lib/utils';
import { RowErrors } from './upload-wizard';

/** Live status of one import job, with its counts, error report and undo. */
export function ImportResult({ jobId, onDone }: { jobId: string; onDone: () => void }) {
  const { data: job } = useImportJob(jobId);
  const undo = useUndoImport();

  if (!job) {
    return (
      <Card className="flex flex-col gap-3 p-6">
        <Skeleton className="h-6 w-56" />
        <Skeleton className="h-20 w-full" />
      </Card>
    );
  }

  const running = job.status === 'PENDING' || job.status === 'RUNNING';
  const failed = job.status === 'FAILED';
  const stats = [
    { label: 'Imported', value: job.importedCount, tone: 'text-profit' },
    { label: 'Already there', value: job.duplicateCount, tone: 'text-muted' },
    { label: 'Skipped', value: job.skippedCount, tone: 'text-muted' },
    { label: 'Problems', value: job.errorCount, tone: job.errorCount ? 'text-loss' : 'text-muted' },
  ];

  return (
    <Card
      className="animate-pop overflow-hidden p-0"
      data-testid="import-result"
      data-status={job.status}
    >
      <div
        className={cn(
          'flex items-center gap-3 border-b border-border px-6 py-5',
          !running &&
            !failed &&
            'bg-[radial-gradient(120%_140%_at_0%_0%,var(--glow),transparent_60%)]',
        )}
      >
        {running ? (
          <Loader2 className="h-6 w-6 animate-spin text-accent" aria-hidden="true" />
        ) : failed ? (
          <XCircle className="h-6 w-6 text-loss" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="animate-pop h-6 w-6 text-accent" aria-hidden="true" />
        )}
        <div className="min-w-0">
          <p className="font-semibold">
            {running ? 'Importing…' : failed ? 'Import failed' : 'Import complete'}
          </p>
          <p className="truncate text-sm text-muted">
            {job.fileName ?? job.source} → {job.accountName}
          </p>
        </div>
      </div>

      {failed && job.error && <p className="px-6 pt-4 text-sm text-loss">{job.error}</p>}

      <div className="stagger grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="bg-surface px-6 py-4">
            <p className="text-[11px] tracking-wide text-muted uppercase">{s.label}</p>
            <p
              className={cn('tabular mt-1 font-mono text-2xl font-semibold', s.tone)}
              data-testid={`stat-${s.label}`}
            >
              {running ? '—' : s.value}
            </p>
          </div>
        ))}
      </div>

      {job.errors.length > 0 && <RowErrors errors={job.errors} total={job.errorCount} />}

      <div className="flex flex-wrap justify-end gap-2 border-t border-border px-6 py-4">
        {job.errors.length > 0 && (
          <Button
            variant="outline"
            onClick={() =>
              downloadText(`import-problems-${job.id}.csv`, errorReportCsv(job.errors))
            }
          >
            <Download className="h-4 w-4" aria-hidden="true" /> Error report
          </Button>
        )}
        {!running && job.importedCount > 0 && (
          <Button
            variant="ghost"
            loading={undo.isPending}
            onClick={() =>
              undo.mutate(job.id, {
                onSuccess: () => {
                  toast('Import undone');
                  onDone();
                },
              })
            }
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" /> Undo import
          </Button>
        )}
        <Button onClick={onDone} disabled={running}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Import another file
        </Button>
      </div>
    </Card>
  );
}
