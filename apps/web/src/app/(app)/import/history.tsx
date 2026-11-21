'use client';

import type { ImportJobDto } from '@tradejournal/shared';
import { History, RefreshCw, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Badge, Card, Skeleton } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { useImportJobs, useUndoImport } from '@/lib/import-queries';
import { ImportResult } from './import-result';

const STATUS_TONE = {
  PENDING: 'neutral',
  RUNNING: 'accent',
  SUCCEEDED: 'profit',
  FAILED: 'loss',
} as const;

function sourceLabel(job: ImportJobDto) {
  return job.source.startsWith('sync:') ? `${job.source.slice(5)} sync` : job.source;
}

export function ImportHistory() {
  const { data: jobs, isPending } = useImportJobs();
  const undo = useUndoImport();
  const [open, setOpen] = useState<string | null>(null);

  if (isPending) {
    return (
      <Card className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </Card>
    );
  }
  if (!jobs?.length) {
    return (
      <Card className="flex flex-col items-center gap-3 border-dashed py-14 text-center">
        <History className="h-6 w-6 text-accent" aria-hidden="true" />
        <p className="font-medium">No imports yet</p>
        <p className="text-sm text-muted">File imports and broker syncs will be listed here.</p>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0">
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="import-history">
          <thead className="border-b border-border bg-surface-raised/50 text-left text-[11px] tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-2.5 font-medium">When</th>
              <th className="px-4 py-2.5 font-medium">Source</th>
              <th className="px-4 py-2.5 font-medium">Account</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Imported</th>
              <th className="px-4 py-2.5 text-right font-medium">Dupes</th>
              <th className="px-4 py-2.5 text-right font-medium">Problems</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="stagger">
            {jobs.map((j) => (
              <tr
                key={j.id}
                className="border-b border-border/60 last:border-0 hover:bg-surface-raised/40"
              >
                <td className="px-4 py-2.5 whitespace-nowrap text-muted">
                  {new Date(j.createdAt).toLocaleString('en-GB', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </td>
                <td className="px-4 py-2.5">
                  <span className="font-medium capitalize">{sourceLabel(j)}</span>
                  {j.fileName && (
                    <span className="block max-w-56 truncate text-xs text-muted">{j.fileName}</span>
                  )}
                </td>
                <td className="px-4 py-2.5">{j.accountName}</td>
                <td className="px-4 py-2.5">
                  <Badge tone={STATUS_TONE[j.status]}>
                    {j.status === 'RUNNING' && (
                      <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                    )}
                    {j.status.toLowerCase()}
                  </Badge>
                </td>
                <td className="tabular px-4 py-2.5 text-right font-mono">{j.importedCount}</td>
                <td className="tabular px-4 py-2.5 text-right font-mono text-muted">
                  {j.duplicateCount}
                </td>
                <td className="tabular px-4 py-2.5 text-right font-mono">
                  {j.errorCount > 0 || j.error ? (
                    <button
                      type="button"
                      className="text-loss underline-offset-2 hover:underline"
                      onClick={() => setOpen(j.id)}
                    >
                      {j.error ? 'failed' : j.errorCount}
                    </button>
                  ) : (
                    <span className="text-muted">0</span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setOpen(j.id)}>
                      Details
                    </Button>
                    {j.importedCount > 0 && j.status !== 'RUNNING' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Undo import"
                        onClick={() =>
                          undo.mutate(j.id, {
                            onSuccess: () => toast('Import undone — trades rebuilt'),
                          })
                        }
                      >
                        <Undo2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog
        open={open !== null}
        onClose={() => setOpen(null)}
        title="Import details"
        className="sm:max-w-3xl"
      >
        {open && <ImportResult jobId={open} onDone={() => setOpen(null)} />}
      </Dialog>
    </Card>
  );
}
