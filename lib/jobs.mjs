import { createHash, randomUUID } from 'node:crypto';
import { validateAudioFile } from './transcripts.mjs';

export const languages = Object.freeze({ auto: 'Rilevamento automatico', it: 'Italiano', en: 'Inglese', es: 'Spagnolo' });
export const maxAudioSeconds = 120 * 60;
export const chunkDuration = 10 * 60;
export const maxChunkBytes = 4_000_000;
export const workerProtocolVersion = 2;

const minute = 60_000;
const day = 24 * 60 * minute;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const jobKey = (id) => 'jobs/' + id + '.json';
const audioKey = (id) => 'audio/' + id;
const sameOwner = (data, owner) => data.owner === createHash('sha256').update(owner).digest('hex');

export class JobError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validatedInput(input) {
  const { name, size, type, language } = input ?? {};
  if (typeof name !== 'string' || name.length < 1 || name.length > 180 || /[\x00-\x1f\x7f/\\]/.test(name) ||
      !Number.isSafeInteger(size) || size < 1 || typeof type !== 'string' || !Object.hasOwn(languages, language)) {
    throw new JobError(400, 'Informazioni sul file non valide.');
  }
  const problem = validateAudioFile({ name, size, type });
  if (problem) throw new JobError(400, problem);
  return { name, size, language };
}

function validatedResult(result) {
  if (result?.error) {
    const knownCodes = new Set(['invalid_audio', 'too_long', 'provider_unavailable', 'processing_failed']);
    if (!knownCodes.has(result.error)) throw new JobError(400, 'Esito non valido.');
    return { status: 'failed', error: result.error };
  }
  const { duration, billedSeconds, segments } = result ?? {};
  if (!Number.isFinite(duration) || duration <= 0 || duration > maxAudioSeconds ||
      !Number.isSafeInteger(billedSeconds) || billedSeconds < 0 || billedSeconds > maxAudioSeconds + 30 ||
      !Array.isArray(segments) || segments.length > 12_000 ||
      segments.some((segment) => !segment || !Number.isInteger(segment.speaker) || segment.speaker < 0 ||
        segment.speaker > 12_000 || typeof segment.text !== 'string' || !segment.text.trim() || segment.text.length > 12_000)) {
    throw new JobError(400, 'Esito non valido.');
  }
  return { status: 'complete', duration, billedSeconds, segments: segments.map(({ speaker, text }) => ({ speaker, text })) };
}

export function createJobs(storage, { dailyLimit = 5, now = Date.now } = {}) {
  async function find(id) {
    return typeof id === 'string' && uuidPattern.test(id) ? storage.read(jobKey(id)) : null;
  }

  async function forUser(owner, id) {
    const record = await find(id);
    return record && sameOwner(record.data, owner) && record.data.expires > now() ? record : null;
  }

  async function erase(record) {
    const { id, status } = record.data;
    const key = jobKey(id);
    if (status !== 'deleting' && !await storage.write(
      key, { id, status: 'deleting', expires: 0 }, { ifMatch: record.etag },
    )) return false;
    await storage.discardAudio(audioKey(id));
    await storage.remove(key);
    return true;
  }

  function ownsLease(record, lease) {
    return record?.data.status === 'running' && record.data.lease === lease &&
      record.data.expires > now() && record.data.leaseUntil > now();
  }

  async function reserve(ownerHash) {
    const today = new Date(now()).toISOString().slice(0, 10);
    const key = `quotas/${today}/${ownerHash}.json`;
    for (let attempt = 0; attempt < 8; attempt++) {
      const current = await storage.read(key);
      const uses = current?.data.uses ?? 0;
      if (uses >= dailyLimit) throw new JobError(429, 'Hai raggiunto il limite giornaliero.');
      if (await storage.write(key, { uses: uses + 1 }, current ? { ifMatch: current.etag } : { create: true })) return;
    }
    throw new JobError(503, 'Riprova tra qualche secondo.');
  }

  return {
    async prepare(owner, input) {
      const file = validatedInput(input);
      const ownerHash = createHash('sha256').update(owner).digest('hex');
      await reserve(ownerHash);
      const id = randomUUID();
      await storage.write(jobKey(id), {
        ...file, id, owner: ownerHash, status: 'uploading', expires: now() + 60 * minute,
      }, { create: true });
      const url = await storage.uploadUrl(audioKey(id), file.size);
      return { id, url };
    },

    async submit(owner, id) {
      const record = await forUser(owner, id);
      if (!record) throw new JobError(404, 'Trascrizione scaduta o non disponibile.');
      const { data, etag } = record;
      if (data.status !== 'uploading') return;
      if (!await storage.hasAudio(audioKey(id), data.size)) throw new JobError(409, 'Caricamento non completato.');
      if (!await storage.write(jobKey(id), { ...data, status: 'queued', expires: now() + day }, { ifMatch: etag })) {
        if (!await forUser(owner, id)) throw new JobError(404, 'Trascrizione scaduta o non disponibile.');
      }
    },

    async get(owner, id) {
      const record = await forUser(owner, id);
      if (!record) return null;
      const { name, language, status, expires, duration, billedSeconds, segments, error } = record.data;
      return { id, name, language, status, expires, duration, billedSeconds, segments, error };
    },

    async acknowledge(owner, id) {
      const record = await forUser(owner, id);
      if (!record || !['complete', 'failed'].includes(record.data.status)) return false;
      return erase(record);
    },

    async claim() {
      for await (const key of storage.list('jobs/')) {
        const record = await storage.read(key);
        if (!record || record.data.expires <= now() || record.data.status !== 'queued') continue;
        const { data, etag } = record;
        const lease = randomUUID();
        const url = await storage.downloadUrl(audioKey(data.id));
        if (await storage.write(key, { ...data, lease, leaseUntil: now() + 5 * minute, status: 'running', expires: now() + 6 * 60 * minute }, { ifMatch: etag })) {
          return { id: data.id, language: data.language, url, lease };
        }
      }
      return null;
    },

    async heartbeat(id, lease) {
      const record = await find(id);
      if (!ownsLease(record, lease)) return false;
      return storage.write(jobKey(id), { ...record.data, leaseUntil: now() + 5 * minute }, { ifMatch: record.etag });
    },

    async reserveTranscription(id, lease, index) {
      if (!Number.isInteger(index) || index < 0 || index >= maxAudioSeconds / chunkDuration) return null;
      const record = await find(id);
      if (!ownsLease(record, lease)) return null;
      // Every chunk can reach the paid upstream only once, even across instances or lost responses.
      const reserved = await storage.write(`quotas/chunks/${id}/${index}.json`, {}, { create: true });
      if (!reserved) return null;
      const current = await find(id);
      return ownsLease(current, lease) ? current.data.language : null;
    },

    async finish(id, lease, result) {
      const record = await find(id);
      if (!ownsLease(record, lease)) return false;
      const outcome = validatedResult(result);
      const { language, name, owner } = record.data;
      const terminal = { ...outcome, id, language, name, owner, expires: now() + 15 * minute };
      // Keep the running record until the audio content is erased so cleanup can retry on storage errors.
      await storage.discardAudio(audioKey(id));
      return storage.write(jobKey(id), terminal, { ifMatch: record.etag });
    },

    async cleanup() {
      for await (const key of storage.list('jobs/')) {
        let record = await storage.read(key);
        if (!record) continue;
        const { id, status, leaseUntil, name, owner, language, expires } = record.data;
        if (expires <= now()) {
          await erase(record);
          continue;
        }
        if (status === 'running' && leaseUntil <= now()) {
          const closing = { id, owner, name, language, status: 'failing', expires };
          if (!await storage.write(key, closing, { ifMatch: record.etag })) continue;
          record = await storage.read(key);
        }
        if (record?.data.status === 'failing') {
          await storage.discardAudio(audioKey(id));
          const failed = { id, owner, name, language, status: 'failed', error: 'processing_failed', expires: now() + 15 * minute };
          await storage.write(key, failed, { ifMatch: record.etag });
        }
      }
    },
  };
}
