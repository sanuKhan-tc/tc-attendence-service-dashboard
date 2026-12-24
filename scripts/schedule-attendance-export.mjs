import { spawn } from 'node:child_process';

const timeZone = 'Asia/Dubai';
const formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
let timer;
let child;
let stopping = false;

function nextRun(now = new Date()) {
  const parts = Object.fromEntries(formatter.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
  const wallNow = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second, now.getMilliseconds());
  const wallTargets = [10, 20]
    .map((hour) => Date.UTC(parts.year, parts.month - 1, parts.day, hour))
    .filter((target) => target > wallNow);
  const wallTarget = wallTargets[0] ?? Date.UTC(parts.year, parts.month - 1, parts.day + 1, 10);
  return wallTarget - (wallNow - now.getTime());
}

function runExport() {
  return new Promise((resolve) => {
    child = spawn(process.execPath, ['scripts/export-attendance-sharepoint.mjs'], { stdio: 'inherit' });
    child.once('error', (error) => {
      console.error('Attendance export could not start:', error.message);
      child = null;
      resolve(1);
    });
    child.once('close', (code) => {
      child = null;
      console.log(`Attendance export finished with exit code ${code ?? 1}.`);
      resolve(code ?? 1);
    });
  });
}

function schedule() {
  if (stopping) return;
  const runAt = nextRun();
  if (runAt <= Date.now() || runAt - Date.now() > 24 * 60 * 60 * 1000) {
    throw new Error('Attendance export scheduler calculated an invalid next run time.');
  }
  console.log(`Next attendance export: ${formatter.format(new Date(runAt))} (${timeZone}).`);
  timer = setTimeout(async () => {
    await runExport();
    schedule();
  }, runAt - Date.now());
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    stopping = true;
    clearTimeout(timer);
    if (child) child.kill(signal);
    else process.exit(0);
  });
}

schedule();
