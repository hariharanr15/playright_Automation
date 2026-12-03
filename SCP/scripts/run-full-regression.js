// SCP full regression (PM-flow framework) + E2E smoke, one suite after another, each recorded on video (MP4), then one
// consolidated A4 PDF.  npm run full:regression   [--only=pm-smoke,e2e-smoke]  [--headless]
// Order = the last complete rerun (10 Nov 2026); Procurement Log part 1 runs right before Inventory (its full delivery
// stocks the material Inventory needs). Each suite keeps its own report folder under reports/pm-flow/.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const SUITES = [
  // 26 Nov 2026: all smoke suites first (as in the overnight run of 25–26 Nov), then the regression suites.
  { suite: 'pl-smoke', npm: 'procurement:smoke', title: 'Procurement Log smoke' },
  { suite: 'smoke', npm: 'pm:smoke', title: 'Project Management smoke' },
  { suite: 'app-smoke', npm: 'modules:smoke', title: 'Other modules smoke' },
  { suite: 'new-pages', npm: 'new-pages', title: 'New pages smoke (My Work, Loads, Messages, NCRs, EPD Tracker, TOV, Imports)' },
  // The new Procurement Log "Inventory" tab runs on NeuralRays_Demo (it does not load on heavy-data NRVC_Hall); one
  // record per run ("INV <YYMMDD-HHMM>"), user rule of 25 Nov 2026.
  { suite: 'inv-tab', npm: 'inv-tab', title: 'Inventory tab (NeuralRays_Demo)', env: { SCP_PROJECT_NAME: 'NeuralRays_Demo', SCP_PL_SITE: 'Location 1' } },
  { suite: 'app-regression', npm: 'modules:regression', title: 'Other modules regression' },
  { suite: 'tickets', npm: 'tickets:regression', title: 'Ticket regression (BUGS)' },
  { suite: 'regression', npm: 'pm:regression', title: 'Project Management regression part 1' },
  { suite: 'pl-regression2', npm: 'procurement:regression2', title: 'Procurement Log regression part 2' },
  { suite: 'regression2', npm: 'pm:regression2', title: 'Project Management regression part 2' },
  { suite: 'pl-regression', npm: 'procurement:regression', title: 'Procurement Log regression part 1' },
  // inv-regression (old Inventory Management page, removed 24 Nov 2026) is replaced by inv-tab above.
  { suite: 'pl-regression3', npm: 'procurement:regression3', title: 'Procurement Log regression part 3' },
  // FDI-REG-06…10 need an "Auditor Not Yet Assigned" inspection that Procurement Log part 3 creates (new material →
  // delivery → GRN → FDI row). Other modules runs first, before that record exists, so these cases always skipped there;
  // they run again here, right after part 3. Select with --only=fdi-followup.
  { suite: 'app-regression', key: 'fdi-followup', npm: 'modules:regression', title: 'FDI follow-up (after Procurement Log part 3)',
    only: 'FDI-REG-06,FDI-REG-07,FDI-REG-08,FDI-REG-09,FDI-REG-10' },
  // Added 22 Nov 2026. FDI settings needs the free run inspections that Procurement Log part 3 creates; the Configuration
  // Options suite switches Pre-Shipping / GRN (restored) and seeds the next alert batch; the role suite only reads.
  // Not part of the regular run (they create a user or delete run data each time):
  // fresh-project, pm-decisions SITE-07 – run them on their own when needed.
  { suite: 'fdi-settings', npm: 'fdi-settings', title: 'FDI settings → inspection form' },
  { suite: 'cfg-live', npm: 'cfg-live', title: 'Configuration Options live effects (Pre-Shipping, GRN, alert batch)' },
  { suite: 'roles', npm: 'roles', title: 'Role-based access (read-only)' },
  // Added 2 Dec 2026 (user decisions): the column-order case of pm-decisions (order restored at the end) and MM-11 – does
  // the app wrongly allow deleting a material that is in use (run-owned material only). SITE-07 stays out.
  { suite: 'pm-decisions', key: 'plc-order', npm: 'pm-decisions', title: 'PM decision cases (PM-REG-PLC-06 column order, PM-REG-MM-11 in-use material delete)',
    only: 'PMD-SETUP,PM-REG-PLC-06,PM-REG-MM-11' },
  // User 2 Dec 2026: PM-REG-ROLE-02 / ROLE-06 join the regular run (test role only; the Supplier account is always put back).
  // ROLE-22 reuses one "SCP Auto Test …" project (user, 2 Dec 2026) and creates nothing once it exists.
  // ROLE-13 reuses ONE test user (pm.role13@yopmail.com, invited once on 2 Dec 2026 – listed as INVITED on a later page
  // of the project users) and only checks it; it invites again only if the user is gone.
  { suite: 'roles-write', key: 'roles-write', npm: 'roles-write', title: 'Role access – admin changes (PM-REG-ROLE-02, ROLE-06, ROLE-13, ROLE-22)',
    only: 'ROLEW-SETUP,PM-REG-ROLE-02,PM-REG-ROLE-06,PM-REG-ROLE-13,PM-REG-ROLE-22,ROLEW-RESTORE' },
  { suite: 'ana-ent', npm: 'ana-ent', title: 'Analytics and Enterprise validation' },
  { suite: 'p1', npm: 'p1', title: 'P1 redesign regression (Dashboard urgent issues, PL views, User Management, Supplier List)' },
  { suite: 'p2', npm: 'p2', title: 'P2 modules regression (Documents, EPD Tracker, Shipments, Aggregate Stats)' },
  { suite: 'loads', npm: 'loads', title: 'Loads regression (All Loads, Build load, Unallocated Deliveries, Discrepancies – read-only)' },
  { suite: 'np-e2e', npm: 'np-e2e', title: 'New pages E2E (load → expected → receive → discrepancies → NCR; smoke chain + regression)' },
  { suite: 'my-work', npm: 'my-work', title: 'My Work regression (glance, 6 sections, task actions, Supplier view)' },
  { suite: 'tov-epd', npm: 'tov-epd', title: 'TOV Analytics + EPD Tracker regression (forecast, payment terms, invoiced/outflow, EPD settings)' },
  { suite: 'import-rebuild', npm: 'import-rebuild', title: 'Excel Import + Inventory Rebuild (NeuralRays_Demo) + Messages', env: { SCP_PROJECT_NAME: 'NeuralRays_Demo', SCP_PL_SITE: 'Location 1' } },
  { suite: 'e2e-smoke', npm: 'e2e:smoke', title: 'E2E smoke (TC-01 … TC-26, incl. Enterprise and International Shipments)' }
];
const args = process.argv.slice(2);
const only = ((args.find(a => a.startsWith('--only=')) || '').slice(7)).split(',').filter(Boolean);
const chosen = SUITES.filter(s => !only.length || only.includes(s.key || s.suite));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.join(root, 'reports', `full-regression-${stamp}`);
fs.mkdirSync(out, { recursive: true });
const pmDir = path.join(root, 'reports', 'pm-flow');
const plan = { startedAt: new Date().toISOString(), suites: [] };
const save = () => fs.writeFileSync(path.join(out, 'suites.json'), JSON.stringify(plan, null, 2));
console.log(`SCP full regression → ${out}\nSuites: ${chosen.map(s => s.suite).join(' → ')}`);

for (const s of chosen) {
  const before = new Set(fs.existsSync(pmDir) ? fs.readdirSync(pmDir) : []);
  const entry = { ...s, startedAt: new Date().toISOString() };
  plan.suites.push(entry); save();
  console.log(`\n==================== ${s.title} (${s.suite}) – ${new Date().toLocaleTimeString('en-GB')} ====================`);
  const res = spawnSync('node', [path.join('scripts', 'run-pm-flow.js'), s.suite, ...(s.only ? [`--only=${s.only}`] : []),
    ...(args.includes('--headless') ? ['--headless'] : [])],
    { cwd: root, stdio: 'inherit', shell: false, env: { ...process.env, ...(s.env || {}), PM_FLOW_VIDEO: process.env.PM_FLOW_VIDEO || 'on', PM_FLOW_STEP_SHOTS: process.env.PM_FLOW_STEP_SHOTS || 'on' } });
  const fresh = fs.readdirSync(pmDir).filter(d => !before.has(d) && d.startsWith(`${s.suite}-`)).sort();
  entry.reportDir = fresh.length ? path.join(pmDir, fresh[fresh.length - 1]) : null;
  entry.exitCode = res.status; entry.finishedAt = new Date().toISOString();
  if (!entry.reportDir) entry.note = 'no report folder was created';
  save();
}
// ENT-REG-01 (2 Dec 2026): the Enterprise suite's open-submittal reconciliation (BUGS-325 oracle) runs as evidence and is
// passed to the report (config/scp-covered-by.js maps it to ENT-REG-01). Select alone with --only=enterprise-evidence.
const evidence = [];
if (!only.length || only.includes('enterprise-evidence')) {
  console.log(`\n==================== Enterprise evidence (ENT-REG-01) – ${new Date().toLocaleTimeString('en-GB')} ====================`);
  const json = path.join(out, 'enterprise-playwright.json');
  spawnSync('npx', ['playwright', 'test', 'tests/regression/enterprise/scp-enterprise-view.spec.js', '-g', '"independent Procurement open-submittal reconciliation"', '--reporter=json'],
    { cwd: root, shell: true, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: json } });
  if (fs.existsSync(json)) {
    const dir = path.join(out, 'evidence', 'enterprise');
    spawnSync('node', [path.join('scripts', 'playwright-evidence.js'), json, dir, '--map=open-submittal reconciliation=ENT-ORACLE-RECON'], { cwd: root, stdio: 'inherit' });
    evidence.push(`--evidence=${dir}`);
  }
}
plan.finishedAt = new Date().toISOString(); save();
const pdf = spawnSync('node', [path.join('scripts', 'full-regression-pdf.js'), out], { cwd: root, stdio: 'inherit' });
// Human-readable list of every Failed, Blocked and Skipped test case, module by module (NON_PASSED_TEST_CASES.md).
spawnSync('node', [path.join('scripts', 'non-pass-report.js'), out, ...evidence], { cwd: root, stdio: 'inherit' });
// Both readable lists as A4 PDFs as well (Failed/Blocked/Skipped, and Known Defect cases with their flows).
for (const [file, title] of [['NON_PASSED_TEST_CASES', 'SCP Failed / Blocked / Skipped test cases'], ['KNOWN_DEFECT_TEST_CASES', 'SCP Known Defect test cases']]) {
  const md = path.join(out, `${file}.md`);
  if (fs.existsSync(md)) spawnSync('node', [path.join('scripts', 'md-to-pdf.js'), md, `--title=${title}`], { cwd: root, stdio: 'inherit' });
}
console.log(`\nFull regression finished. Folder: ${out}${pdf.status === 0 ? '' : ' (PDF generation failed – rerun: node scripts/full-regression-pdf.js <folder>)'}`);
for (const e of plan.suites) {
  const v = e.reportDir && ['run.mp4', 'e2e-run.mp4'].map(x => path.join(e.reportDir, x)).find(x => fs.existsSync(x));
  console.log(`  ${e.suite.padEnd(15)} exit ${e.exitCode}  ${v ? `video ${v}` : 'no video'}`);
}
