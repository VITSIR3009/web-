'use client';

import { useEffect, useRef, useState } from 'react';
import { AudioLines, CircleCheck, Clock3, FileAudio, LockKeyhole, LogOut, UploadCloud } from 'lucide-react';
import { audioExtensions, validateAudioFile } from '../lib/transcripts.mjs';
import { Mark } from './mark';
import { ExportButtons, TranscriptTurns } from './transcript-view';

const extensionList = audioExtensions.map((extension) => '.' + extension).join(',');
const jobKey = 'verbale-current-job';

const failures = {
  too_long: 'L’audio supera la durata massima di 120 minuti.',
  invalid_audio: 'Non è stato possibile leggere il file audio.',
  provider_unavailable: 'OpenRouter non ha completato la trascrizione. Riprova più tardi.',
  processing_failed: 'Non è stato possibile elaborare l’audio.',
};

async function send(action, payload) {
  const response = await fetch('/api/jobs', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...payload }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message);
  return result;
}

export default function Transcribe({ email, available }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [language, setLanguage] = useState('auto');
  const [busy, setBusy] = useState(false);
  const [jobId, setJobId] = useState('');
  const [phase, setPhase] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (available) setJobId(sessionStorage.getItem(jobKey) ?? '');
  }, [available]);

  useEffect(() => {
    if (!jobId) return;
    let active = true;
    let timer;
    function stopTracking() {
      sessionStorage.removeItem(jobKey);
      setJobId('');
      setPhase('');
    }
    async function poll() {
      try {
        const response = await fetch('/api/jobs?id=' + encodeURIComponent(jobId), { cache: 'no-store' });
        const job = await response.json();
        if (!active) return;
        if (response.status === 401 || response.status === 404) {
          stopTracking();
          setError(job.message);
          return;
        }
        if (!response.ok) throw new Error('Temporary service error.');
        if (job.status === 'complete' || job.status === 'failed') {
          if (job.status === 'complete') setResult(job);
          else setError(failures[job.error] ?? failures.processing_failed);
          stopTracking();
          send('acknowledge', { id: jobId }).catch(() => {});
          return;
        }
        if (job.status === 'uploading') await send('submit', { id: jobId });
        if (active) {
          const phases = { running: 'Elaborazione in corso', failing: 'Chiusura dell’elaborazione' };
          setPhase(phases[job.status] ?? 'In attesa del PC Windows');
        }
      } catch {
        if (active) setPhase('Connessione al servizio in corso');
      }
      if (active) timer = setTimeout(poll, 5_000);
    }
    poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [jobId]);

  function select(selection) {
    if (!selection) return;
    const message = validateAudioFile(selection);
    setFile(message ? null : selection);
    setError(message ?? '');
  }

  async function submit(event) {
    event.preventDefault();
    if (!file || busy || jobId) return;
    setError('');
    setResult(null);
    setBusy(true);
    setPhase('Caricamento in corso');
    try {
      const { id, url } = await send('prepare', { name: file.name, size: file.size, type: file.type, language });
      const upload = await fetch(url, { method: 'PUT', body: file, headers: { 'If-None-Match': '*' } });
      if (!upload.ok) throw new Error('Caricamento non riuscito. Riprova.');
      sessionStorage.setItem(jobKey, id);
      setJobId(id);
      setFile(null);
    } catch (problem) {
      setError(problem.message || 'Impossibile caricare il file.');
      setPhase('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="transcribe-app">
      <header className="transcribe-top">
        <Mark />
        <form action="/auth/logout" method="post">
          <span className="user-chip">{email}</span>
          <button type="submit" className="button neutral"><LogOut size={17} /> Esci</button>
        </form>
      </header>
      <main className="transcribe-main">
        <header className="workspace-header">
          <div><h1>Trascrivi un audio</h1><p>Fino a 120 minuti, con le voci separate e download in TXT e Word.</p></div>
        </header>
        <section className="panel upload-panel" aria-label="Caricamento audio">
          {available ? (
            <form onSubmit={submit}>
              <input ref={input} type="file" accept={extensionList} hidden onChange={(event) => {
                select(event.target.files[0]);
                event.target.value = '';
              }} />
              <div className="dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
                event.preventDefault();
                if (!busy && !jobId) select(event.dataTransfer.files[0]);
              }}>
                <span className="drop-icon">{file ? <FileAudio size={27} /> : <AudioLines size={29} />}</span>
                <strong className="chosen-file">{file?.name ?? 'Trascina un file audio qui'}</strong>
                <button className="button neutral" type="button" disabled={busy || !!jobId} onClick={() => input.current.click()}>Scegli file</button>
                <span className="formats">MP3, M4A, WAV, FLAC, OGG, AAC, OPUS, WEBM</span>
              </div>
              <div className="transcribe-options">
                <label>Lingua dell’audio
                  <select value={language} disabled={busy || !!jobId} onChange={(event) => setLanguage(event.target.value)}>
                    <option value="auto">Rilevamento automatico</option>
                    <option value="it">Italiano</option>
                    <option value="en">Inglese</option>
                    <option value="es">Spagnolo</option>
                  </select>
                </label>
                <button type="submit" className="button primary" disabled={!file || busy || !!jobId}>
                  <UploadCloud size={18} /> Trascrivi
                </button>
              </div>
            </form>
          ) : <p className="login-notice">Trascrizione in attesa di configurazione.</p>}
          {phase && <p className="upload-footer" role="status"><Clock3 size={17} /> {phase}. Torna a questa pagina per scaricare il testo.</p>}
          {error && <p className="form-message is-error" role="alert">{error}</p>}
          <p className="upload-footer"><LockKeyhole size={16} /> Audio e testo sono temporanei. Non viene creata una cronologia.</p>
        </section>

        {result && (
          <section className="panel result-panel" aria-labelledby="result-title">
            <div className="panel-heading">
              <div className="section-icon"><CircleCheck size={21} /></div>
              <div><h2 id="result-title">Trascrizione pronta</h2><p>{result.name}</p></div>
            </div>
            <div className="result-body"><TranscriptTurns segments={result.segments} /></div>
            <div className="result-actions">
              <p>Scarica il testo prima di chiudere o ricaricare la pagina.</p>
              <ExportButtons title={result.name.replace(/\.[^.]+$/, '') || 'trascrizione'} segments={result.segments} />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
