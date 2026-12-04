export const audioExtensions = ['mp3', 'm4a', 'wav', 'flac', 'ogg', 'aac', 'opus', 'webm'];
export const maxAudioBytes = 1024 ** 3;
export const retentionDays = 30;
const allowedContainerTypes = new Set(['application/octet-stream', 'application/ogg', 'video/webm']);

export function validateAudioFile(file) {
  const extension = /\.(\w+)$/.exec(file?.name ?? '')?.[1].toLowerCase();
  if (!file || !audioExtensions.includes(extension) ||
    (file.type && !file.type.startsWith('audio/') && !allowedContainerTypes.has(file.type))) {
    return 'Scegli un file audio in un formato supportato.';
  }
  if (file.size === 0) return 'Il file audio è vuoto.';
  if (file.size > maxAudioBytes) return 'Il file supera il limite di 1 GB.';
  return null;
}

export function isExpired(expiresAt, now = Date.now()) {
  const expiry = Date.parse(expiresAt);
  return !Number.isFinite(expiry) || expiry <= now;
}

export function groupSpeakers(segments) {
  const groups = [];
  for (const { speaker, text } of segments) {
    const previous = groups.at(-1);
    if (previous?.speaker === speaker) {
      previous.text += ' ' + text.trim();
    } else {
      groups.push({ speaker, text: text.trim() });
    }
  }
  return groups;
}

export function formatTranscript(segments) {
  return groupSpeakers(segments)
    .map(({ speaker, text }) => `${speakerLabel(speaker)}\n${text}\n`)
    .join('\n');
}

export function getVisibleTranscripts(records, now = Date.now()) {
  return records.filter(({ expiresAt }) => !isExpired(expiresAt, now));
}

export function speakerLabel(speaker) {
  return speaker > 0 ? 'Persona ' + speaker : 'Voce non identificata';
}
