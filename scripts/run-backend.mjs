// Cross-platform launcher for the FastAPI backend (Windows / macOS / Linux).
// Uses backend/.venv if present, else the system Python.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(root, 'backend');
const win = process.platform === 'win32';
const venvPy = join(backend, '.venv', win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python');
const python = existsSync(venvPy) ? venvPy : win ? 'python' : 'python3';

// HOST / PORT / VAARTHAI_DATA_DIR from the environment (e.g. Docker); local defaults unchanged.
const host = process.env.HOST || '127.0.0.1';
const port = process.env.PORT || '8000';
const args = process.argv.includes('--test')
  ? ['-m', 'pytest', '-q', 'tests']
  : ['-m', 'uvicorn', 'main:app', '--host', host, '--port', port, '--timeout-graceful-shutdown', '3',
     ...(process.argv.includes('--prod') ? [] : ['--reload', '--reload-dir', '.'])];

const child = spawn(python, args, { cwd: backend, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
