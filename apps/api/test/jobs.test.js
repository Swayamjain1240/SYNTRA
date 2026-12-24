import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createJobWorker,
  JobError,
  safeErrorCode,
  computeDelayMs,
} from '../src/jobs/index.js';

function createFakeStore() {
  let seq = 0;
  const jobs = [];
  return {
    jobs,
    add(partial = {}) {
      const job = {
        id: `job-${++seq}`,
        queue: 'core',
        job_type: 'agent.run',
        status: 'pending',
        attempts: 0,
        max_attempts: 3,
        payload: {},
        last_error_code: null,
        lease_owner: null,
        lease_expires_at: null,
        ...partial,
      };
      jobs.push(job);
      return job;
    },
    async enqueue({ queue = 'core', jobType, payload = {}, maxAttempts = 3 }) {
      return this.add({ queue, job_type: jobType, payload, max_attempts: maxAttempts });
    },
    async claimNext({ queue, workerId }) {
      const job = jobs.find((j) => j.queue === queue && j.status === 'pending');
      if (!job) return null;
      job.status = 'running';
      job.attempts += 1;
      job.lease_owner = workerId;
      job.last_error_code = null;
      return { ...job };
    },
    async complete(jobId) {
      jobs.find((j) => j.id === jobId).status = 'succeeded';
    },
    async releaseForRetry({ jobId, errorCode, delayMs }) {
      Object.assign(jobs.find((j) => j.id === jobId), {
        status: 'pending',
        last_error_code: errorCode,
        delayMs,
      });
    },
    async deadLetter({ jobId, errorCode }) {
      Object.assign(jobs.find((j) => j.id === jobId), {
        status: 'dead_letter',
        last_error_code: errorCode,
      });
    },
    async reapStale() {
      const out = [];
      for (const job of jobs) {
        if (job.status === 'running' && job.stale) {
          if (job.attempts >= job.max_attempts) {
            job.status = 'dead_letter';
            job.last_error_code = 'lease_expired';
            out.push({ ...job });
          } else {
            job.status = 'pending';
            job.last_error_code = 'lease_expired';
            out.push({ ...job });
          }
        }
      }
      return out;
    },
  };
}

test('worker completes a job and routes by queue', async () => {
  const store = createFakeStore();
  store.add({ queue: 'genesis', job_type: 'agent.run' });
  const worker = createJobWorker({
    store,
    queues: ['aegis'],
    workerId: 'w1',
    handlers: { 'agent.run': async () => {} },
  });
  assert.equal((await worker.runOnce()).worked, false);
  assert.equal(store.jobs[0].status, 'pending');

  const aegisWorker = createJobWorker({
    store,
    queues: ['aegis', 'genesis'],
    workerId: 'w2',
    handlers: { 'agent.run': async () => {} },
  });
  const result = await aegisWorker.runOnce();
  assert.equal(result.outcome, 'succeeded');
  assert.equal(store.jobs[0].status, 'succeeded');
  assert.equal(store.jobs[0].attempts, 1);
});

test('retryable failure retries with exponential backoff then succeeds', async () => {
  const store = createFakeStore();
  store.add({ max_attempts: 3 });
  let calls = 0;
  const worker = createJobWorker({
    store,
    workerId: 'w1',
    backoff: { baseDelayMs: 1000, maxDelayMs: 60000 },
    handlers: {
      'agent.run': async () => {
        calls += 1;
        if (calls < 3) throw new JobError('runtime_unavailable', { retryable: true });
      },
    },
  });
  assert.equal((await worker.runOnce()).outcome, 'retry');
  assert.equal(store.jobs[0].delayMs, 1000);
  assert.equal(store.jobs[0].attempts, 1);
  assert.equal((await worker.runOnce()).outcome, 'retry');
  assert.equal(store.jobs[0].delayMs, 2000);
  assert.equal((await worker.runOnce()).outcome, 'succeeded');
  assert.equal(store.jobs[0].status, 'succeeded');
  assert.equal(store.jobs[0].attempts, 3);
});

test('exhausted attempts and non-retryable errors go to dead-letter', async () => {
  const store = createFakeStore();
  store.add({ max_attempts: 2 });
  store.add({ max_attempts: 3 });
  const deadLetters = [];
  let calls = 0;
  const worker = createJobWorker({
    store,
    workerId: 'w1',
    onDeadLetter: async (job) => deadLetters.push(job),
    handlers: {
      'agent.run': async (job) => {
        calls += 1;
        if (job.id === 'job-1') throw new JobError('runtime_error', { retryable: true });
        throw new JobError('invalid_agent_result', { retryable: false });
      },
    },
  });
  await worker.runOnce();
  assert.equal(store.jobs[0].status, 'pending');
  await worker.runOnce();
  assert.equal(store.jobs[0].status, 'dead_letter');
  assert.equal(store.jobs[0].last_error_code, 'runtime_error');
  await worker.runOnce();
  assert.equal(store.jobs[1].status, 'dead_letter');
  assert.equal(store.jobs[1].last_error_code, 'invalid_agent_result');
  assert.equal(store.jobs[1].attempts, 1, 'non-retryable error must not retry');
  assert.equal(deadLetters.length, 2);
  assert.equal(calls, 3);
});

test('unknown job type is dead-lettered and stale leases are reconciled', async () => {
  const store = createFakeStore();
  store.add({ job_type: 'unknown.job' });
  const deadLetters = [];
  const worker = createJobWorker({
    store,
    workerId: 'w1',
    onDeadLetter: async (job) => deadLetters.push(job),
    handlers: {},
  });
  const first = await worker.runOnce();
  assert.equal(first.outcome, 'dead_letter');
  assert.equal(store.jobs[0].last_error_code, 'unknown_job_type');

  store.add({ status: 'running', stale: true, attempts: 1, max_attempts: 3 });
  store.add({ status: 'running', stale: true, attempts: 3, max_attempts: 3 });
  const handled = [];
  const reaper = createJobWorker({
    store,
    workerId: 'w2',
    onDeadLetter: async (job) => handled.push(job),
    handlers: { 'agent.run': async (job) => handled.push(job) },
    queues: ['none'],
  });
  const result = await reaper.runOnce();
  assert.equal(result.reaped, 2);
  assert.equal(store.jobs[1].status, 'pending');
  assert.equal(store.jobs[1].last_error_code, 'lease_expired');
  assert.equal(store.jobs[2].status, 'dead_letter');
  assert.ok(handled.some((j) => j.status === 'dead_letter' && j.last_error_code === 'lease_expired'));
});

test('safe error codes and backoff stay bounded', () => {
  assert.equal(safeErrorCode({ code: 'runtime_timeout' }), 'runtime_timeout');
  assert.equal(safeErrorCode({ code: 'postgresql://secret' }), 'job_failed');
  assert.equal(safeErrorCode(new Error('boom')), 'job_failed');
  assert.equal(computeDelayMs(1), 1000);
  assert.equal(computeDelayMs(2), 2000);
  assert.equal(computeDelayMs(10, { baseDelayMs: 1000, maxDelayMs: 5000 }), 5000);
});
