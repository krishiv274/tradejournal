import { Queue, Worker, type ConnectionOptions } from 'bullmq';

/** Work the API hands to the background. */
export type JobPayload =
  | { kind: 'import'; importJobId: string; file: string /* base64 */ }
  | { kind: 'sync'; connectionId: string }
  | { kind: 'sync-all' };

export type JobHandler = (payload: JobPayload) => Promise<void>;

export interface JobQueue {
  /** Inline queues resolve after the job ran; BullMQ resolves once it is queued. */
  enqueue(payload: JobPayload): Promise<void>;
  close(): Promise<void>;
  readonly mode: 'inline' | 'bullmq';
}

/**
 * Runs jobs in the request (tests; dev without Redis). Errors are swallowed after
 * the handler has recorded them, exactly like a background worker would.
 */
export function createInlineQueue(handler: () => JobHandler): JobQueue {
  return {
    mode: 'inline',
    async enqueue(payload) {
      await handler()(payload).catch(() => undefined);
    },
    async close() {},
  };
}

const QUEUE = 'tradejournal';

/**
 * BullMQ queue + an in-process worker (ADR-021). Imports retry twice with
 * backoff; a repeatable `sync-all` job fans out scheduled broker syncs.
 */
export async function createBullQueue(opts: {
  connection: ConnectionOptions;
  handler: () => JobHandler;
  syncEveryMinutes: number;
  concurrency?: number;
}): Promise<JobQueue> {
  const queue = new Queue<JobPayload>(QUEUE, { connection: opts.connection });
  const worker = new Worker<JobPayload>(QUEUE, (job) => opts.handler()(job.data), {
    connection: opts.connection,
    concurrency: opts.concurrency ?? 2,
  });
  await queue.upsertJobScheduler(
    'broker-sync',
    { every: opts.syncEveryMinutes * 60_000 },
    { name: 'sync-all', data: { kind: 'sync-all' } },
  );
  return {
    mode: 'bullmq',
    async enqueue(payload) {
      await queue.add(payload.kind, payload, {
        attempts: payload.kind === 'import' ? 3 : 1,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: 500,
        removeOnFail: 500,
      });
    },
    async close() {
      await worker.close();
      await queue.close();
    },
  };
}
