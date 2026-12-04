#!/usr/bin/env node
// SCP E2E full regression: every regression suite, then the E2E business flow, one after another. Each suite is
// recorded (MP4 + step screenshots) into its own folder under reports/suites/. At the end the module-wise A4 reports
// are built into reports/full-regression-<timestamp>/.
// Usage: node scripts/run-full-regression.js [--only=key1,key2] [--headless] [--label="Report name"]
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { SUITES: CATALOGUE } = require('../config/suites');

const root = path.resolve(__dirname, '..');
// Order matters: later suites reuse records that earlier suites create (one submittal and delivery chain per run).
//   - Procurement Log part 3 creates the new material → delivery → GRN → FDI row that the FDI follow-up and FDI
//     settings suites inspect.
//   - The admin-change role suite restores every role setting it changes.
const ORDER = [
  { key: 'pl-smoke' }, { key: 'smoke' }, { key: 'app-smoke' }, { key: 'new-pages' }, { key: 'inv-tab' },
  { key: 'app-regression' }, { key: 'tickets' }, { key: 'regression' }, { key: 'pl-regression2' }, { key: 'regression2' },
  { key: 'pl-regression' }, { key: 'pl-regression3' },
  { key: 'fdi-followup', suite: 'app-regression', title: 'FDI follow-up (inspections created by Procurement Log part 3)',
    only: 'FDI-REG-06,FDI-REG-07,FDI-REG-08,FDI-REG-09,FDI-REG-10' },
  { key: 'fdi-settings' }, { key: 'cfg-live' }, { key: 'roles' },
  { key: 'plc-order', suite: 'pm-decisions', only: 'PMD-SETUP,PM-REG-PLC-06,PM-REG-MM-11' },
  { key: 'roles-write', only: 'ROLEW-SETUP,PM-REG-ROLE-02,PM-REG-ROLE-06,PM-REG-ROLE-13,PM-REG-ROLE-22,ROLEW-RESTORE' },
  { key: 'ana-ent' }, { key: 'p1' }, { key: 'p2' }, { key: 'loads' }, { key: 'np-e2e' }, { key: 'my-work' },
  { key: 'tov-epd' }, { key: 'import-rebuild' }, { key: 'e2e-smoke' }
].map(s => { const suite = s.suite || s.key; return { ...s, suite, title: s.title || CATALOGUE[suite].title }; });

const args = process.argv.slice(2);
const only = ((args.find(a => a.startsWith('--only=')) || '').slice(7)).split(',').filter(Boolean);
const chosen = ORDER.filter(s => !only.length || only.includes(s.key));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.join(root, 'reports', `full-regression-${stamp}`);
fs.mkdirSync(out, { recursive: true });
const suitesDir = path.join(root, 'reports', 'suites');
const plan = { startedAt: new Date().toISOString(), suites: [] };
const save = () => fs.writeFileSync(path.join(out, 'suites.json'), JSON.stringify(plan, null, 2));
console.log(`SCP full regression → ${out}\nSuites: ${chosen.map(s => s.key).join(' → ')}`);

for (const s of chosen) {
  const before = new Set(fs.existsSync(suitesDir) ? fs.readdirSync(suitesDir) : []);
  const entry = { ...s, startedAt: new Date().toISOString() };
  plan.suites.push(entry); save();
  console.log(`\n==================== ${s.title} (${s.key}) – ${new Date().toLocaleTimeString('en-GB')} ====================`);
  const res = spawnSync('node', [path.join('scripts', 'run-suite.js'), s.suite, ...(s.only ? [`--only=${s.only}`] : []),
    ...(args.includes('--headless') ? ['--headless'] : [])],
    { cwd: root, stdio: 'inherit', shell: false, env: { ...process.env, PM_FLOW_VIDEO: process.env.PM_FLOW_VIDEO || 'on', PM_FLOW_STEP_SHOTS: process.env.PM_FLOW_STEP_SHOTS || 'on' } });
  const fresh = fs.existsSync(suitesDir) ? fs.readdirSync(suitesDir).filter(d => !before.has(d) && d.startsWith(`${s.suite}-`)).sort() : [];
  entry.reportDir = fresh.length ? path.join(suitesDir, fresh[fresh.length - 1]) : null;
  entry.exitCode = res.status; entry.finishedAt = new Date().toISOString();
  if (!entry.reportDir) entry.note = 'no report folder was created';
  save();
}
plan.finishedAt = new Date().toISOString(); save();
// --label names the run in the reports (npm run test:e2e-smoke passes "E2E Smoke – Business Flow").
const label = (args.find(a => a.startsWith('--label=')) || '--label=E2E Full Regression').slice(8);
const rep = spawnSync('node', [path.join('scripts', 'reports', 'build-reports.js'), out, `--label=${label}`], { cwd: root, stdio: 'inherit' });
console.log(`\nFull regression finished. Folder: ${out}${rep.status === 0 ? '' : ' (report generation failed – rerun: node scripts/reports/build-reports.js <folder>)'}`);
for (const e of plan.suites) {
  const v = e.reportDir && ['run.mp4', 'e2e-run.mp4'].map(x => path.join(e.reportDir, x)).find(x => fs.existsSync(x));
  console.log(`  ${e.key.padEnd(15)} exit ${e.exitCode}  ${v ? `video ${v}` : 'no video'}`);
}
