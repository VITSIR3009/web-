'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownToLine, ArrowRight, AudioLines, CircleCheck, Clock3, FileAudio, FileText,
  Headphones, History, Info, LogOut, Search, ShieldCheck, UploadCloud, X,
} from 'lucide-react';
import { audioExtensions, formatTranscript, getVisibleTranscripts, groupSpeakers, validateAudioFile } from '../lib/transcripts.mjs';
import { Mark } from './mark';

const dateFormatter = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Rome' });
const extensionList = audioExtensions.map((extension) => '.' + extension).join(',');
const numberFormatter = new Intl.NumberFormat('it-IT');
const languageOptions = ['Italiano', 'Inglese', 'Spagnolo'];

function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return hours ? `${hours} h ${remaining} min` : `${remaining} min`;
}

function saveDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function Upload({ demo }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [selection, setSelection] = useState(null);
  const [error, setError] = useState(null);

  function choose(file) {
    if (!file) return;
    const message = validateAudioFile(file);
    setError(message);
    setSelection(message ? null : file.name);
  }

  return (
    <section className="panel upload-panel" id="caricamento" aria-labelledby="upload-title">
      <div className="panel-heading">
        <div className="section-icon"><UploadCloud size={21} /></div>
        <div>
          <h2 id="upload-title">Carica un audio</h2>
          <p>{demo ? 'Prova la selezione di un file sul dispositivo.' : 'Trascrizione audio in attesa di configurazione.'}</p>
        </div>
      </div>
      <input ref={input} type="file" accept={extensionList} hidden onChange={(event) => {
        choose(event.target.files[0]);
        event.target.value = '';
      }} />
      <div className={dragging ? 'dropzone is-dragging' : 'dropzone'}
        onDragOver={demo ? (event) => {
          event.preventDefault();
          setDragging(true);
        } : undefined}
        onDragLeave={demo ? (event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        } : undefined}
        onDrop={demo ? (event) => {
          event.preventDefault();
          setDragging(false);
          choose(event.dataTransfer.files[0]);
        } : undefined}>
        <span className="drop-icon"><AudioLines size={28} /></span>
        <strong>{demo ? 'Trascina un file audio qui' : 'Caricamento in attesa di configurazione'}</strong>
        {demo && <span className="drop-hint">oppure scegli un file dal dispositivo</span>}
        {demo && <button className="button primary" onClick={() => input.current.click()}><UploadCloud size={17} /> Scegli file</button>}
        <span className="formats">MP3, M4A, WAV, FLAC, OGG, AAC, OPUS, WEBM</span>
      </div>
      {error && <p className="form-message is-error" role="alert">{error}</p>}
      {selection && (
        <div className="form-message selection" role="status">
          <CircleCheck size={18} />
          <span><strong>{selection}</strong> · Formato accettato. Il file resta sul dispositivo durante la demo.</span>
          <button type="button" className="icon-button" onClick={() => setSelection(null)} aria-label="Rimuovi selezione"><X size={17} /></button>
        </div>
      )}
      {demo && <div className="upload-footer"><ShieldCheck size={16} /> In modalità demo il file resta sul dispositivo.</div>}
    </section>
  );
}

function Summary({ records, demo }) {
  const minutes = records.reduce((sum, record) => sum + record.minutes, 0);
  return (
    <section className="panel summary-panel" aria-labelledby="summary-title">
      <div className="panel-heading">
        <div className="section-icon"><Headphones size={21} /></div>
        <div>
          <h2 id="summary-title">Riepilogo</h2>
          <p>{demo ? 'Attività di esempio' : 'Ultimi 30 giorni'}</p>
        </div>
      </div>
      <div className="stat">
        <span className="stat-icon"><FileText size={18} /></span>
        <div><strong>{numberFormatter.format(records.length)}</strong><span>Trascrizioni in cronologia</span></div>
      </div>
      <div className="stat">
        <span className="stat-icon"><Clock3 size={18} /></span>
        <div><strong>{formatDuration(minutes)}</strong><span>Audio elaborato</span></div>
      </div>
      <div className="summary-languages">
        <span>Lingue previste</span>
        <div className="language-list">{languageOptions.map((language) => <span className="language" key={language}>{language}</span>)}</div>
      </div>
    </section>
  );
}

function TranscriptDialog({ record, onClose }) {
  const dialog = useRef(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function downloadWord() {
    setDownloading(true);
    setDownloadError(false);
    try {
      const { createWordDocument } = await import('../lib/documents.mjs');
      saveDownload(await createWordDocument(record.title, record.segments), record.title + '.docx');
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <dialog ref={dialog} onCancel={onClose} className="transcript-dialog" aria-labelledby="transcript-title">
      <div className="dialog-heading">
        <div><h2 id="transcript-title">{record.title}</h2><p>{record.language} · {formatDuration(record.minutes)} · {dateFormatter.format(new Date(record.createdAt))}</p></div>
        <button type="button" className="icon-button" onClick={onClose} aria-label="Chiudi trascrizione"><X size={21} /></button>
      </div>
      <div className="dialog-body">
        {groupSpeakers(record.segments).map(({ speaker, text }, index) => (
          <div className="speaker-turn" key={index}><h3>Persona {speaker}</h3><p>{text}</p></div>
        ))}
      </div>
      <div className="dialog-footer">
        {downloadError && <p className="form-message is-error" role="alert">Impossibile creare il documento Word. Riprova.</p>}
        <button className="button neutral" onClick={() => saveDownload(
          new Blob([formatTranscript(record.segments)], { type: 'text/plain;charset=utf-8' }), record.title + '.txt',
        )}><ArrowDownToLine size={17} /> TXT</button>
        <button className="button primary" disabled={downloading} onClick={downloadWord}><ArrowDownToLine size={17} /> Word</button>
      </div>
    </dialog>
  );
}

function HistoryPanel({ records, demo }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const normalizedQuery = query.trim().toLocaleLowerCase('it-IT');
  const matches = records.filter((record) =>
    [record.title, record.language, record.extension].some((value) => value.toLocaleLowerCase('it-IT').includes(normalizedQuery)),
  );

  return (
    <section className="panel history-panel" id="cronologia" aria-labelledby="history-title">
      <div className="history-heading">
        <div>
          <h2 id="history-title">Cronologia</h2>
          <p>{demo ? 'Trascrizioni di esempio.' : 'Conservazione prevista di 30 giorni.'}</p>
        </div>
        {records.length > 0 && <label className="search"><Search size={17} />
          <input value={query} type="search" aria-label="Cerca trascrizioni" placeholder="Cerca trascrizioni" onChange={(event) => setQuery(event.target.value)} />
        </label>}
      </div>
      {matches.length ? (
        <div className="history-table">
          <table>
            <thead><tr><th scope="col">File</th><th scope="col">Lingua</th><th scope="col">Durata</th><th scope="col">Data</th><th scope="col"><span className="sr-only">Azioni</span></th></tr></thead>
            <tbody>{matches.map((record) => (
              <tr key={record.id}>
                <th scope="row"><span className="record-title"><span className="record-icon"><FileAudio size={19} /></span>
                  <span><strong>{record.title}</strong><small>.{record.extension}</small></span></span>
                </th>
                <td>{record.language}</td>
                <td>{formatDuration(record.minutes)}</td>
                <td>{dateFormatter.format(new Date(record.createdAt))}</td>
                <td><button className="button neutral row-action" aria-label={'Apri ' + record.title} onClick={() => setSelected(record.id)}>
                  Apri <ArrowRight size={15} />
                </button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <div className="empty-history"><History size={22} /><p>{records.length ? 'Nessuna trascrizione corrisponde alla ricerca.' : 'Nessuna trascrizione disponibile.'}</p></div>}
      {matches.length > 0 && <div className="history-footer">{matches.length} {matches.length === 1 ? 'trascrizione' : 'trascrizioni'}</div>}
      {records.some(({ id }) => id === selected) && <TranscriptDialog key={selected} record={records.find(({ id }) => id === selected)} onClose={() => setSelected(null)} />}
    </section>
  );
}

export default function Workspace({ records, initialNow, demo = false, user }) {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(interval);
  }, []);
  const visible = getVisibleTranscripts(records, now);

  return (
    <div className="workspace">
      <aside className="sidebar">
        <Link href={demo ? '/demo' : '/'} className="brand-link" aria-label="Verbale, home"><Mark /></Link>
        <nav className="navigation" aria-label="Area di lavoro">
          <a href="#caricamento" className="nav-item"><UploadCloud size={19} /> Trascrivi</a>
          <a href="#cronologia" className="nav-item"><History size={18} /> Cronologia</a>
        </nav>
        <div className="sidebar-footer">
          {demo ? <Link className="nav-item" href="/"><LogOut size={18} /> Esci dalla demo</Link> : (
            <form action="/auth/logout" method="post"><button className="nav-item" type="submit"><LogOut size={18} /> Esci</button></form>
          )}
        </div>
      </aside>

      <main className="workspace-main">
        <header className="workspace-header">
          <div><h1>Trascrizioni</h1><p>{demo ? 'Sfoglia le trascrizioni di esempio e prova i download.' : 'La tua area privata per le trascrizioni.'}</p></div>
          {demo ? <span className="demo-badge"><Info size={15} /> Modalità demo</span> : <span className="user-chip">{user.email}</span>}
        </header>

        <div className="workspace-grid">
          <Upload demo={demo} />
          <Summary records={visible} demo={demo} />
          <HistoryPanel records={visible} demo={demo} />
        </div>
      </main>
    </div>
  );
}
