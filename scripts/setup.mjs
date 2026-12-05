// One-time setup: Python venv + backend deps, caption fonts, npm deps.
// Run: npm run setup
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const backend = join(root, 'backend');
const win = process.platform === 'win32';
const run = (cmd, cwd = root) => {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit' });
};
const venvPy = join(backend, '.venv', win ? 'Scripts' : 'bin', win ? 'python.exe' : 'python');

if (!existsSync(venvPy)) run(`${win ? 'python' : 'python3'} -m venv .venv`, backend);
run(`"${venvPy}" -m pip install --upgrade pip`, backend);
run(`"${venvPy}" -m pip install -r requirements.txt`, backend);
try {
  run(`"${venvPy}" scripts/fetch_fonts.py`, backend);
} catch {
  console.warn('Could not download caption fonts (offline?). Export will fall back to system fonts.');
}
try {
  run(`"${venvPy}" scripts/fetch_premium_fonts.py`, backend);
} catch {
  console.warn('Could not download the premium caption fonts (offline?).');
}
run('npm install', join(root, 'frontend'));
run('npm install', join(root, 'render')); // @napi-rs/canvas for premium caption export
console.log('\nSetup done. Start the app with:  npm run dev   (then open http://localhost:5173)');
