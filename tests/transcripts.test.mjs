import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTranscript, isExpired, validateAudioFile } from '../lib/transcripts.mjs';

test('groups consecutive segments and keeps speaker labels in order', () => {
  assert.equal(formatTranscript([
    { speaker: 1, text: 'Buongiorno.' },
    { speaker: 1, text: 'Iniziamo.' },
    { speaker: 2, text: 'Pronto.' },
    { speaker: 1, text: 'Grazie.' },
  ]), 'Persona 1\nBuongiorno. Iniziamo.\n\nPersona 2\nPronto.\n\nPersona 1\nGrazie.\n');
});

test('withholds a transcript at its exact expiration time', () => {
  const expiry = '2026-12-05T12:00:00Z';
  assert.equal(isExpired(expiry, Date.parse(expiry) - 1), false);
  assert.equal(isExpired(expiry, Date.parse(expiry)), true);
  assert.equal(isExpired('invalid'), true);
});

test('accepts supported audio names and rejects empty, incompatible or oversized files', () => {
  assert.equal(validateAudioFile({ name: 'Riunione.M4A', size: 1024, type: 'audio/mp4' }), null);
  assert.equal(validateAudioFile({ name: 'memo.opus', size: 1024, type: '' }), null);
  assert.ok(validateAudioFile({ name: 'memo.mp3', size: 0, type: 'audio/mpeg' }));
  assert.ok(validateAudioFile({ name: 'memo.mp3', size: 1024, type: 'application/pdf' }));
  assert.ok(validateAudioFile({ name: 'mp3', size: 1024, type: 'audio/mpeg' }));
  assert.ok(validateAudioFile({ name: 'memo.wav', size: 2 ** 31, type: 'audio/wav' }));
  assert.ok(validateAudioFile({ name: 'memo.pdf', size: 1024, type: 'application/pdf' }));
});
