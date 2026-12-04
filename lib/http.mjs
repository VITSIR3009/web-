import { timingSafeEqual } from 'node:crypto';
import { JobError } from './jobs.mjs';

export function acceptsBearer(request, secret) {
  if (!secret || secret.length < 32) return false;
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  const expected = Buffer.from('Bearer ' + secret);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function readBytes(message, maxBytes) {
  const sizeHeader = Number(message.headers.get('content-length'));
  if (sizeHeader > maxBytes) throw new JobError(413, 'Richiesta troppo grande.');
  const reader = message.body?.getReader();
  if (!reader) throw new JobError(400, 'Richiesta mancante.');
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new JobError(413, 'Richiesta troppo grande.');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } catch (error) {
    if (error instanceof JobError) throw error;
    throw new JobError(400, 'Richiesta non valida.');
  } finally {
    reader.releaseLock();
  }
}

export async function readJson(request, maxBytes = 8 * 1024) {
  const body = await readBytes(request, maxBytes);
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new JobError(400, 'Richiesta non valida.');
  }
}

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export function handleError(error) {
  if (error instanceof JobError) return json({ message: error.message }, error.status);
  console.error('Request failed', error?.name);
  return json({ message: 'Servizio temporaneamente non disponibile.' }, 503);
}
