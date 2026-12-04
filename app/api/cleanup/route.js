import { acceptsBearer, handleError, json } from '../../../lib/http.mjs';
import { getJobs } from '../../../lib/storage.mjs';

export async function GET(request) {
  if (!acceptsBearer(request, process.env.CRON_SECRET)) return json({ message: 'Non autorizzato.' }, 401);
  const jobs = getJobs();
  if (!jobs) return json({ message: 'Servizio non configurato.' }, 503);
  try {
    await jobs.cleanup();
    return json({ done: true });
  } catch (error) {
    return handleError(error);
  }
}
