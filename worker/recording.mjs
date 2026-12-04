import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { maxAudioSeconds } from '../lib/jobs.mjs';
import { maxAudioBytes } from '../lib/transcripts.mjs';
import { alignSpeakers } from './alignment.mjs';

const exec = promisify(execFile);
const chunkDuration = 10 * 60;
const allowedContainers = 'mp3,wav,flac,ogg,aac,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm';
const provider = 'https://api.nexos.ai/v1/audio/transcriptions';
const script = fileURLToPath(new URL('./diarize.py', import.meta.url));

class RecordingError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

async function downloadAudio(url, file, signal) {
  const response = await fetch(url, { signal, redirect: 'error' });
  if (!response.ok || !response.body) throw new RecordingError('invalid_audio');
  let bytes = 0;
  async function* bounded(source) {
    for await (const chunk of source) {
      bytes += chunk.length;
      if (bytes > maxAudioBytes) throw new RecordingError('invalid_audio');
      yield chunk;
    }
  }
  await pipeline(Readable.fromWeb(response.body), bounded, createWriteStream(file, { flags: 'wx' }), { signal });
}

export function parseProviderSegments(payload, offset, duration) {
  const segments = payload?.segments;
  if (!Array.isArray(segments) || (!segments.length && payload.text?.trim())) {
    throw new RecordingError('provider_unavailable');
  }

  return segments.flatMap(({ start, end, text }) => {
    if (typeof text !== 'string' || !Number.isFinite(start) || !Number.isFinite(end)) {
      throw new RecordingError('provider_unavailable');
    }
    const message = text.trim();
    const startTime = Math.max(start, 0);
    const endTime = Math.min(end, duration);
    if (!message || startTime >= endTime) return [];
    return [{ start: startTime + offset, end: endTime + offset, text: message }];
  });
}

async function transcribe(path, language, offset, duration, signal) {
  const body = new FormData();
  body.append('file', new Blob([await readFile(path)], { type: 'audio/mpeg' }), 'recording.mp3');
  body.append('model', process.env.NEXOS_MODEL);
  body.append('response_format', 'verbose_json');
  if (language !== 'auto') body.append('language', language);

  let payload;
  try {
    const response = await fetch(provider, {
      method: 'POST', headers: { Authorization: 'Bearer ' + process.env.NEXOS_API_KEY },
      body, signal: AbortSignal.any([signal, AbortSignal.timeout(10 * 60_000)]), redirect: 'error',
    });
    if (!response.ok) throw new RecordingError('provider_unavailable');
    payload = await response.json();
  } catch {
    throw new RecordingError('provider_unavailable');
  }
  const billed = payload.usage?.seconds;
  return { segments: parseProviderSegments(payload, offset, duration), billed: Number.isSafeInteger(billed) && billed >= 0 ? billed : Math.ceil(duration) };
}

export async function processRecording(job, dir, signal) {
  const input = join(dir, 'upload');
  const audio = join(dir, 'audio.wav');
  const diarization = join(dir, 'speakers.json');
  const chunk = join(dir, 'chunk.mp3');
  const { NEXOS_API_KEY, VERBALE_WORKER_SECRET, ...childEnv } = process.env;
  const options = { signal, windowsHide: true, env: childEnv };
  const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
  const ffprobe = process.env.FFPROBE_PATH || 'ffprobe';
  const python = process.env.VERBALE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  try {
    await downloadAudio(job.url, input, signal);
    const probe = await exec(ffprobe, [
      '-v', 'error', '-protocol_whitelist', 'file,pipe', '-format_whitelist', allowedContainers, '-select_streams', 'a:0', '-show_entries',
      'stream=codec_type:format=duration', '-of', 'json', input,
    ], options);
    const info = JSON.parse(probe.stdout);
    const claimedDuration = Number(info.format?.duration);
    if (info.streams?.[0]?.codec_type !== 'audio') {
      return { error: 'invalid_audio' };
    }
    if (Number.isFinite(claimedDuration) && claimedDuration > maxAudioSeconds + 0.1) return { error: 'too_long' };

    // Bound decoded audio even when a container has incorrect duration metadata.
    await exec(ffmpeg, ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-format_whitelist', allowedContainers,
      '-i', input, '-map', '0:a:0', '-t', String(maxAudioSeconds + 1), '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', audio], options);
    const measured = await exec(ffprobe, ['-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', audio], options);
    const duration = Number(measured.stdout.trim());
    if (!Number.isFinite(duration) || duration <= 0) return { error: 'invalid_audio' };
    if (duration > maxAudioSeconds) return { error: 'too_long' };

    await exec(python, [script, audio, diarization], {
      ...options, env: { ...childEnv, PYANNOTE_METRICS_ENABLED: '0' },
    });
    const turns = JSON.parse(await readFile(diarization, 'utf8'));
    if (!Array.isArray(turns)) return { error: 'processing_failed' };
    const transcript = [];
    let billedSeconds = 0;
    for (let offset = 0; offset < duration; offset += chunkDuration) {
      const length = Math.min(duration - offset, chunkDuration);
      await exec(ffmpeg, ['-v', 'error', '-nostdin', '-y', '-ss', String(offset), '-i', audio,
        '-t', String(length), '-c:a', 'libmp3lame', '-b:a', '48k', chunk], options);
      const result = await transcribe(chunk, job.language, offset, length, signal);
      transcript.push(...result.segments);
      billedSeconds += result.billed;
    }
    return { duration, billedSeconds, segments: alignSpeakers(transcript, turns) };
  } catch (error) {
    return { error: error instanceof RecordingError ? error.code : 'processing_failed' };
  }
}
