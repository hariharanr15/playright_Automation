#!/usr/bin/env node
// Runs one SCP test suite in Google Chrome and writes reports/suites/<suite>-<timestamp>/ (results.json, report.html,
// step screenshots and, when recording is on, run.mp4).
// Usage: node scripts/run-suite.js <suite> [--only=ID1,ID2] [--headless]
//        node scripts/run-suite.js --list        (lists the suites and their spec files)
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const { SUITES } = require('../config/suites');

const args = process.argv.slice(2);
if (args.includes('--list')) {
  for (const [key, s] of Object.entries(SUITES)) console.log(`${key.padEnd(16)} ${s.spec}${s.optional ? '   (optional, not in the full regression)' : ''}`);
  process.exit(0);
}
const suite = (args.find(arg => !arg.startsWith('--')) || '').toLowerCase();
const entry = SUITES[suite];
if (!entry) {
  console.error(`Unknown suite "${suite}". Run "node scripts/run-suite.js --list" to see the suites.`);
  process.exit(2);
}
// The real folder spelling: a working directory typed in another letter case makes Playwright load twice.
const root = fs.realpathSync.native(path.resolve(__dirname, '..'));
const spec = entry.spec;
if (!fs.existsSync(path.join(root, spec))) {
  console.error(`${spec} does not exist.`);
  process.exit(2);
}
const only = (args.find(arg => arg.startsWith('--only=')) || '').slice('--only='.length);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.join(root, 'reports', 'suites', `${suite}-${stamp}`);
const env = { ...process.env, ...(entry.env || {}), PM_FLOW_OUT: out, PM_FLOW_ONLY: only, PM_FLOW_HEADLESS: args.includes('--headless') ? 'true' : '' };
// The E2E business flow runs at 100 % zoom (device scale factor 1), with a short pause before every browser action
// (E2E_ACTION_PAUSE_MS, default 300 ms) and is always recorded on video (E2E_VIDEO=off disables it).
if (suite === 'e2e-smoke') {
  if (!process.env.SCP_FORCE_SCALE_1) env.SCP_FORCE_SCALE_1 = 'true';
  if (!process.env.PM_FLOW_SLOW_MO) env.PM_FLOW_SLOW_MO = process.env.E2E_ACTION_PAUSE_MS || '300';
  if (!process.env.PM_FLOW_VIDEO) env.PM_FLOW_VIDEO = /^off$/i.test(process.env.E2E_VIDEO || '') ? 'off' : 'on';
}

const result = spawnSync('npx', ['playwright', 'test', '--config=playwright.config.js', spec.replace(/\\/g, '/')], { cwd: root, env, stdio: 'inherit', shell: true });
// The run video is final only after the browser closed, so it is converted here: WebM → run.mp4 / e2e-run.mp4 (H.264).
if (env.PM_FLOW_VIDEO === 'on') {
  const find = dir => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? find(path.join(dir, e.name)) : /\.webm$/i.test(e.name) ? [path.join(dir, e.name)] : []) : []);
  const webm = find(path.join(out, 'playwright-artifacts')).sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
  if (!webm) console.log('\nNo run video was recorded.');
  else {
    const mp4 = path.join(out, suite === 'e2e-smoke' ? 'e2e-run.mp4' : 'run.mp4');
    const ff = spawnSync(require('ffmpeg-static'), ['-y', '-loglevel', 'error', '-i', webm, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4], { stdio: 'inherit' });
    console.log(ff.status === 0 && fs.existsSync(mp4) ? `\nRun video (MP4): ${mp4} (${(fs.statSync(mp4).size / 1048576).toFixed(1)} MB)` : `\nMP4 conversion failed; WebM kept at ${webm}`);
  }
}
const report = path.join(out, 'report.html');
console.log(fs.existsSync(report) ? `\nReport: ${report}` : '\nNo report was written – see the console output above.');
process.exit(result.status ?? 1);
