import { mkdir, mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { workerProtocolVersion } from '../lib/jobs.mjs';
import { processRecording } from './recording.mjs';

const { VERBALE_URL, VERBALE_WORKER_SECRET, HUGGINGFACE_TOKEN } = process.env;
if (!VERBALE_URL || !VERBALE_WORKER_SECRET || VERBALE_WORKER_SECRET.length < 32 ||
    !HUGGINGFACE_TOKEN) {
  throw new Error('Missing worker configuration. See worker/.env.example.');
}
const site = new URL(VERBALE_URL);
if (site.protocol !== 'https:' || site.origin + '/' !== site.href) {
  throw new Error('VERBALE_URL must be the HTTPS origin of the Vercel application.');
}
const endpoint = new URL('/api/worker', site);
const transcriptionEndpoint = new URL('/api/worker/transcribe', site);
const root = join(tmpdir(), 'verbale-worker');
await mkdir(root, { recursive: true });
async function purgeWorkingFiles() {
  for (const item of await readdir(root, { withFileTypes: true })) {
    if (!item.isDirectory() || !item.name.startsWith('job-')) continue;
    const path = join(root, item.name);
    const info = await stat(path).catch((error) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (info && Date.now() - info.mtimeMs > 8 * 60 * 60_000) await rm(path, { recursive: true, force: true });
  }
}
let nextPurge = 0;

const shutdown = new AbortController();
process.once('SIGINT', () => shutdown.abort());
process.once('SIGTERM', () => shutdown.abort());

async function request(payload) {
  const response = await fetch(endpoint, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + VERBALE_WORKER_SECRET },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(60_000),
  });
  if (response.status === 401) throw new Error('Worker authorization failed.');
  if (response.status === 409 && payload.action === 'claim') throw new Error('Update the Windows worker before polling for jobs.');
  if (response.status === 409 && ['finish', 'heartbeat'].includes(payload.action)) return {};
  if (!response.ok) throw new Error('Vercel worker endpoint returned ' + response.status);
  return response.json();
}

async function requestTranscription(job, index, audio, signal) {
  const response = await fetch(transcriptionEndpoint, {
    method: 'POST', redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + VERBALE_WORKER_SECRET,
      'Content-Type': 'audio/mpeg',
      'X-Verbale-Job': job.id,
      'X-Verbale-Lease': job.lease,
      'X-Verbale-Chunk': String(index),
    },
    body: audio, signal: AbortSignal.any([signal, AbortSignal.timeout(160_000)]),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Vercel transcription endpoint returned ' + response.status);
  }
  return response.json();
}

console.log('Verbale worker waiting for recordings.');
while (!shutdown.signal.aborted) {
  try {
    if (Date.now() >= nextPurge) {
      await purgeWorkingFiles();
      nextPurge = Date.now() + 15 * 60_000;
    }
    const { job } = await request({ action: 'claim', protocolVersion: workerProtocolVersion });
    if (job?.id) {
      const url = new URL(job.url);
      if (url.protocol !== 'https:' || !url.hostname.endsWith('.amazonaws.com')) throw new Error('Unexpected storage host.');
      const dir = await mkdtemp(join(root, 'job-'));
      const lease = new AbortController();
      let heartbeat;
      function renew() {
        if (heartbeat) return;
        heartbeat = request({ action: 'heartbeat', id: job.id, lease: job.lease })
          .then(({ active }) => { if (!active) lease.abort(); })
          .catch(() => {})
          .finally(() => { heartbeat = undefined; });
      }
      const heartbeatTimer = setInterval(renew, 60_000);
      const signal = AbortSignal.any([shutdown.signal, lease.signal, AbortSignal.timeout(5 * 60 * 60_000)]);
      let result;
      try {
        result = await processRecording(job, dir, signal, requestTranscription);
      } finally {
        clearInterval(heartbeatTimer);
        await heartbeat;
        await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
      }
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const outcome = await request({ action: 'finish', id: job.id, lease: job.lease, result });
          console.log(outcome.accepted ? 'Recording processed.' : 'Recording already closed.');
          break;
        } catch (error) {
          if (attempt === 3) throw error;
          await sleep(2_000 * (attempt + 1));
        }
      }
      continue;
    }
  } catch (error) {
    console.error(error.message);
  }
  await sleep(20_000, undefined, { signal: shutdown.signal }).catch(() => {});
}
