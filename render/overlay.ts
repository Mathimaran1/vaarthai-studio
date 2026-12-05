// CLI used by the Python export: node render/overlay.ts <job.json>
// Streams raw RGBA frames to stdout; prints "PROGRESS done/total" on stderr.
import { readFileSync } from 'node:fs';
import { writeFrames, type OverlayJob } from './overlayCore.ts';

const job: OverlayJob = JSON.parse(readFileSync(process.argv[2], 'utf8'));
process.stdout.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EPIPE') process.exit(0); throw e; });
await writeFrames(job, process.stdout, (d, t) => process.stderr.write(`PROGRESS ${d}/${t}\n`));
