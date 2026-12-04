import { JobError } from './jobs.mjs';
import { readBytes } from './http.mjs';

const endpoint = 'https://eu.openrouter.ai/api/v1/audio/transcriptions';
const defaultModel = 'mistralai/voxtral-mini-transcribe';

export function getOpenRouterSettings() {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim() || defaultModel;
  return apiKey ? { apiKey, model } : null;
}

export async function transcribeChunk({ audio, language, settings, signal, fetcher = fetch }) {
  const body = new FormData();
  body.append('file', new Blob([audio], { type: 'audio/mpeg' }), 'recording.mp3');
  body.append('model', settings.model);
  body.append('response_format', 'verbose_json');
  body.append('timestamp_granularities[]', 'segment');
  body.append('provider', JSON.stringify({
    only: ['mistral/eu'], allow_fallbacks: false, data_collection: 'deny',
  }));
  if (language !== 'auto') body.append('language', language);

  try {
    const response = await fetcher(endpoint, {
      method: 'POST', headers: { Authorization: 'Bearer ' + settings.apiKey },
      body, signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]), redirect: 'error',
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new JobError(502, 'OpenRouter non ha completato la trascrizione.');
    }
    const payload = JSON.parse((await readBytes(response, 512 * 1024)).toString('utf8'));
    const { text } = payload ?? {};
    const segments = payload?.segments ?? (typeof text === 'string' && !text.trim() ? [] : null);
    if (typeof text !== 'string' || !Array.isArray(segments) || (!segments.length && text.trim()) ||
        segments.some((segment) => typeof segment?.text !== 'string' ||
          !Number.isFinite(segment.start) || !Number.isFinite(segment.end))) {
      throw new JobError(502, 'OpenRouter ha restituito una trascrizione senza tempi utilizzabili.');
    }
    const seconds = payload.usage?.seconds;
    return {
      text, segments: segments.map(({ start, end, text }) => ({ start, end, text })),
      ...(Number.isFinite(seconds) && seconds >= 0 ? { usage: { seconds } } : {}),
    };
  } catch (error) {
    if (error instanceof JobError && error.status === 502) throw error;
    throw new JobError(502, 'OpenRouter non ha completato la trascrizione.');
  }
}
