const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const LOGS_DIR = path.join(ROOT, 'logs');
const PIDS_FILE = path.join(LOGS_DIR, 'pids.json');

function ensureLogsDir() {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

function stopBackground() {
  if (!fs.existsSync(PIDS_FILE)) {
    console.log('No active background PIDs found.');
    return;
  }
  const pids = JSON.parse(fs.readFileSync(PIDS_FILE, 'utf-8'));
  for (const [name, pid] of Object.entries(pids)) {
    if (!pid) continue;
    try {
      process.kill(Number(pid), 'SIGTERM');
      console.log(`Stopped ${name} (PID ${pid})`);
    } catch {
      // process already exited
    }
  }
  fs.unlinkSync(PIDS_FILE);
  console.log('All PYQ Studio background processes stopped.');
}

function startDetached(name, command, args, cwd, extraEnv = {}) {
  const outFd = fs.openSync(path.join(LOGS_DIR, `${name}-out.log`), 'a');
  const errFd = fs.openSync(path.join(LOGS_DIR, `${name}-err.log`), 'a');

  const child = spawn(command, args, {
    cwd,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', outFd, errFd],
    env: { ...process.env, ...extraEnv },
  });
  child.unref();
  return child.pid;
}

function startBackground() {
  ensureLogsDir();
  if (fs.existsSync(PIDS_FILE)) {
    stopBackground();
  }

  const apiEntry = path.join(ROOT, 'apps', 'api', 'dist', 'server.js');
  const webBuildId = path.join(ROOT, 'apps', 'web', '.next', 'BUILD_ID');
  const nextBin = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
  const pythonW = path.join(ROOT, 'services', 'pdf-worker', '.venv', 'Scripts', 'pythonw.exe');

  if (!fs.existsSync(apiEntry)) {
    throw new Error('Missing apps/api/dist/server.js. Run "npm.cmd run build" first.');
  }
  if (!fs.existsSync(webBuildId)) {
    throw new Error('Missing apps/web/.next/BUILD_ID. Run "npm.cmd run build:web" first.');
  }
  if (!fs.existsSync(pythonW)) {
    throw new Error(`Missing Python worker at ${pythonW}`);
  }

  const apiPid = startDetached(
    'api',
    process.execPath,
    [apiEntry],
    path.join(ROOT, 'apps', 'api'),
    { NODE_ENV: 'production' },
  );

  const webPid = startDetached(
    'web',
    process.execPath,
    [nextBin, 'start', '-p', '3000'],
    path.join(ROOT, 'apps', 'web'),
    { NODE_ENV: 'production' },
  );

  const workerPid = startDetached(
    'worker',
    pythonW,
    ['main.py'],
    path.join(ROOT, 'services', 'pdf-worker'),
  );

  const pids = { api: apiPid, web: webPid, worker: workerPid };
  fs.writeFileSync(PIDS_FILE, JSON.stringify(pids, null, 2), 'utf-8');

  console.log('PYQ Studio started silently in background (no console windows):');
  console.log(`  API    PID ${apiPid} -> http://localhost:4000/api/health`);
  console.log(`  Web    PID ${webPid} -> http://localhost:3000`);
  console.log(`  Worker PID ${workerPid}`);
  console.log(`Logs: ${LOGS_DIR}`);
}

const cmd = process.argv[2] || 'start';
if (cmd === 'stop') {
  stopBackground();
} else {
  startBackground();
}
