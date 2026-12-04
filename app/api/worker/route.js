import { acceptsBearer, handleError, json, readJson } from '../../../lib/http.mjs';
import { getOpenRouterSettings } from '../../../lib/openrouter.mjs';
import { workerProtocolVersion } from '../../../lib/jobs.mjs';
import { getJobs } from '../../../lib/storage.mjs';

export async function POST(request) {
  if (!acceptsBearer(request, process.env.VERBALE_WORKER_SECRET)) return json({ message: 'Non autorizzato.' }, 401);
  const jobs = getJobs();
  if (!jobs) return json({ message: 'Servizio non configurato.' }, 503);
  try {
    const input = await readJson(request, 2 * 1024 * 1024);
    if (input?.action === 'claim') {
      if (input.protocolVersion !== workerProtocolVersion) {
        return json({ message: 'Aggiorna il worker Windows e riavvialo.' }, 409);
      }
      await jobs.cleanup();
      return json({ job: getOpenRouterSettings() ? await jobs.claim() : null });
    }
    if (input?.action === 'heartbeat') {
      const active = await jobs.heartbeat(input.id, input.lease);
      return active ? json({ active }) : json({ message: 'Elaborazione scaduta.' }, 409);
    }
    if (input?.action === 'finish') {
      const accepted = await jobs.finish(input.id, input.lease, input.result);
      return accepted ? json({ accepted }) : json({ message: 'Elaborazione scaduta.' }, 409);
    }
    return json({ message: 'Azione non valida.' }, 400);
  } catch (error) {
    return handleError(error);
  }
}
