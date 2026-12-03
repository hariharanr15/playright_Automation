// Plain-language PDF of every test case that is NOT Passed (Known Defect, Failed, Blocked, Skipped), module by module,
// with what the case checks, where it is in the app, its steps (action → expected result → what happened) and why it
// did not pass. Results: the full regression folder, then every later PM-flow run in time order (a re-run replaces the
// earlier result of the same case; a partial re-run's "not selected" Skipped entries are ignored).
//
// Usage (from SCP):
//   node scripts/not-passed-pdf.js reports/full-regression-<timestamp> [--notes=<a.json>[,<b.json>]] [--status=Skipped] [--out=<file.pdf>]
// notes.json (optional): { "<case id>": "what happens next" | { "next": "…", "status": "Blocked", "reason": "…" } } –
// a status/reason given here replaces the recorded one (e.g. a case blocked by the environment, or re-classified after triage).
const fs = require('fs');
const path = require('path');
const { KNOWN_DEFECTS } = require('../config/scp-known-defects');
const { COVERED_BY } = require('../config/scp-covered-by');

const args = process.argv.slice(2);
const full = path.resolve(args.find(a => !a.startsWith('--')) || '');
const opt = name => (args.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
// --notes=a.json,b.json: merged per case, later files win field by field. A note may also carry "cat" (a grouping such as
// "Waiting for a decision"), "desc" (what the case checks) and "steps" ([[action, expected], …]) for cases never run.
const notes = {};
for (const f of opt('notes').split(',').filter(Boolean)) for (const [id, n] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))) {
  const o = typeof n === 'string' ? { next: n } : n; notes[id] = { ...(notes[id] || {}), ...o };
}
// --status=Skipped: only the cases with that result (e.g. a report of the skipped cases).
const ONLY = opt('status');
const PLAIN = (() => { try { return require('../config/scp-plain-language.json'); } catch { return {}; } })();
const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const outPdf = path.resolve(opt('out') || path.join('reports', `${ONLY ? ONLY.toUpperCase().replace(/ /g, '_') : 'NOT_PASSED'}_TEST_CASES_${day}.pdf`));

// ---------- runs: full regression suites, then later pm-flow runs ----------
const keyOf = dir => path.basename(dir).replace(/-\d{4}-\d\d-\d\dT.*$/, '');
const stampOf = dir => (path.basename(dir).match(/\d{4}-\d\d-\d\dT[\d-]+Z$/) || [''])[0];
const plan = JSON.parse(fs.readFileSync(path.join(full, 'suites.json'), 'utf8'));
const runs = [];
for (const s of plan.suites || []) if (s.reportDir && fs.existsSync(path.join(s.reportDir, 'results.json'))) runs.push({ key: keyOf(s.reportDir), title: s.title || s.suite, dir: s.reportDir });
const inPlan = new Set(runs.map(r => path.resolve(r.dir)));
const start = stampOf(runs[0] ? runs[0].dir : '') || '';
const pmDir = path.resolve('reports', 'pm-flow');
const later = fs.readdirSync(pmDir).map(d => path.join(pmDir, d))
  .filter(d => fs.existsSync(path.join(d, 'results.json')) && !inPlan.has(path.resolve(d)) && stampOf(d) > start)
  .sort((a, b) => stampOf(a).localeCompare(stampOf(b)));
const titles = Object.fromEntries(runs.map(r => [r.key, r.title]));
for (const d of later) runs.push({ key: keyOf(d), title: titles[keyOf(d)] || keyOf(d), dir: d, rerun: true });

// ---------- merge ----------
const plain = v => String(v ?? '').replace(/\x1b\[[0-9;]*m/g, '').replace(/\s+/g, ' ').trim();
// Playwright's matcher text (expect(received).toBe(expected) …) is dropped: the reader gets the message and the values.
const errOf = st => plain(((st.attempts || []).slice(-1)[0] || {}).error || '').replace(/ Call log:.*$/, '').replace(/expect\((received|locator)\)\.\w+\((expected)?\)( \/\/ [\w ]+)?( failed)?/g, '').replace(/^Error: /, '').replace(/\s+/g, ' ').trim();
const cleanTitle = t => plain(t).replace(/^\[[^\]]+\]\s*/, '');
const defectFor = item => {
  const st = (item.steps || []).find(e => e.status === 'Failed'); const e = st ? errOf(st) : '';
  if (!e) return null;
  return KNOWN_DEFECTS.find(d => d.signature && (d.scenarioIds ? d.scenarioIds.includes(item.id) : (d.modules || []).includes(item.module)) && d.signature.test(e)) || null;
};
const byKey = new Map();
for (const run of runs) {
  const res = JSON.parse(fs.readFileSync(path.join(run.dir, 'results.json'), 'utf8'));
  for (const sc of res.scenarios || []) {
    const k = `${run.key}|${sc.id}`;
    if (byKey.has(k) && sc.status === 'Skipped') continue;
    const item = { ...sc, suite: run.title, runDir: run.dir, rerun: !!run.rerun };
    if (item.status === 'Failed') { const d = defectFor(item); if (d) { item.status = 'Known Defect'; item.defects = [d.id]; const st = item.steps.find(e => e.status === 'Failed'); st.status = 'Known Defect'; st.defect = d.id; } }
    byKey.set(k, item);
  }
}
{ // same case id in several suites: keep the executed one
  const ids = new Map();
  for (const [k, it] of byKey) ids.set(it.id, [...(ids.get(it.id) || []), k]);
  for (const ks of ids.values()) if (ks.length > 1) {
    const ex = ks.filter(k => byKey.get(k).status !== 'Skipped');
    for (const k of (ex.length ? ks.filter(k => byKey.get(k).status === 'Skipped') : ks.slice(0, -1))) byKey.delete(k);
  }
}
for (const c of COVERED_BY) { // skipped cases checked by another case
  const it = byKey.get(`${c.suite}|${c.id}`) || [...byKey.values()].find(x => x.id === c.id && x.status === 'Skipped');
  if (!it || it.status !== 'Skipped') continue;
  const checks = c.by.map(ref => {
    const src = byKey.get(`${ref.suite}|${ref.id}`) || [...byKey.values()].find(x => x.id === ref.id);
    const st = src && ref.step ? (src.steps || []).find(e => ref.step.test(e.name)) : null;
    return { label: ref.id, status: !src ? 'not run' : ref.step ? (st ? st.status : 'not found') : src.status, defect: ref.step ? st && st.defect : src && (src.defects || [])[0] };
  });
  if (checks.every(x => x.status === 'Passed')) it.status = 'Passed';
  else if (checks.every(x => ['Passed', 'Known Defect'].includes(x.status))) { it.status = 'Known Defect'; it.defects = checks.map(x => x.defect).filter(Boolean); it.coveredNote = `Checked by ${checks.map(x => `${x.label} (${x.status})`).join(', ')}`; }
}
for (const it of byKey.values()) { const n = notes[it.id]; if (n && typeof n === 'object') { if (n.status) { it.recorded = it.status; it.status = n.status; } if (n.reason) it.noteReason = n.reason; } }
const next = id => (n => typeof n === 'string' ? n : n && n.next)(notes[id]);
const cases = [...byKey.values()];
const totals = {}; for (const c of cases) totals[c.status] = (totals[c.status] || 0) + 1;
const ORDER = { Failed: 0, Blocked: 1, 'Known Defect': 2, Skipped: 3 };
const list = cases.filter(c => (ONLY ? c.status === ONLY : c.status in ORDER));
if (args.includes('--json')) { console.log(JSON.stringify({ totals, list: list.map(c => [c.id, c.status, c.module, c.suite, path.basename(c.runDir)]) }, null, 1)); process.exit(0); }

// ---------- HTML ----------
const h = v => plain(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const split = n => { const i = String(n).indexOf('→'); return i < 0 ? [n, ''] : [n.slice(0, i), n.slice(i + 1)]; };
const STEP = { Passed: 'Done as expected', Failed: 'Did not work', 'Known Defect': 'Known defect', Blocked: 'Not run', Skipped: 'Not run' };
const WHY = {
  Failed: 'The application did not behave as the test expects, and no registered defect explains it yet.',
  Blocked: 'The case could not run because something it needs was not available.',
  'Known Defect': 'The application failed exactly as an already-registered defect describes. The test is correct; the fix is with the development team.',
  Skipped: 'The case was not run on purpose. The reason below says why.'
};
const defectBox = ids => (ids || []).map(id => { const d = KNOWN_DEFECTS.find(x => x.id === id); return d ? `<div class="defect"><b>${h(d.id)}${d.confirmation === 'pending' ? ' (pending confirmation)' : ''}${d.severity ? ` · ${h(d.severity)}` : ''}: ${h(d.title)}</b><br>${h(d.summary || '')}</div>` : `<div class="defect"><b>${h(id)}</b></div>`; }).join('');
const reasonOf = c => {
  const stop = (c.steps || []).find(s => ['Failed', 'Known Defect'].includes(s.status)) || (c.steps || []).find(s => s.status === 'Blocked');
  if (c.status === 'Skipped' || !stop) return plain(c.reason) || (stop && plain(stop.reason)) || 'No reason recorded';
  const obs = [...new Set(plain(stop.reason).replace(/^Observed: /, '').split(/ · Observed: /).filter(Boolean))].join(' · ');
  return `Stopped at: "${plain(split(stop.name)[0])}". ${errOf(stop).split(' Expected')[0].slice(0, 400)}${obs ? ` (Seen: ${obs.slice(0, 400)})` : ''}`;
};
const modules = [...new Set(list.map(c => c.module || 'Other'))].sort();
const count = (arr, s) => arr.filter(c => c.status === s).length;
const COLS = ONLY ? [ONLY] : ['Failed', 'Blocked', 'Known Defect', 'Skipped'];
const catOf = c => (notes[c.id] || {}).cat || '';
const cats = [...new Set(list.map(catOf).filter(Boolean))];
const WHY_LABEL = ONLY === 'Skipped' ? 'Why it was skipped' : 'Why it did not pass';
const TITLE = ONLY === 'Skipped' ? 'SCP – Skipped test cases' : ONLY ? `SCP – ${ONLY} test cases` : 'SCP – Test cases that did not pass';
let body = `<h1>${h(TITLE)}</h1>
<p class="sub">Supply Chain Planner (staging) · results as of ${h(new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16).replace('T', ' '))} IST · full regression of ${h(plan.startedAt.slice(0, 10))} plus the re-runs since</p>
<table class="sum"><tr><th>Result</th><th>Test cases</th><th>What it means</th></tr>
${['Passed', 'Known Defect', 'Failed', 'Blocked', 'Skipped'].map(s => `<tr${ONLY && s !== ONLY ? ' class="dim"' : ''}><td><span class="tag t-${s.replace(' ', '')}">${s}</span></td><td class="n">${totals[s] || 0}</td><td>${s === 'Passed' ? 'Worked as expected (not listed in this document).' : h(WHY[s])}${ONLY && s !== ONLY && s !== 'Passed' ? ' (not listed in this document)' : ''}</td></tr>`).join('')}
<tr><td><b>Total</b></td><td class="n"><b>${cases.length}</b></td><td></td></tr></table>
<h2>This document lists ${list.length} test cases</h2>
${cats.length ? `<table class="sum"><tr><th>Why skipped (group)</th><th>Test cases</th><th>Cases</th></tr>${cats.map(g => { const a = list.filter(c => catOf(c) === g); return `<tr><td><b>${h(g)}</b></td><td class="n">${a.length}</td><td>${a.map(c => h(c.id)).join(', ')}</td></tr>`; }).join('')}</table>` : ''}
<table class="sum"><tr><th>Module</th>${COLS.length > 1 ? COLS.map(s => `<th>${s}</th>`).join('') : ''}<th>Total</th></tr>
${modules.map(m => { const a = list.filter(c => (c.module || 'Other') === m); return `<tr><td>${h(m)}</td>${COLS.length > 1 ? COLS.map(s => `<td class="n">${count(a, s) || '–'}</td>`).join('') : ''}<td class="n"><b>${a.length}</b></td></tr>`; }).join('')}</table>
<p class="hint">How to read a case: <b>What it checks</b> is the purpose; <b>Where</b> is the menu path; the steps table shows each action, the expected result and ${ONLY === 'Skipped' ? 'that it was not run' : 'what happened'}; <b>${WHY_LABEL}</b> gives the reason; <b>Next step</b> (when shown) says what is still to be done.</p>`;
for (const m of modules) {
  const a = list.filter(c => (c.module || 'Other') === m).sort((x, y) => ORDER[x.status] - ORDER[y.status] || String(x.id).localeCompare(String(y.id)));
  body += `<h2 class="mod">${h(m)} <span>(${a.length})</span></h2>`;
  for (const c of a) {
    // A case that never ran has no recorded steps: take the planned steps from the notes or the plain-language catalogue.
    const n = notes[c.id] || {}; const pl = PLAIN[c.id] || {};
    const planned = (n.steps || (pl.steps || []).map((a, i) => [a, (pl.expected || [])[i] || ''])).map(([a, e]) => ({ name: e ? `${a} → ${e}` : a, status: 'Skipped' }));
    const recorded = (c.steps || []).filter(s => s.status !== 'Skipped' || !planned.length);
    const shown = recorded.length ? recorded : planned;
    const steps = shown.map((s, i) => { const [act, exp] = split(s.name); return `<tr><td class="n">${i + 1}</td><td>${h(act)}</td><td>${h(exp) || '–'}</td><td><span class="st s-${String(s.status).replace(' ', '')}">${STEP[s.status] || h(s.status)}</span></td></tr>`; }).join('');
    const what = n.desc || pl.description || cleanTitle(c.title);
    body += `<div class="case"><div class="ch"><span class="tag t-${c.status.replace(' ', '')}">${c.status}</span> <b>${h(c.id)}</b> – ${h(cleanTitle(c.title))}${n.cat ? ` <span class="cat">${h(n.cat)}</span>` : ''}</div>
<table class="kv"><tr><td>What it checks</td><td>${h(what)}${c.type ? ` <i>(${h(c.type)} test)</i>` : ''}</td></tr>
<tr><td>Module</td><td>${h(c.module)}${c.submodule && !/^(Positive|Negative|Integration|Setup|Bulk Edit|Deferred|Edge|Smoke|Regression)$/i.test(c.submodule) ? ` › ${h(c.submodule)}` : ''}</td></tr>
${c.navPath ? `<tr><td>Where</td><td>${h([].concat(c.navPath).join(' › '))}</td></tr>` : ''}
<tr><td>Test suite</td><td>${h(c.suite)}${c.rerun ? ' (result from a re-run)' : ''}</td></tr>
<tr><td>${c.status === 'Skipped' ? 'Why it was skipped' : 'Why it did not pass'}</td><td>${h(c.noteReason || c.coveredNote || reasonOf(c))}</td></tr>
${next(c.id) ? `<tr><td>Next step</td><td><b>${h(next(c.id))}</b></td></tr>` : ''}</table>
${c.status === 'Known Defect' ? defectBox(c.defects) : ''}
${steps ? `<table class="steps"><tr><th>#</th><th>Action</th><th>Expected result</th><th>Result</th></tr>${steps}</table>` : ''}</div>`;
  }
}
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
body{font-family:Segoe UI,Arial,sans-serif;font-size:9.5pt;color:#1d2433;margin:0}
h1{font-size:18pt;margin:0 0 4px;color:#0b5d55} .sub{color:#555;margin:0 0 12px} h2{font-size:12.5pt;color:#0b5d55;margin:16px 0 6px}
h2.mod{border-bottom:2px solid #0b5d55;padding-bottom:3px;page-break-after:avoid;margin-top:20px} h2.mod span{color:#777;font-weight:normal}
table{border-collapse:collapse;width:100%} td,th{border:1px solid #d5d9e0;padding:4px 6px;vertical-align:top;text-align:left} th{background:#eef2f5}
.sum{margin-bottom:8px} .n{text-align:center;white-space:nowrap} .hint{background:#f5f8fa;border-left:3px solid #0b5d55;padding:6px 8px}
.case{border:1px solid #c9ced6;border-radius:4px;margin:0 0 10px;padding:6px;page-break-inside:avoid} .ch{font-size:10.5pt;margin-bottom:5px}
.kv td:first-child{width:140px;background:#f7f8fa;font-weight:600} .steps{margin-top:5px;font-size:8.6pt} .steps th:first-child{width:20px} .steps td:last-child{white-space:nowrap}
.dim td{color:#999} .cat{display:inline-block;margin-left:6px;padding:1px 6px;border:1px solid #9aa3ad;border-radius:3px;font-size:8.3pt;color:#444}
.defect{background:#fff6e5;border:1px solid #f0c36d;padding:5px 7px;margin-top:5px;font-size:8.8pt}
.tag{display:inline-block;padding:1px 6px;border-radius:3px;color:#fff;font-size:8.5pt;font-weight:600}
.t-Passed{background:#2e8b57}.t-KnownDefect{background:#c77700}.t-Failed{background:#c0392b}.t-Blocked{background:#7b3fa0}.t-Skipped{background:#6b7280}
.st{font-weight:600}.s-Passed{color:#2e8b57}.s-Failed{color:#c0392b}.s-KnownDefect{color:#c77700}.s-Blocked,.s-Skipped{color:#6b7280}
</style></head><body>${body}</body></html>`;
const htmlFile = outPdf.replace(/\.pdf$/i, '.html');
fs.writeFileSync(htmlFile, html);
(async () => {
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage(); await page.goto('file:///' + htmlFile.replace(/\\/g, '/'));
  await page.pdf({ path: outPdf, format: 'A4', margin: { top: '12mm', bottom: '14mm', left: '10mm', right: '10mm' }, printBackground: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#888">${TITLE.replace(/&/g, '&amp;').replace(/</g, '&lt;')} · page <span class="pageNumber"></span> of <span class="totalPages"></span></div>` });
  await browser.close(); if (!args.includes("--keep-html")) fs.unlinkSync(htmlFile);
  console.log(`${outPdf} · ${list.length} cases · ${JSON.stringify(totals)}`);
})();
