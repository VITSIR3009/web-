'use client';

import { useState } from 'react';
import { ArrowDownToLine } from 'lucide-react';
import { saveDownload } from '../lib/downloads.mjs';
import { formatTranscript, groupSpeakers, speakerLabel } from '../lib/transcripts.mjs';

export function TranscriptTurns({ segments }) {
  if (!segments.length) return <p>Non è stato rilevato parlato.</p>;
  return groupSpeakers(segments).map(({ speaker, text }, index) => (
    <div className="speaker-turn" key={index}><h3>{speakerLabel(speaker)}</h3><p>{text}</p></div>
  ));
}

export function ExportButtons({ title, segments }) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);

  async function downloadWord() {
    setDownloading(true);
    setDownloadError(false);
    try {
      const { createWordDocument } = await import('../lib/documents.mjs');
      saveDownload(await createWordDocument(title, segments), title + '.docx');
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(false);
    }
  }

  return <>
    {downloadError && <p className="form-message is-error" role="alert">Impossibile creare il documento Word. Riprova.</p>}
    <button className="button neutral" onClick={() => saveDownload(
      new Blob([formatTranscript(segments)], { type: 'text/plain;charset=utf-8' }), title + '.txt',
    )}><ArrowDownToLine size={17} /> TXT</button>
    <button className="button primary" disabled={downloading} onClick={downloadWord}><ArrowDownToLine size={17} /> Word</button>
  </>;
}
