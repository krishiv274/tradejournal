'use client';

import type { AccountDto, ColumnMappingInput, ImportPreview } from '@tradejournal/shared';
import { AlertTriangle, CheckCircle2, Sparkles, Wand2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AccountSelect, firstAccountId } from '@/components/account-select';
import { FormError } from '@/components/auth-form';
import { Dropzone } from '@/components/dropzone';
import { Button } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/field';
import { Badge, Card, Skeleton } from '@/components/ui/surface';
import { toast } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api';
import { useImporters, usePreview, useStartImport, type UploadRequest } from '@/lib/import-queries';
import { cn } from '@/lib/utils';
import { ImportResult } from './import-result';

const MAPPING_FIELDS: {
  key: keyof ColumnMappingInput;
  label: string;
  required?: boolean;
  hint?: string;
}[] = [
  { key: 'date', label: 'Date / time', required: true },
  { key: 'time', label: 'Time (if separate)' },
  { key: 'symbol', label: 'Symbol', required: true },
  { key: 'side', label: 'Side (buy/sell)', hint: 'Leave empty if quantity is signed' },
  { key: 'quantity', label: 'Quantity', required: true },
  { key: 'price', label: 'Price (per unit)', hint: 'Or map the order total below' },
  {
    key: 'value',
    label: 'Total value (qty × price)',
    hint: 'Groww-style files: price = value ÷ qty',
  },
  { key: 'status', label: 'Order status', hint: 'Cancelled/rejected rows are skipped' },
  { key: 'fees', label: 'Fees / commission' },
  { key: 'id', label: 'Fill / trade id', hint: 'Prevents duplicates on re-import' },
  { key: 'multiplier', label: 'Multiplier / lot size' },
  { key: 'assetClass', label: 'Asset class' },
];

const isMappingComplete = (m: Partial<ColumnMappingInput>): m is ColumnMappingInput =>
  Boolean(m.date && m.symbol && m.quantity && (m.price || m.value));

/** Headers that hold an order total, not a per-unit price (the Groww "Value" trap). */
const TOTAL_LIKE = /^(value|tradevalue|ordervalue|amount|total|netamount|turnover)$/;
const looksLikeTotal = (header?: string) =>
  Boolean(
    header &&
    TOTAL_LIKE.test(
      header
        .toLowerCase()
        .replace(/\(.*?\)/g, '')
        .replace(/[^a-z0-9]/g, ''),
    ),
  );

type Product = 'AUTO' | 'INTRADAY' | 'DELIVERY';

export function UploadWizard({ accounts }: { accounts: AccountDto[] }) {
  const [accountId, setAccountId] = useState(firstAccountId(accounts));
  const [importer, setImporter] = useState('auto');
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Partial<ColumnMappingInput>>({});
  const [product, setProduct] = useState<Product>('AUTO');
  const [jobId, setJobId] = useState<string | null>(null);
  const { data: importers } = useImporters();
  const preview = usePreview();
  const start = useStartImport();
  const account = accounts.find((a) => a.id === accountId);
  const indian = account?.currency === 'INR';

  const request = (overrides: Partial<UploadRequest> = {}): UploadRequest | null => {
    if (!file || !accountId) return null;
    const effective = overrides.importer ?? importer;
    return {
      file,
      accountId,
      importer: effective,
      mapping: effective === 'generic' && isMappingComplete(mapping) ? mapping : undefined,
      options: indian && product !== 'AUTO' ? { equityProduct: product } : undefined,
      ...overrides,
    };
  };

  // Preview as soon as there's a file (and again when the format or account changes).
  useEffect(() => {
    const r = request();
    if (!r) return;
    preview.mutate(r, {
      onSuccess: (p) => {
        if (p.importer !== 'generic' || isMappingComplete(mapping)) return;
        setMapping(p.suggestedMapping);
        // Headers told us everything: show the parsed fills right away.
        if (isMappingComplete(p.suggestedMapping)) {
          preview.mutate({ ...r, importer: 'generic', mapping: p.suggestedMapping });
        }
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run on these inputs only
  }, [file, accountId, importer, product]);

  const p = preview.data;
  const needsMapping = p?.importer === 'generic';

  function runImport() {
    const r = request({ importer: p?.importer ?? importer });
    if (!r) return;
    start.mutate(r, {
      onSuccess: (job) => {
        setJobId(job.id);
        toast(job.status === 'FAILED' ? 'Import failed — see the report' : 'Import started');
      },
      onError: (err) =>
        toast(err instanceof ApiRequestError ? err.message : 'Import failed', 'error'),
    });
  }

  function reset() {
    setFile(null);
    setJobId(null);
    setMapping({});
    setImporter('auto');
    preview.reset();
  }

  if (jobId) return <ImportResult jobId={jobId} onDone={reset} />;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <Card className="flex h-fit flex-col gap-5 p-6">
        <Field label="Account">
          {(fp) => (
            <AccountSelect {...fp} accounts={accounts} value={accountId} onChange={setAccountId} />
          )}
        </Field>
        <Field
          label="Broker / format"
          hint={
            importers?.find((i) => i.id === importer)?.hint ??
            'We recognise the format from the file’s columns.'
          }
        >
          {(fp) => (
            <Select
              {...fp}
              value={importer}
              onChange={(e) => setImporter(e.target.value)}
              data-testid="importer-select"
            >
              <option value="auto">Auto-detect</option>
              {importers?.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {indian && (
          <Field
            label="Equity product (for charges)"
            hint="Tradebooks don’t say. Auto: bought and sold back the same day = intraday, held overnight = delivery."
          >
            {(fp) => (
              <Select
                {...fp}
                value={product}
                onChange={(e) => setProduct(e.target.value as Product)}
              >
                <option value="AUTO">Auto-detect (recommended)</option>
                <option value="INTRADAY">All intraday (MIS)</option>
                <option value="DELIVERY">All delivery (CNC)</option>
              </Select>
            )}
          </Field>
        )}
        <Dropzone file={file} onFile={setFile} />
      </Card>

      <div className="flex min-w-0 flex-col gap-6">
        {!file && <EmptyPreview />}
        {file && preview.isPending && !p && (
          <Card className="flex flex-col gap-3 p-6">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-32 w-full" />
          </Card>
        )}
        {file && preview.error && (
          <Card className="p-6">
            <FormError
              message={
                preview.error instanceof ApiRequestError
                  ? preview.error.message
                  : 'Could not read the file'
              }
            />
          </Card>
        )}
        {p && file && (
          <>
            <DetectionBanner
              preview={p}
              importerLabel={importers?.find((i) => i.id === p.importer)?.label}
            />
            {needsMapping && (
              <MappingForm
                header={p.header}
                mapping={mapping}
                onChange={setMapping}
                pending={preview.isPending}
                onApply={() => {
                  const r = request({ importer: 'generic' });
                  if (r) preview.mutate(r);
                }}
              />
            )}
            <PreviewTable
              preview={p}
              timeZone={account?.timezone ?? 'UTC'}
              loading={preview.isPending}
            />
            <div className="flex flex-wrap items-center justify-end gap-3">
              {needsMapping && !isMappingComplete(mapping) && (
                <span className="text-sm text-muted">
                  Map date, symbol, quantity and price to continue.
                </span>
              )}
              <Button
                size="lg"
                onClick={runImport}
                loading={start.isPending}
                disabled={p.parsedCount === 0 || (needsMapping && !isMappingComplete(mapping))}
                data-testid="start-import"
              >
                Import {p.parsedCount} fill{p.parsedCount === 1 ? '' : 's'}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function EmptyPreview() {
  return (
    <Card className="flex flex-col items-center gap-3 border-dashed py-16 text-center">
      <span className="rounded-full bg-accent-soft p-3 text-accent shadow-[0_0_30px_var(--glow)]">
        <Sparkles className="h-6 w-6" aria-hidden="true" />
      </span>
      <p className="font-medium">Preview appears here</p>
      <p className="max-w-sm text-sm text-muted">
        Zerodha, Upstox, Angel One, Dhan, MetaTrader 4/5, NinjaTrader, Tradovate, IBKR and
        thinkorswim are recognised automatically. Anything else: map the columns once.
      </p>
    </Card>
  );
}

function DetectionBanner({
  preview: p,
  importerLabel,
}: {
  preview: ImportPreview;
  importerLabel?: string | undefined;
}) {
  const recognised = p.importer !== 'generic';
  return (
    <div
      data-testid="detection"
      className={cn(
        'animate-pop flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 text-sm',
        recognised ? 'border-accent/40 bg-accent-soft/30' : 'border-warning/40 bg-warning/10',
      )}
    >
      {recognised ? (
        <CheckCircle2 className="h-4 w-4 text-accent" aria-hidden="true" />
      ) : (
        <Wand2 className="h-4 w-4 text-warning" aria-hidden="true" />
      )}
      <span className="font-medium">
        {recognised ? `Recognised: ${importerLabel ?? p.importer}` : 'Map your columns'}
      </span>
      <span className="ml-auto flex flex-wrap gap-2">
        <Badge>{p.rowCount} rows</Badge>
        <Badge tone="profit">{p.parsedCount} ready</Badge>
        {p.skipped > 0 && <Badge>{p.skipped} skipped</Badge>}
        {p.errorCount > 0 && <Badge tone="loss">{p.errorCount} with problems</Badge>}
      </span>
    </div>
  );
}

function MappingForm({
  header,
  mapping,
  onChange,
  onApply,
  pending,
}: {
  header: string[];
  mapping: Partial<ColumnMappingInput>;
  onChange: (m: Partial<ColumnMappingInput>) => void;
  onApply: () => void;
  pending: boolean;
}) {
  return (
    <Card className="animate-pop p-6" data-testid="mapping-form">
      <h3 className="font-semibold">Column mapping</h3>
      <p className="mt-1 text-sm text-muted">We guessed from your headers; check and adjust.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {MAPPING_FIELDS.map((f) => (
          <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} hint={f.hint}>
            {(fp) => (
              <Select
                {...fp}
                value={mapping[f.key] ?? ''}
                onChange={(e) => onChange({ ...mapping, [f.key]: e.target.value || undefined })}
              >
                <option value="">{f.required ? 'Choose a column' : '— none —'}</option>
                {header.map((h, i) => (
                  <option key={`${h}-${i}`} value={h}>
                    {h || `Column ${i + 1}`}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ))}
      </div>
      {looksLikeTotal(mapping.price) && (
        <p
          role="alert"
          data-testid="total-as-price"
          className="animate-pop mt-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span>
            “{mapping.price}” looks like an order <strong>total</strong>, not a per-unit price.
            Using it as the price multiplies P&amp;L by the quantity. Map it as{' '}
            <button
              type="button"
              className="font-medium text-accent underline-offset-2 hover:underline"
              onClick={() => onChange({ ...mapping, value: mapping.price, price: undefined })}
            >
              Total value
            </button>{' '}
            instead.
          </span>
        </p>
      )}
      <div className="mt-5 flex justify-end">
        <Button
          variant="outline"
          onClick={onApply}
          loading={pending}
          disabled={!isMappingComplete(mapping)}
        >
          Preview with this mapping
        </Button>
      </div>
    </Card>
  );
}

function PreviewTable({
  preview: p,
  timeZone,
  loading,
}: {
  preview: ImportPreview;
  timeZone: string;
  loading: boolean;
}) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
  return (
    <Card className={cn('overflow-hidden p-0 transition-opacity', loading && 'opacity-60')}>
      {p.executions.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-testid="preview-table">
            <thead className="border-b border-border bg-surface-raised/50 text-left text-[11px] tracking-wide text-muted uppercase">
              <tr>
                <th className="px-4 py-2.5 font-medium">Time</th>
                <th className="px-4 py-2.5 font-medium">Symbol</th>
                <th className="px-4 py-2.5 font-medium">Side</th>
                <th className="px-4 py-2.5 text-right font-medium">Qty</th>
                <th className="px-4 py-2.5 text-right font-medium">Price</th>
                <th className="px-4 py-2.5 text-right font-medium">Fees</th>
              </tr>
            </thead>
            <tbody className="stagger">
              {p.executions.map((e) => (
                <tr
                  key={e.externalId}
                  className="border-b border-border/60 last:border-0 hover:bg-surface-raised/40"
                >
                  <td className="px-4 py-2 whitespace-nowrap text-muted">
                    {fmt.format(new Date(e.executedAt))}
                  </td>
                  <td className="px-4 py-2 font-medium">{e.symbol}</td>
                  <td className="px-4 py-2">
                    <Badge tone={e.side === 'BUY' ? 'profit' : 'loss'}>{e.side}</Badge>
                  </td>
                  <td className="tabular px-4 py-2 text-right font-mono">{e.quantity}</td>
                  <td className="tabular px-4 py-2 text-right font-mono">{e.price}</td>
                  <td className="tabular px-4 py-2 text-right font-mono text-muted">{e.fees}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.parsedCount > p.executions.length && (
            <p className="border-t border-border px-4 py-2 text-xs text-muted">
              Showing {p.executions.length} of {p.parsedCount} fills.
            </p>
          )}
        </div>
      )}
      {p.errors.length > 0 && <RowErrors errors={p.errors} total={p.errorCount} />}
      {p.executions.length === 0 && p.errors.length === 0 && (
        <p className="px-4 py-8 text-center text-sm text-muted">No fills found in this file yet.</p>
      )}
    </Card>
  );
}

export function RowErrors({ errors, total }: { errors: ImportPreview['errors']; total: number }) {
  return (
    <div className="border-t border-border bg-loss/5 px-4 py-3" data-testid="row-errors">
      <p className="flex items-center gap-2 text-sm font-medium text-loss">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        {total} row{total === 1 ? '' : 's'} can’t be imported — the rest will be
      </p>
      <ul className="mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto text-sm">
        {errors.map((e, i) => (
          <li key={`${e.line}-${i}`} className="flex gap-3">
            <span className="tabular w-16 shrink-0 font-mono text-xs text-muted">
              {e.line > 0 ? `line ${e.line}` : 'file'}
            </span>
            <span>{e.message}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
