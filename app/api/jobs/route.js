import { getAuthSettings, readSession } from '../../../lib/auth.mjs';
import { handleError, json, readJson } from '../../../lib/http.mjs';
import { getOpenRouterSettings } from '../../../lib/openrouter.mjs';
import { getJobs } from '../../../lib/storage.mjs';

export async function GET(request) {
  const user = await readSession(request.cookies);
  if (!user) return json({ message: 'Accedi per continuare.' }, 401);
  const jobs = getJobs();
  if (!jobs) return json({ message: 'Trascrizione in attesa di configurazione.' }, 503);
  try {
    const job = await jobs.get(user.id, request.nextUrl.searchParams.get('id'));
    return job ? json(job) : json({ message: 'Trascrizione scaduta o non disponibile.' }, 404);
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request) {
  const settings = getAuthSettings();
  const user = await readSession(request.cookies, settings);
  if (!user) return json({ message: 'Accedi per continuare.' }, 401);
  if (request.headers.get('origin') !== settings.origin.origin) return json({ message: 'Richiesta non autorizzata.' }, 403);
  const jobs = getJobs();
  if (!jobs) return json({ message: 'Trascrizione in attesa di configurazione.' }, 503);
  try {
    const input = await readJson(request);
    if (input?.action === 'prepare') {
      if (!getOpenRouterSettings()) return json({ message: 'Trascrizione in attesa di configurazione.' }, 503);
      return json(await jobs.prepare(user.id, input), 201);
    }
    if (input?.action === 'submit') {
      await jobs.submit(user.id, input.id);
      return json({ accepted: true }, 202);
    }
    if (input?.action === 'acknowledge') {
      const removed = await jobs.acknowledge(user.id, input.id);
      return removed ? json({ removed }) : json({ message: 'Trascrizione scaduta o non disponibile.' }, 404);
    }
    return json({ message: 'Azione non valida.' }, 400);
  } catch (error) {
    return handleError(error);
  }
}
