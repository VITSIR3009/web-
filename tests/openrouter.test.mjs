import assert from 'node:assert/strict';
import test from 'node:test';
import { transcribeChunk } from '../lib/openrouter.mjs';

test('sends bounded audio with server-side credentials to the EU endpoint', async () => {
  const signal = AbortSignal.timeout(1_000);
  const responses = await transcribeChunk({
    audio: new Uint8Array([0x49, 0x44, 0x33]), language: 'it',
    settings: { apiKey: 'fixture-key', model: 'mistralai/voxtral-mini-transcribe' }, signal,
    fetcher: async (url, options) => {
      assert.equal(url, 'https://eu.openrouter.ai/api/v1/audio/transcriptions');
      assert.equal(options.headers.Authorization, 'Bearer fixture-key');
      assert.equal(options.redirect, 'error');
      assert.equal(options.body.get('file').type, 'audio/mpeg');
      assert.equal(options.body.get('model'), 'mistralai/voxtral-mini-transcribe');
      assert.equal(options.body.get('language'), 'it');
      assert.equal(options.body.get('response_format'), 'verbose_json');
      assert.equal(options.body.get('timestamp_granularities[]'), 'segment');
      assert.deepEqual(JSON.parse(options.body.get('provider')), {
        only: ['mistral/eu'], allow_fallbacks: false, data_collection: 'deny',
      });
      return Response.json({
        text: 'Prima voce.', segments: [{ start: 0, end: 1.5, text: 'Prima voce.' }],
        usage: { seconds: 1.5, cost: 0.00055 }, id: 'vendor-reference',
      });
    },
  });
  assert.deepEqual(responses, {
    text: 'Prima voce.', segments: [{ start: 0, end: 1.5, text: 'Prima voce.' }], usage: { seconds: 1.5 },
  });
});

test('withholds upstream error details and requires timestamps for spoken audio', async () => {
  const params = {
    audio: new Uint8Array([1]), language: 'auto',
    settings: { apiKey: 'fixture-key', model: 'mistralai/voxtral-mini-transcribe' },
    signal: AbortSignal.timeout(1_000),
  };
  await assert.rejects(transcribeChunk({
    ...params, fetcher: async () => Response.json({ error: 'private upstream error' }, { status: 402 }),
  }), { status: 502, message: 'OpenRouter non ha completato la trascrizione.' });
  await assert.rejects(transcribeChunk({
    ...params, fetcher: async () => Response.json({ text: 'Questo testo non ha tempi.' }),
  }), { status: 502 });
});

test('accepts silence without invented timestamps', async () => {
  const result = await transcribeChunk({
    audio: new Uint8Array([0x49, 0x44, 0x33]), language: 'auto',
    settings: { apiKey: 'fixture-key', model: 'mistralai/voxtral-mini-transcribe' },
    signal: AbortSignal.timeout(1_000),
    fetcher: async (_url, options) => {
      assert.equal(options.body.has('language'), false);
      return Response.json({ text: '', usage: { seconds: 5 } });
    },
  });
  assert.deepEqual(result, { text: '', segments: [], usage: { seconds: 5 } });
});
