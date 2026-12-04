#!/usr/bin/env node
// Builds the client reports for a run:
//   SCP_<label>_Results.pdf      A4 portrait – overall result, module-wise summary, every test case by module, defects
//   SCP_<label>_Test_Cases.pdf   A4 landscape – every test case: No, Module, Sub-module, Description, Steps,
//                                Expected result, Actual result, Status
//   SCP_<label>_Test_Cases.xlsx  the same test cases as an Excel sheet
// Usage: node scripts/reports/build-reports.js <run folder> [--label="E2E Full Regression"]
//   <run folder> = reports/full-regression-<timestamp> (has suites.json) or one suite folder reports/suites/<suite>-<timestamp>.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { KNOWN_DEFECTS } = require('../../config/scp-known-defects');
const { COVERED_BY } = require('../../config/scp-covered-by');
const { classify, isHelper, order } = require('../../config/report-modules');
const PLAIN = require('../../config/scp-plain-language.json');

const args = process.argv.slice(2);
const dir = path.resolve(args.find(a => !a.startsWith('--')) || '');
const label = (args.find(a => a.startsWith('--label=')) || '--label=Test Run').slice(8);
const fileLabel = label.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

// ---------- load the run ----------
let plan;
if (fs.existsSync(path.join(dir, 'suites.json'))) plan = JSON.parse(fs.readFileSync(path.join(dir, 'suites.json'), 'utf8'));
else if (fs.existsSync(path.join(dir, 'results.json'))) {
  const r = JSON.parse(fs.readFileSync(path.join(dir, 'results.json'), 'utf8'));
  plan = { startedAt: r.startedAt, finishedAt: r.finishedAt, suites: [{ key: path.basename(dir).replace(/-\d{4}-\d\d-\d\dT.*$/, ''), title: r.suite, reportDir: dir }] };
} else { console.error(`No suites.json or results.json in ${dir}`); process.exit(2); }

const clean = v => String(v ?? '').replace(/\x1b\[[0-9;]*m/g, '').replace(/([\w.+-])[\w.+-]*@([\w-]+(\.[\w-]+)+)/g, '$1***@$2').replace(/\s+/g, ' ').trim();
const byKey = new Map();
let environment = {};
for (const s of plan.suites) {
  const file = s.reportDir && path.join(s.reportDir, 'results.json');
  if (!file || !fs.existsSync(file)) continue;
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  environment = { ...r.environment, ...environment };
  const key = s.suite || s.key;
  for (const sc of r.scenarios || []) {
    const k = `${key}|${sc.id}`;
    if (byKey.has(k) && sc.status === 'Skipped') continue; // a selective re-run lists unselected cases as Skipped
    byKey.set(k, { ...sc, suiteKey: key, suiteTitle: s.title || r.suite });
  }
}
// The same case id in several suites (a follow-up run of a few cases): keep the executed result.
{
  const ids = new Map();
  for (const [k, it] of byKey) ids.set(it.id, [...(ids.get(it.id) || []), k]);
  for (const ks of ids.values()) if (ks.length > 1) {
    const ran = ks.filter(k => byKey.get(k).status !== 'Skipped');
    for (const k of (ran.length ? ks.filter(k => !ran.includes(k)).concat(ran.slice(0, -1)) : ks.slice(0, -1))) byKey.delete(k);
  }
}
// Skipped cases whose check is carried out by another case: they take that case's result.
for (const c of COVERED_BY) {
  const it = [...byKey.values()].find(x => x.id === c.id && x.status === 'Skipped');
  if (!it) continue;
  const checks = c.by.map(ref => {
    const src = [...byKey.values()].find(x => x.id === ref.id);
    const st = src && ref.step ? (src.steps || []).find(e => ref.step.test(e.name)) : null;
    return { id: ref.id, status: !src ? 'not run' : ref.step ? (st ? st.status : 'not found') : src.status, defect: ref.step ? st && st.defect : src && (src.defects || [])[0] };
  });
  if (checks.every(x => x.status === 'Passed')) { it.status = 'Passed'; it.coveredBy = checks.map(x => x.id); }
  else if (checks.every(x => ['Passed', 'Known Defect'].includes(x.status))) { it.status = 'Known Defect'; it.defects = checks.map(x => x.defect).filter(Boolean); it.coveredBy = checks.map(x => x.id); }
}

// ---------- build the test case rows ----------
const split = n => { const i = String(n).indexOf('→'); return i < 0 ? [clean(n), ''] : [clean(n.slice(0, i)), clean(n.slice(i + 1))]; };
const cleanTitle = t => clean(t).replace(/^\[[^\]]+\]\s*/, '');
const errOf = st => clean(((st.attempts || []).slice(-1)[0] || {}).error || '').replace(/ Call log:.*$/, '')
  .replace(/expect\((received|locator)\)\.\w+\((expected)?\)( \/\/ [\w ]+)?( failed)?/g, '').replace(/^Error: /, '').trim();
const observed = st => [...new Set(clean(st.reason).replace(/^Observed: /, '').split(/ · Observed: /).filter(Boolean))];
const short = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const defectTitle = id => { const d = KNOWN_DEFECTS.find(x => x.id === id); return d ? `${id} – ${typeof d.title === 'string' ? d.title : clean(d.summary).split('. ')[0]}` : id; };
const MARK = { Passed: '✔', Failed: '✖', 'Known Defect': '⚠', Blocked: '–', Skipped: '–' };

function actualOf(c, steps) {
  const stop = steps.findIndex(s => ['Failed', 'Known Defect'].includes(s.status));
  const obs = steps.flatMap(observed).slice(0, 3).map(o => short(o, 180));
  if (c.coveredBy) return `Checked by ${c.coveredBy.join(', ')}: ${c.status === 'Passed' ? 'worked as expected' : 'known defect'}.`;
  switch (c.status) {
    case 'Passed': return `Worked as expected.${obs.length ? ` Observed: ${obs.join(' · ')}` : ''}`;
    case 'Known Defect': {
      const ids = c.defects && c.defects.length ? c.defects : [...new Set(steps.map(s => s.defect).filter(Boolean))];
      const at = stop >= 0 ? ` At step ${stop + 1}: ${short(errOf(steps[stop]).split(' Expected')[0], 260)}` : '';
      return `Known defect ${ids.map(defectTitle).join('; ')}.${at}`;
    }
    case 'Failed': {
      if (stop < 0) return 'Did not work as expected.';
      return `Step ${stop + 1} did not work: ${short(errOf(steps[stop]).split(' Expected')[0], 320)}${obs.length ? ` (Observed: ${obs.join(' · ')})` : ''}`;
    }
    case 'Blocked': {
      const b = steps.find(s => s.status === 'Blocked');
      return `Not run: ${clean(c.reason || (b && b.reason) || 'a required earlier step did not complete')}`;
    }
    default: return `Not run: ${clean(c.reason) || 'not selected in this run'}`;
  }
}

const rows = [...byKey.values()].filter(c => !isHelper(c)).map(c => {
  const cls = classify(c);
  const pl = PLAIN[c.id] || {};
  const recorded = (c.steps || []).filter(s => s.name !== 'Scenario body' || s.status !== 'Passed');
  const ran = recorded.some(s => ['Passed', 'Failed', 'Known Defect'].includes(s.status));
  let steps, expected;
  if (ran) {
    steps = recorded.map((s, i) => `${i + 1}. ${split(s.name)[0]} ${MARK[s.status] || ''}`.trim());
    expected = recorded.map((s, i) => `${i + 1}. ${split(s.name)[1] || 'Completes without error.'}`);
  } else {
    steps = (pl.steps || []).map((s, i) => `${i + 1}. ${clean(s)}`);
    expected = (pl.expected || []).map((s, i) => `${i + 1}. ${clean(s)}`);
    if (!steps.length) { steps = recorded.map((s, i) => `${i + 1}. ${split(s.name)[0]}`); expected = recorded.map((s, i) => `${i + 1}. ${split(s.name)[1] || '–'}`); }
  }
  return {
    id: c.id, module: cls.module, submodule: cls.submodule, type: cls.type, suite: c.suiteTitle,
    title: cleanTitle(pl.title || c.title),
    description: clean(pl.description) || `Verifies: ${cleanTitle(c.title)}.`,
    where: [].concat(c.navPath || []).join(' › '),
    steps, expected, actual: actualOf(c, recorded), status: c.status,
    defects: c.status === 'Known Defect' ? (c.defects && c.defects.length ? c.defects : [...new Set(recorded.map(s => s.defect).filter(Boolean))]) : []
  };
}).sort((a, b) => order(a.module) - order(b.module) || a.module.localeCompare(b.module) || a.submodule.localeCompare(b.submodule) || a.id.localeCompare(b.id, 'en', { numeric: true }));
rows.forEach((r, i) => { r.no = i + 1; });

// ---------- summaries ----------
const STATUSES = ['Passed', 'Known Defect', 'Failed', 'Blocked', 'Skipped'];
const count = (list, s) => list.filter(r => r.status === s).length;
const modules = [...new Set(rows.map(r => r.module))];
const total = { all: rows.length }; STATUSES.forEach(s => { total[s] = count(rows, s); });
const pct = (a, b) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '–');
const executed = rows.length - total.Skipped - total.Blocked;
const IST = d => (d ? new Date(new Date(d).getTime() + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + ' IST' : '–');
const dur = (a, b) => { if (!a || !b) return '–'; const m = Math.round((new Date(b) - new Date(a)) / 60000); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const h = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tag = s => `<span class="tag t-${s.replace(' ', '')}">${s}</span>`;
const MEANING = {
  Passed: 'The application worked as expected.',
  'Known Defect': 'The application failed in the way an already-reported defect describes. The defect is with the development team.',
  Failed: 'The application did not behave as expected and no reported defect explains it yet.',
  Blocked: 'The test could not run because something it depends on was not available or an earlier step did not complete.',
  Skipped: 'The test was not run in this execution; the reason is given in the Actual result.'
};
const env = `Application: Supply Chain Planner (staging)${environment.project ? ` · project ${h(environment.project)}` : ''} · browser: Google Chrome`;
const CSS = `body{font-family:'Segoe UI',Arial,sans-serif;font-size:9pt;color:#1d2433;margin:0}
h1{font-size:19pt;margin:0 0 2px;color:#0b4f6c}h2{font-size:12.5pt;color:#0b4f6c;margin:16px 0 6px;border-bottom:2px solid #0b4f6c;padding-bottom:2px;page-break-after:avoid}
.sub{color:#555;margin:0 0 10px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #cfd6df;padding:3px 5px;vertical-align:top;text-align:left}
th{background:#e8eef4;font-weight:600}tr{page-break-inside:avoid}thead{display:table-header-group}.n{text-align:center;white-space:nowrap}
.tiles{display:flex;gap:6px;margin:8px 0 4px}.tile{flex:1;border:1px solid #cfd6df;border-radius:4px;padding:6px;text-align:center}.tile b{display:block;font-size:16pt}
.tag{display:inline-block;padding:1px 5px;border-radius:3px;color:#fff;font-size:7.8pt;font-weight:600;white-space:nowrap}
.t-Passed{background:#2e7d4f}.t-KnownDefect{background:#c77700}.t-Failed{background:#c0392b}.t-Blocked{background:#7b3fa0}.t-Skipped{background:#6b7280}
.bar{display:flex;height:10px;border-radius:2px;overflow:hidden;background:#eee;min-width:90px}.bar i{display:block;height:100%}
.c-Passed{background:#2e7d4f}.c-KnownDefect{background:#c77700}.c-Failed{background:#c0392b}.c-Blocked{background:#7b3fa0}.c-Skipped{background:#9ca3af}
.small{font-size:8pt;color:#444}.mod{page-break-before:auto}.note{background:#f3f7fa;border-left:3px solid #0b4f6c;padding:5px 8px;margin:6px 0}`;
const bar = list => `<div class="bar">${STATUSES.map(s => { const n = count(list, s); return n ? `<i class="c-${s.replace(' ', '')}" style="width:${(n / list.length) * 100}%"></i>` : ''; }).join('')}</div>`;

// ---------- Results PDF ----------
let res = `<h1>SCP – ${h(label)}: Test Results</h1>
<p class="sub">${env}<br>Started ${IST(plan.startedAt)} · finished ${IST(plan.finishedAt)} · duration ${dur(plan.startedAt, plan.finishedAt)}</p>
<div class="tiles"><div class="tile">Total<b>${total.all}</b></div>${STATUSES.map(s => `<div class="tile">${tag(s)}<b>${total[s]}</b>${pct(total[s], total.all)}</div>`).join('')}</div>
<p class="small">Pass rate: ${pct(total.Passed, total.all)} of all test cases · ${pct(total.Passed, executed)} of the ${executed} test cases executed (Passed, Known Defect and Failed).</p>
<h2>What the results mean</h2><table>${STATUSES.map(s => `<tr><td style="width:95px">${tag(s)}</td><td>${MEANING[s]}</td></tr>`).join('')}</table>
<h2>Results by module</h2><table><thead><tr><th>#</th><th>Module</th><th class="n">Total</th>${STATUSES.map(s => `<th class="n">${s}</th>`).join('')}<th class="n">Pass %</th><th>Distribution</th></tr></thead>
${modules.map((m, i) => { const l = rows.filter(r => r.module === m); return `<tr><td class="n">${i + 1}</td><td>${h(m)}</td><td class="n"><b>${l.length}</b></td>${STATUSES.map(s => `<td class="n">${count(l, s) || '–'}</td>`).join('')}<td class="n">${pct(count(l, 'Passed'), l.length)}</td><td>${bar(l)}</td></tr>`; }).join('')}
<tr><td></td><td><b>Total</b></td><td class="n"><b>${total.all}</b></td>${STATUSES.map(s => `<td class="n"><b>${total[s]}</b></td>`).join('')}<td class="n"><b>${pct(total.Passed, total.all)}</b></td><td>${bar(rows)}</td></tr></table>`;
const defectIds = [...new Set(rows.flatMap(r => r.defects))];
if (defectIds.length) {
  res += `<h2>Known defects found in this run</h2><table><thead><tr><th style="width:80px">Defect</th><th>Description</th><th style="width:28%">Test cases</th></tr></thead>
${defectIds.sort().map(id => { const d = KNOWN_DEFECTS.find(x => x.id === id) || {}; return `<tr><td><b>${h(id)}</b></td><td>${h(clean(d.summary || d.title || ''))}</td><td class="small">${rows.filter(r => r.defects.includes(id)).map(r => h(r.id)).join(', ')}</td></tr>`; }).join('')}</table>`;
}
res += `<p class="note">The detailed steps, expected and actual result of every test case are in the companion document “SCP – ${h(label)}: Test Cases”. The numbers (No.) are the same in both documents.</p>`;
for (const m of modules) {
  const l = rows.filter(r => r.module === m);
  res += `<h2 class="mod">${h(m)} <span class="small">(${l.length} test cases · ${STATUSES.filter(s => count(l, s)).map(s => `${s} ${count(l, s)}`).join(' · ')})</span></h2>
<table><thead><tr><th class="n" style="width:30px">No.</th><th style="width:88px">Test case ID</th><th style="width:20%">Sub-module</th><th>Test case</th><th style="width:72px">Status</th></tr></thead>
${l.map(r => `<tr><td class="n">${r.no}</td><td>${h(r.id)}</td><td>${h(r.submodule)}</td><td>${h(r.title)}${r.status !== 'Passed' ? `<div class="small">${h(short(r.actual, 260))}</div>` : ''}</td><td>${tag(r.status)}</td></tr>`).join('')}</table>`;
}

// ---------- Test cases PDF ----------
const list = a => a.length ? a.map(x => `<div>${h(x)}</div>`).join('') : '–';
let tc = `<h1>SCP – ${h(label)}: Test Cases</h1>
<p class="sub">${env} · run of ${IST(plan.startedAt)} · ${total.all} test cases in ${modules.length} modules</p>
<p class="note"><b>How to read this document.</b> <b>Description</b> says what the test case checks. <b>Steps (execution)</b> are the actions carried out in the application, in order; the mark after each step is its result (✔ worked, ✖ did not work, ⚠ known defect, – not run). <b>Expected result</b> lists what each step should show, with the same numbers. <b>Actual result</b> is what happened in this run. <b>Status</b> is the result of the test case (see the Results document for the meaning of each status).</p>
<h2>Modules</h2><table><thead><tr><th>Module</th><th class="n">Test cases</th><th class="n">No.</th></tr></thead>${modules.map(m => { const l = rows.filter(r => r.module === m); return `<tr><td>${h(m)}</td><td class="n">${l.length}</td><td class="n">${l[0].no} – ${l[l.length - 1].no}</td></tr>`; }).join('')}</table>`;
for (const m of modules) {
  const l = rows.filter(r => r.module === m);
  tc += `<h2 class="mod">${h(m)} <span class="small">(${l.length} test cases)</span></h2>
<table class="tc"><thead><tr><th class="n" style="width:46px">No.</th><th style="width:70px">Module</th><th style="width:80px">Sub-module</th><th style="width:17%">Description</th><th style="width:22%">Steps (execution)</th><th style="width:18%">Expected result</th><th>Actual result</th><th style="width:62px">Status</th></tr></thead>
${l.map(r => `<tr><td class="n">${r.no}<div class="small">${h(r.id)}</div></td><td>${h(r.module)}</td><td>${h(r.submodule)}</td><td><b>${h(r.title)}</b><div>${h(r.description)}</div>${r.type ? `<div class="small">Type: ${h(r.type)}</div>` : ''}</td><td>${list(r.steps)}</td><td>${list(r.expected)}</td><td>${h(r.actual)}</td><td>${tag(r.status)}</td></tr>`).join('')}</table>`;
}

// ---------- write ----------
const page = (title, body, extra = '') => `<!doctype html><html><head><meta charset="utf-8"><title>${h(title)}</title><style>${CSS}${extra}</style></head><body>${body}</body></html>`;
const outRes = path.join(dir, `SCP_${fileLabel}_Results.pdf`);
const outTc = path.join(dir, `SCP_${fileLabel}_Test_Cases.pdf`);
const outXlsx = path.join(dir, `SCP_${fileLabel}_Test_Cases.xlsx`);
fs.writeFileSync(path.join(dir, 'test-cases.json'), JSON.stringify({ label, startedAt: plan.startedAt, finishedAt: plan.finishedAt, total, rows }, null, 1));

(async () => {
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch({ channel: 'chrome' });
  for (const [file, title, body, landscape, extra] of [
    [outRes, `SCP – ${label}: Test Results`, res, false, ''],
    [outTc, `SCP – ${label}: Test Cases`, tc, true, '.tc{font-size:7.8pt}.tc td{padding:3px 4px}']
  ]) {
    const html = file.replace(/\.pdf$/, '.html');
    fs.writeFileSync(html, page(title, body, extra));
    const p = await browser.newPage();
    await p.goto('file:///' + html.replace(/\\/g, '/'));
    await p.pdf({ path: file, format: 'A4', landscape, printBackground: true, margin: { top: '12mm', bottom: '14mm', left: '9mm', right: '9mm' },
      displayHeaderFooter: true, headerTemplate: '<span></span>',
      footerTemplate: `<div style="font-size:7.5px;width:100%;padding:0 9mm;color:#777;display:flex;justify-content:space-between"><span>${h(title)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>` });
    await p.close();
    if (!args.includes('--keep-html')) fs.unlinkSync(html);
    console.log(`Written: ${file}`);
  }
  await browser.close();
  const py = spawnSync(process.env.SCP_PYTHON || 'python', [path.join(__dirname, 'test-cases-xlsx.py'), path.join(dir, 'test-cases.json'), outXlsx], { stdio: 'inherit' });
  console.log(py.status === 0 ? `Written: ${outXlsx}` : 'Excel file not written (Python with openpyxl is needed).');
  console.log(`${total.all} test cases · ${STATUSES.map(s => `${s} ${total[s]}`).join(' · ')}`);
})();
