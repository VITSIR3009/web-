import { acceptsBearer, handleError, json, readBytes } from '../../../../lib/http.mjs';
import { maxChunkBytes } from '../../../../lib/jobs.mjs';
import { getOpenRouterSettings, transcribeChunk } from '../../../../lib/openrouter.mjs';
import { getJobs } from '../../../../lib/storage.mjs';

export const maxDuration = 180;

export async function POST(request) {
  if (!acceptsBearer(request, process.env.VERBALE_WORKER_SECRET)) return json({ message: 'Non autorizzato.' }, 401);
  const jobs = getJobs();
  const settings = getOpenRouterSettings();
  if (!jobs || !settings) return json({ message: 'Servizio non configurato.' }, 503);

  const index = request.headers.get('x-verbale-chunk');
  if (request.headers.get('content-type') !== 'audio/mpeg' || !/^(?:0|[1-9]\d*)$/.test(index ?? '')) {
    return json({ message: 'Segmento audio non valido.' }, 400);
  }
  try {
    const audio = await readBytes(request, maxChunkBytes);
    if (!audio.length) return json({ message: 'Segmento audio vuoto.' }, 400);
    const language = await jobs.reserveTranscription(
      request.headers.get('x-verbale-job'), request.headers.get('x-verbale-lease'), Number(index),
    );
    if (!language) return json({ message: 'Segmento già preso in carico o elaborazione scaduta.' }, 409);
    return json(await transcribeChunk({ audio, language, settings, signal: request.signal }));
  } catch (error) {
    return handleError(error);
  }
}
