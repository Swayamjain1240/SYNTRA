// Background job worker loop logic (CORE-07).
// Leases, bounded retries with backoff, dead-letter handling and safe error codes.

export class JobError extends Error {
  constructor(code, { retryable = true } = {}) {
    super(code);
    this.code = code;
    this.retryable = retryable;
  }
}

const CODE_RE = /^[a-z][a-z0-9_]{1,60}$/;

export function safeErrorCode(err, fallback = 'job_failed') {
  if (err && typeof err.code === 'string' && CODE_RE.test(err.code)) return err.code;
  return fallback;
}

export function computeDelayMs(attempts, { baseDelayMs = 1000, maxDelayMs = 60000 } = {}) {
  const delay = baseDelayMs * 2 ** Math.max(0, attempts - 1);
  return Math.min(maxDelayMs, delay);
}

export function createJobWorker({
  store,
  handlers = {},
  queues = ['core'],
  workerId,
  leaseMs = 60000,
  backoff = {},
  onDeadLetter = async () => {},
  logger = console,
}) {
  if (!workerId) throw new Error('workerId is required');

  async function handleDeadLetter(job) {
    try {
      await onDeadLetter(job);
    } catch {
      logger.error('[jobs] dead-letter handler failed');
    }
  }

  async function runOnce() {
    const reaped = await store.reapStale();
    for (const job of reaped) {
      if (job.status === 'dead_letter') await handleDeadLetter(job);
    }

    let job = null;
    for (const queue of queues) {
      job = await store.claimNext({ queue, workerId, leaseMs });
      if (job) break;
    }
    if (!job) return { worked: false, reaped: reaped.length };

    const handler = handlers[job.job_type];
    if (!handler) {
      await store.deadLetter({ jobId: job.id, errorCode: 'unknown_job_type' });
      await handleDeadLetter({ ...job, last_error_code: 'unknown_job_type' });
      return { worked: true, outcome: 'dead_letter', jobId: job.id };
    }

    try {
      await handler(job);
      await store.complete(job.id);
      return { worked: true, outcome: 'succeeded', jobId: job.id };
    } catch (err) {
      const code = safeErrorCode(err);
      const retryable = !(err instanceof JobError) || err.retryable;
      if (!retryable || job.attempts >= job.max_attempts) {
        await store.deadLetter({ jobId: job.id, errorCode: code });
        await handleDeadLetter({ ...job, last_error_code: code });
        return { worked: true, outcome: 'dead_letter', jobId: job.id };
      }
      const delayMs = computeDelayMs(job.attempts, backoff);
      await store.releaseForRetry({ jobId: job.id, errorCode: code, delayMs });
      return { worked: true, outcome: 'retry', jobId: job.id };
    }
  }

  return { runOnce };
}

export function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });
}

export async function runWorkerLoop(worker, { signal, pollIntervalMs = 1000 } = {}) {
  while (!signal?.aborted) {
    const result = await worker.runOnce();
    if (!result.worked) await sleep(pollIntervalMs, signal);
  }
}
