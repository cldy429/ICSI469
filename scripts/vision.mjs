import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {join} from 'node:path';
const directory = fileURLToPath(new URL('../naadam-vision/', import.meta.url));
const args = process.argv.slice(2);
if (!args.includes('--room') && !args.includes('--image')) {
  console.log('Open /sensors.html, create a demo room, then run:\n  npm run vision -- --base https://naadam.website --room ROOMCODE');
  process.exit(0);
}
const candidates = [process.env.PYTHON, join(homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3.12'),
  'python3.12', 'python3.11', 'python3'].filter(Boolean);
const python = candidates.find(candidate => spawnSync(candidate, ['-c', 'import sys; sys.exit(0 if sys.version_info >= (3,10) else 1)'], {stdio: 'ignore'}).status === 0);
if (!python) { console.error('Install Python 3.10+ and run this command again. You can also set the PYTHON environment variable.'); process.exit(1); }
const run = (program, argv) => new Promise((resolve, reject) => {
  const child = spawn(program, argv, {cwd: directory, stdio: 'inherit'});
  child.on('error', reject);
  child.on('exit', code => code === 0 ? resolve() : reject(new Error('Vision command exited with status ' + code)));
});
const venvPython = join(directory, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(venvPython)) await run(python, ['-m', 'venv', '.venv']);
const requirements = readFileSync(join(directory, 'requirements.txt'), 'utf8');
const marker = join(directory, '.installed');
if (!existsSync(marker) || readFileSync(marker, 'utf8') !== requirements) {
  console.log('Preparing the person-detection packages (first start only)…');
  await run(venvPython, ['-m', 'pip', 'install', '-r', 'requirements.txt']);
  writeFileSync(marker, requirements);
}
try { await run(venvPython, ['worker.py', ...args]); }
catch (e) { console.error(e.message); process.exitCode = 1; }
