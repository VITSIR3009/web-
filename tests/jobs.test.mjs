import assert from 'node:assert/strict';
import test from 'node:test';
import { createJobs } from '../lib/jobs.mjs';
import { alignSpeakers } from '../worker/alignment.mjs';

function memoryStorage() {
  const values = new Map();
  let revision = 0;
  return {
    async read(key) { return structuredClone(values.get(key) ?? null); },
    async write(key, data, { ifMatch, create } = {}) {
      if ((create && values.has(key)) || (ifMatch && values.get(key)?.etag !== ifMatch)) return false;
      values.set(key, { data: structuredClone(data), etag: String(++revision) });
      return true;
    },
    async *list(prefix) { for (const key of values.keys()) if (key.startsWith(prefix)) yield key; },
    async remove(key) { values.delete(key); },
    async discardAudio(key) { values.set(key, { data: null, etag: String(++revision) }); },
    async hasAudio() { return true; },
    async uploadUrl() { return 'https://storage.example/upload'; },
    async downloadUrl() { return 'https://storage.example/download'; },
  };
}

const input = { name: 'reunión.mp3', size: 800, type: 'audio/mpeg', language: 'es' };
const result = { duration: 60, billedSeconds: 60, segments: [{ speaker: 1, text: 'Hola.' }] };

test('only the owner can see a job, which can be claimed once and erased on delivery', async () => {
  const storage = memoryStorage();
  const jobs = createJobs(storage, { dailyLimit: 5 });
  const { id } = await jobs.prepare('owner', input);
  assert.equal(await jobs.get('another', id), null);
  await jobs.submit('owner', id);
  const claims = await Promise.all([jobs.claim(), jobs.claim()]);
  const work = claims.find(Boolean);
  assert.equal(claims.filter(Boolean).length, 1);
  assert.equal(await jobs.finish(work.id, 'wrong-lease', result), false);
  assert.equal(await jobs.finish(work.id, work.lease, result), true);
  assert.deepEqual((await jobs.get('owner', id)).segments, result.segments);
  assert.equal((await storage.read('audio/' + id)).data, null);
  assert.equal(await jobs.acknowledge('another', id), false);
  assert.equal(await jobs.acknowledge('owner', id), true);
  assert.equal(await jobs.get('owner', id), null);
});

test('enforces quota concurrently and removes abandoned jobs', async () => {
  let now = Date.parse('2026-12-04T00:00:00Z');
  const storage = memoryStorage();
  const jobs = createJobs(storage, { dailyLimit: 1, now: () => now });
  const attempts = await Promise.allSettled([jobs.prepare('owner', input), jobs.prepare('owner', input)]);
  const accepted = attempts.find(({ status }) => status === 'fulfilled').value;
  assert.equal(attempts.filter(({ status }) => status === 'fulfilled').length, 1);
  now += 60 * 60 * 1000;
  assert.equal(await jobs.get('owner', accepted.id), null);
  await jobs.cleanup();
  assert.equal(await storage.read('jobs/' + accepted.id + '.json'), null);
});

test('assigns speaker names consistently across chunks without guessing absent overlaps', () => {
  const words = [
    { start: 0, end: 2, text: 'Uno.' },
    { start: 2, end: 3, text: 'Due.' },
    { start: 600, end: 602, text: 'Ancora uno.' },
    { start: 603, end: 605, text: 'Indistinto.' },
  ];
  const turns = [
    { start: 0, end: 2, speaker: 'A' },
    { start: 2, end: 3, speaker: 'B' },
    { start: 600, end: 602, speaker: 'A' },
  ];
  assert.deepEqual(alignSpeakers(words, turns), [
    { speaker: 1, text: 'Uno.' }, { speaker: 2, text: 'Due.' },
    { speaker: 1, text: 'Ancora uno.' }, { speaker: 0, text: 'Indistinto.' },
  ]);
});

test('a stopped worker loses its lease and cannot complete or restart the same job', async () => {
  let now = Date.parse('2026-12-04T00:00:00Z');
  const jobs = createJobs(memoryStorage(), { now: () => now });
  const { id } = await jobs.prepare('owner', input);
  await jobs.submit('owner', id);
  const work = await jobs.claim();
  now += 4 * 60_000;
  assert.equal(await jobs.heartbeat(id, work.lease), true);
  now += 5 * 60_000;
  assert.equal(await jobs.finish(work.id, work.lease, result), false);
  await jobs.cleanup();
  assert.equal((await jobs.get('owner', id)).status, 'failed');
  assert.equal(await jobs.claim(), null);
});

test('a failed audio cleanup remains retryable before publishing the failed job', async () => {
  let now = Date.parse('2026-12-04T00:00:00Z');
  const storage = memoryStorage();
  const discard = storage.discardAudio;
  let shouldFail = true;
  storage.discardAudio = async (key) => {
    if (shouldFail) throw new Error('Temporary S3 error');
    return discard(key);
  };
  const jobs = createJobs(storage, { now: () => now });
  const { id } = await jobs.prepare('owner', input);
  await jobs.submit('owner', id);
  await jobs.claim();
  now += 5 * 60_000;
  await assert.rejects(jobs.cleanup(), /Temporary S3 error/);
  assert.equal((await jobs.get('owner', id)).status, 'failing');
  shouldFail = false;
  await jobs.cleanup();
  assert.equal((await jobs.get('owner', id)).status, 'failed');
  assert.equal((await storage.read('audio/' + id)).data, null);
});

test('reserves each paid OpenRouter chunk once for a worker with an active lease', async () => {
  let now = Date.parse('2026-12-04T00:00:00Z');
  const jobs = createJobs(memoryStorage(), { now: () => now });
  const { id } = await jobs.prepare('owner', input);
  await jobs.submit('owner', id);
  const work = await jobs.claim();
  assert.equal(await jobs.reserveTranscription(id, 'wrong-lease', 0), null);
  assert.equal(await jobs.reserveTranscription(id, work.lease, 12), null);
  const claims = await Promise.all([0, 0].map((index) => jobs.reserveTranscription(id, work.lease, index)));
  assert.deepEqual(claims.filter(Boolean), ['es']);
  assert.equal(await jobs.reserveTranscription(id, work.lease, 11), 'es');
  now += 5 * 60_000;
  assert.equal(await jobs.reserveTranscription(id, work.lease, 1), null);
});

test('rechecks the job after reserving a chunk so a concurrently finished job cannot reach OpenRouter', async () => {
  const storage = memoryStorage();
  const write = storage.write;
  const jobs = createJobs(storage);
  const { id } = await jobs.prepare('owner', input);
  await jobs.submit('owner', id);
  const work = await jobs.claim();
  storage.write = async (key, data, options) => {
    const written = await write(key, data, options);
    if (key.startsWith('quotas/chunks/')) assert.equal(await jobs.finish(id, work.lease, result), true);
    return written;
  };
  assert.equal(await jobs.reserveTranscription(id, work.lease, 0), null);
  assert.equal((await jobs.get('owner', id)).status, 'complete');
});
