import { notFound } from 'next/navigation';
import { createDemoRecords } from '../../lib/demo.mjs';
import { getVisibleTranscripts } from '../../lib/transcripts.mjs';
import Workspace from '../workspace';

export const dynamic = 'force-dynamic';

export default function Demo() {
  if (process.env.VERBALE_ENABLE_DEMO !== '1') notFound();
  const now = Date.now();
  return <Workspace records={getVisibleTranscripts(createDemoRecords(now), now)} initialNow={now} demo />;
}
