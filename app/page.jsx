import { cookies } from 'next/headers';
import Link from 'next/link';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { getAuthSettings, readSession } from '../lib/auth.mjs';
import { Mark } from './mark';
import Transcribe from './transcribe';
import { getOpenRouterSettings } from '../lib/openrouter.mjs';
import { getJobs } from '../lib/storage.mjs';

const messages = {
  cancelled: 'Accesso Google annullato.',
  denied: 'Accedi con un indirizzo Gmail autorizzato.',
  unavailable: 'Accesso Google temporaneamente non disponibile. Riprova.',
};

export default async function Home({ searchParams }) {
  const settings = getAuthSettings();
  const user = await readSession(await cookies(), settings);
  if (user) {
    const available = !!getJobs() && !!getOpenRouterSettings() && (process.env.VERBALE_WORKER_SECRET?.length ?? 0) >= 32;
    return <Transcribe email={user.email} available={available} />;
  }

  const { access } = await searchParams;
  return (
    <main className="login">
      <div className="login-panel">
        <Mark />
        <p className="login-icon"><LockKeyhole size={24} /></p>
        <h1>Accedi a Verbale</h1>
        <p className="login-description">Usa il tuo account Gmail autorizzato per accedere alle tue trascrizioni.</p>
        {settings ? (
          <a className="button primary login-link" href="/auth/google">Accedi con Google <ArrowRight size={17} /></a>
        ) : <p className="login-notice">L’accesso Google è in attesa di configurazione.</p>}
        {Object.hasOwn(messages, access) && <p role="alert" className="form-message is-error">{messages[access]}</p>}
        {process.env.VERBALE_ENABLE_DEMO === '1' && <Link href="/demo" className="text-link">Esplora la demo <ArrowRight size={16} /></Link>}
      </div>
    </main>
  );
}
