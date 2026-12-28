// CLI used by the Python export: node render/overlay.ts <job.json>
// Streams raw RGBA frames to stdout (rendered by parallel workers, written in order);
// prints "PROGRESS done/total" on stderr.
import { runCli } from './parallel.ts';

await runCli('overlay', process.argv[2]);
