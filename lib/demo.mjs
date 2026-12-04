import { retentionDays } from './transcripts.mjs';

const day = 86_400_000;

export function createDemoRecords(now = Date.now()) {
  const entries = [
    {
      id: 'product-sync', title: 'Riunione di prodotto', extension: 'mp3', language: 'Italiano',
      minutes: 48, daysAgo: 0, status: 'complete',
      segments: [
        { speaker: 1, text: 'Prima di iniziare, confermiamo le priorità della prossima settimana. Partirei dalla revisione del percorso di caricamento.' },
        { speaker: 2, text: 'D’accordo. Possiamo fare la prima prova su telefono entro giovedì e raccogliere i commenti in un unico documento.' },
        { speaker: 1, text: 'Perfetto. Riprendiamo il tema nel prossimo incontro, con un riepilogo delle modifiche già verificate.' },
      ],
    },
    {
      id: 'design-review', title: 'Design review settimanale', extension: 'm4a', language: 'Inglese',
      minutes: 62, daysAgo: 2, status: 'complete',
      segments: [
        { speaker: 1, text: 'Let’s start with the mobile experience. The new upload flow needs one more accessibility pass.' },
        { speaker: 2, text: 'I can test the keyboard navigation this afternoon and share the results with the team.' },
      ],
    },
    {
      id: 'customer-interview', title: 'Intervista con il team', extension: 'wav', language: 'Spagnolo',
      minutes: 35, daysAgo: 4, status: 'complete',
      segments: [
        { speaker: 1, text: '¿Qué parte del proceso te lleva más tiempo?' },
        { speaker: 2, text: 'Revisar las notas de las reuniones. Me ayudaría poder buscar lo que dijo cada persona.' },
      ],
    },
    {
      id: 'planning', title: 'Pianificazione del progetto', extension: 'mp3', language: 'Italiano',
      minutes: 85, daysAgo: 5, status: 'complete',
      segments: [
        { speaker: 1, text: 'Propongo di organizzare il progetto in tre fasi e di verificare i risultati dopo ciascuna.' },
        { speaker: 2, text: 'Va bene. Indichiamo nel riepilogo chi è responsabile di ogni fase e la relativa scadenza.' },
      ],
    },
  ];

  return entries.map(({ daysAgo, ...entry }) => {
    const createdAt = now - daysAgo * day;
    return {
      ...entry,
      createdAt: new Date(createdAt).toISOString(),
      expiresAt: new Date(createdAt + retentionDays * day).toISOString(),
    };
  });
}
