import { createDemoRecords } from '../../lib/demo.mjs';
import { getVisibleTranscripts } from '../../lib/transcripts.mjs';
import Workspace from '../workspace';

export const dynamic = 'force-dynamic';

export default function Demo() {
  const now = Date.now();
  return <Workspace records={getVisibleTranscripts(createDemoRecords(now), now)} initialNow={now} demo />;
}
