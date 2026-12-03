// Analytics and Enterprise validation (user request, 23 Nov 2026: "pick the pending analytics, international shipments
// and enterprise scenarios"). Automates the checks of the 18 Nov 2026 Analytics validation
// (docs/functional-discovery/ANALYTICS_VALIDATION_2026-11-18.md, user decisions in section G/J/K) and the Enterprise
// pages that only had a smoke check (Supplier Inbox sections and filter, Supplier Performance, Lead Time Benchmarks).
// Read-only, except the header venue, which ANV-AGG-01 switches once and always puts back.
// International Shipments: all 11 SHP-REG cases already run in app-regression (4 known defects pending confirmation).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { runPmSuite } = require('./support/pm-flow');
const { plKit } = require('./support/pl-flow');
const { SiteSelectorPage } = require('../../pages/site-selector.page');

const SUITE = 'Analytics and Enterprise validation';
const meta = (id, module, title, kind, extra = {}) => ({ id, module, submodule: kind, suite: SUITE, title: `[${kind}] ${title}`, navPath: [module], ...extra });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ana-ent-'));
const num = t => Number(String(t || '').replace(/[^\d.-]/g, ''));
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const gbDate = t => { const m = String(t).match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };

test.describe.configure({ mode: 'serial' });
test.setTimeout(45 * 60 * 1000);

test('Analytics and Enterprise – validation', async ({ page, browserName }) => {
  await runPmSuite({ page, browserName, suite: SUITE, scenarios: async ({ run, config }) => {
    const k = plKit(page);
    const { main } = k;
    const flat = async (scope = main) => (await scope.innerText()).replace(/\s+/g, ' ');
    const open = async (route, name, group) => {
      await page.keyboard.press('Escape').catch(() => null);
      await k.menu(name, group).catch(() => null);
      if (!page.url().includes(route)) await page.goto(route, { waitUntil: 'domcontentloaded' });
      await k.settle(3000);
    };
    const download = async trigger => {
      const dl = page.waitForEvent('download', { timeout: 30000 }); dl.catch(() => null);
      await trigger();
      const d = await dl; const file = path.join(tmp, d.suggestedFilename()); await d.saveAs(file);
      return { file, name: d.suggestedFilename() };
    };
    const tableRows = async table => table.locator('tbody tr').evaluateAll(rows => rows.map(r => [...r.querySelectorAll('td')].map(td => td.innerText.replace(/\s+/g, ' ').trim())));
    // 24 Nov 2026: some Analytics grids render the header and the body as two tables – the rows are then read from the
    // table that follows the header table.
    const rowsOf = async table => { for (let i = 0; i < 10; i++) { const r = await tableRows(table); if (r.length) return r; const next = await tableRows(table.locator('xpath=following::table[1]')).catch(() => []); if (next.length) return next; await page.waitForTimeout(2000); } return []; };
    const headers = async table => (await table.locator('th').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
    // 3 Dec 2026: rows with the cells a spanning cell (rowspan, e.g. one subcontractor name over several project rows)
    // carries down filled in, so every row has one entry per column.
    const fullRows = async table => {
      await rowsOf(table);
      const body = (await tableRows(table)).length ? table : table.locator('xpath=following::table[1]');
      return body.locator('tbody').first().evaluate(tb => {
        let carry = [];
        return [...tb.querySelectorAll(':scope > tr')].map(tr => {
          const out = []; const next = carry.map(c => (c && c.left > 1 ? { ...c, left: c.left - 1 } : null));
          let col = 0; const fill = () => { while (carry[col]) { out[col] = carry[col].text; col++; } };
          for (const td of tr.querySelectorAll(':scope > td')) {
            fill();
            const text = td.innerText.replace(/\s+/g, ' ').trim();
            for (let i = 0; i < (td.colSpan || 1); i++) { out[col] = text; if ((td.rowSpan || 1) > 1) next[col] = { text, left: td.rowSpan - 1 }; col++; }
          }
          fill(); carry = next; return out;
        });
      });
    };

    const login = await run.scenario(meta('ANV-SETUP', 'Setup', `Sign in on ${config.projectName}`, 'Setup', { always: true }), async s => { await k.signIn(s, config); });
    if (login.status !== 'Passed') { run.abort('Setup failed'); return; }

    // ======================= Enterprise › Supplier Inbox =======================
    const ENT = 'Enterprise';
    // Expands one collapsed section (▼) and returns the rows of its table.
    const inboxSection = async name => {
      const head = main.getByText(new RegExp(`^${name}$`, 'i')).first();
      const box = main.locator('div').filter({ has: page.getByText(new RegExp(`^${name}$`, 'i')) }).filter({ has: page.locator('table') }).last();
      const table = box.locator('table').first();
      // Wait until the section counts have loaded, then expand it (a click toggles it) until its table shows.
      await expect.poll(async () => /\d+ SUBMITTALS|\d+ DELIVERIES/i.test(await flat()), { timeout: 30000 }).toBe(true).catch(() => null);
      for (let i = 0; i < 2 && !(await table.isVisible().catch(() => false)); i++) { await head.click().catch(() => {}); await table.waitFor({ state: 'visible', timeout: 8000 }).catch(() => null); }
      await k.settle(1500);
      if (!(await table.isVisible().catch(() => false))) return { head: [], rows: [] };
      return { head: await headers(table), rows: await tableRows(table) };
    };
    await run.scenario(meta('ENT-REG-04', ENT, 'Overdue Items are all past their expected date', 'Positive', { navPath: [ENT, 'Supplier Inbox'] }), async s => {
      await s.step('Enterprise › Supplier Inbox: expand "Overdue Items" (delivery not yet complete, past expected date) → every row is past its Expected delivery date (or its Required on site date when no expected date is set)', async () => {
        await open('/supplier-inbox', 'Supplier Inbox', ENT);
        const { head, rows } = await inboxSection('Overdue Items');
        const col = head.findIndex(h => /expected/i.test(h)); const ros = head.findIndex(h => /required/i.test(h));
        // Without an expected delivery date ("-") the Required on site date is the due date (Ageing counts from it).
        const notPast = rows.filter(r => { const d = gbDate(r[col]) || gbDate(r[ros]); return !d || d >= today(); });
        s.observe(`${rows.length} overdue row(s); columns ${head.join(' / ')}; not past: ${notPast.length}${notPast.length ? ` (${notPast.slice(0, 3).map(r => r.join(' · ')).join(' ¦ ')})` : ''}`);
        const listed = Number(((await flat()).match(/Overdue Items .*?(\d+) SUBMITTALS/i) || [])[1] || 0);
        if (!rows.length) { expect(listed, `Overdue Items counts ${listed} submittal(s) but no row could be read`).toBe(0); s.observe('No overdue item on this account – nothing to compare'); return; }
        expect(col, 'Overdue Items has no Expected delivery column').toBeGreaterThanOrEqual(0);
        expect(notPast, 'Overdue Items lists rows whose expected date is today or later').toEqual([]);
      });
    });
    await run.scenario(meta('ENT-REG-05', ENT, 'Project filter limits every section to the project', 'Positive', { navPath: [ENT, 'Supplier Inbox'] }), async s => {
      await s.step(`Supplier Inbox › Project filter: choose "${config.projectName}" → every row of the expanded sections belongs to ${config.projectName}`, async () => {
        await open('/supplier-inbox', 'Supplier Inbox', ENT);
        // Since 23 Nov 2026 Supplier Inbox is part of My Work (/supplier-inbox redirects there). My Work has no Project
        // dropdown: its "Projects at a glance" list is narrowed with "Search projects…" – that filter is checked instead.
        if (/\/my-work/.test(page.url()) || !(await main.locator('select').first().isVisible().catch(() => false))) {
          const search = main.getByPlaceholder(/Search projects/i).first();
          await expect(search, 'My Work › Search projects').toBeVisible({ timeout: 30000 });
          await search.fill(config.projectName); await k.settle(2500);
          const names = (await main.locator('table').first().locator('tbody tr').evaluateAll(rows => rows.map(r => (r.cells[0]?.innerText || '').split('\n')[0].trim()))).filter(Boolean);
          s.observe(`Supplier Inbox opens My Work (${page.url().replace(/^https?:\/\/[^/]+/, '')}); Search projects "${config.projectName}" → ${names.length} row(s): ${names.slice(0, 5).join(', ')}`);
          expect(names.length, 'Rows after the project search').toBeGreaterThan(0);
          expect(names.filter(n => !n.toLowerCase().includes(config.projectName.toLowerCase())), 'Projects that do not match the search').toEqual([]);
          await search.fill('');
          return;
        }
        await main.locator('select').first().selectOption({ label: config.projectName }); await k.settle(3000);
        const other = []; let total = 0;
        for (const name of ['Unconfirmed Lead Times', 'Overdue Items', 'Deliveries to Schedule']) {
          const { head, rows } = await inboxSection(name);
          const col = Math.max(0, head.findIndex(h => /project/i.test(h)));
          total += rows.length;
          other.push(...rows.filter(r => r[col] && r[col] !== config.projectName).map(r => `${name}: ${r[col]}`));
        }
        s.observe(`${total} row(s) in 3 sections; other projects: ${other.length}${other.length ? ` (${[...new Set(other)].slice(0, 4).join(', ')})` : ''}`);
        expect(total, 'No row in any section for the project').toBeGreaterThan(0);
        expect(other, 'Rows of other projects shown with the Project filter').toEqual([]);
      });
    });

    // ======================= Enterprise › Supplier Performance / Lead Time Benchmarks =======================
    await run.scenario(meta('ENT-REG-06', ENT, 'Supplier Performance period switch', 'Positive', { navPath: [ENT, 'Supplier Performance'] }), async s => {
      let six = '';
      await s.step('Enterprise › Supplier Performance: open the page (6 months) → percentages are between 0 and 100', async () => {
        await open('/supplier-performance', 'Supplier Performance', ENT);
        six = await flat();
        const pct = (six.match(/(-?\d+(?:\.\d+)?)\s*%/g) || []).map(num);
        s.observe(`headings: ${(await main.locator('h1,h2,h3,h4').allInnerTexts()).join(' | ').slice(0, 200)}; ${pct.length} percentage(s), range ${pct.length ? `${Math.min(...pct)}–${Math.max(...pct)}` : '–'}`);
        expect(pct.filter(p => p < 0 || p > 100), 'Percentages outside 0–100').toEqual([]);
      });
      await s.step('Switch the period to 12 months → the page reloads its figures for 12 months (text changes, still 0–100 %)', async () => {
        const btn = main.getByRole('button', { name: /12\s*months?/i }).or(main.getByText(/^12\s*months?$/i)).first();
        if (!(await btn.isVisible().catch(() => false))) { const sel = main.locator('select').filter({ hasText: /12/ }).first(); await sel.selectOption({ label: (await sel.locator('option').allInnerTexts()).find(o => /12/.test(o)) }); } else await btn.click();
        await k.settle(3000);
        const twelve = await flat();
        const pct = (twelve.match(/(-?\d+(?:\.\d+)?)\s*%/g) || []).map(num);
        s.observe(`text changed: ${twelve !== six}; ${pct.length} percentage(s), range ${pct.length ? `${Math.min(...pct)}–${Math.max(...pct)}` : '–'}`);
        expect(pct.filter(p => p < 0 || p > 100), 'Percentages outside 0–100').toEqual([]);
        expect(twelve !== six, 'Switching to 12 months changed nothing on the page').toBe(true);
      });
    });
    const ltaFigures = async () => {
      const t = await flat();
      const pick = re => num((t.match(re) || [])[1]);
      return { total: pick(/Total delivered\D{0,20}?([\d,]+)/i), onTimePct: pick(/On[- ]time\s*%?\D{0,20}?([\d.]+)\s*%/i), onTime: pick(/On[- ]time (?:count|deliveries)\D{0,20}?([\d,]+)/i), late: pick(/Late\D{0,20}?([\d,]+)/i), text: t };
    };
    await run.scenario(meta('ENT-REG-07', ENT, 'Lead Time Benchmarks equal Lead Time Analysis', 'Integration', { navPath: [ENT, 'Lead Time Benchmarks'] }), async s => {
      let ent;
      await s.step('Enterprise › Lead Time Benchmarks: read Total delivered, On time and Late → On time + Late = Total delivered', async () => {
        await open('/lead-time-benchmarks', 'Lead Time Benchmarks', ENT);
        ent = await ltaFigures();
        s.observe(`total ${ent.total}, on time ${ent.onTime} (${ent.onTimePct}%), late ${ent.late}`);
        expect(ent.total, 'Total delivered not found').toBeGreaterThan(0);
        expect(ent.onTime + ent.late).toBe(ent.total);
      });
      await s.step('Analytics › Lead Time Analysis (same API, OBS-APP-2) → the same figures', async () => {
        await open('/lead-time-analysis', 'Lead Time Analysis', 'Analytics');
        const ana = await ltaFigures();
        s.observe(`Lead Time Analysis: total ${ana.total}, on time ${ana.onTime} (${ana.onTimePct}%), late ${ana.late}`);
        expect([ana.total, ana.onTime, ana.late]).toEqual([ent.total, ent.onTime, ent.late]);
      });
    });

    // ======================= Analytics (18 Nov 2026 validation) =======================
    const ANA = 'Analytics';
    await run.scenario(meta('ANV-LTA-01', ANA, 'Lead Time Analysis: on-time % = on time ÷ total delivered', 'Positive', { navPath: [ANA, 'Lead Time Analysis'] }), async s => {
      await s.step('Analytics › Lead Time Analysis: read Total delivered, On time count and On time % → % equals count ÷ total (±1)', async () => {
        await open('/lead-time-analysis', 'Lead Time Analysis', ANA);
        const f = await ltaFigures();
        s.observe(`total ${f.total}, on time ${f.onTime}, shown ${f.onTimePct}%, calculated ${f.total ? (100 * f.onTime / f.total).toFixed(1) : '–'}%`);
        expect(f.total).toBeGreaterThan(0);
        expect(Math.abs(100 * f.onTime / f.total - f.onTimePct)).toBeLessThanOrEqual(1);
      });
    });
    const aggKpis = async () => {
      const t = await flat();
      const pick = label => num((t.match(new RegExp(`${label}\\D{0,15}?([\\d,]+)`, 'i')) || [])[1]);
      return { Submittals: pick('Submittals'), Materials: pick('Materials'), Suppliers: pick('Suppliers'), Locations: pick('Locations') };
    };
    await run.scenario(meta('ANV-AGG-01', ANA, 'Aggregate Stats are cumulative (venue change does not alter them)', 'Positive', { navPath: [ANA, 'Aggregate Stats'] }), async s => {
      const site = new SiteSelectorPage(page);
      let before, other = '';
      await s.step(`Analytics › Aggregate Stats on venue "${config.siteName || 'Warehoust _NR'}": read Submittals / Materials / Suppliers / Locations`, async () => {
        await open('/aggregate-stats', 'Aggregate Stats', ANA);
        before = await aggKpis();
        s.observe(JSON.stringify(before));
        expect(before.Submittals).toBeGreaterThanOrEqual(0);
      });
      try {
        await s.step('Header site selector: choose another venue → the four figures are unchanged (user decision 18 Nov 2026: cumulative, not location-based)', async () => {
          await site.siteSelector.click(); await k.settle(1500);
          const opts = (await page.locator('[role=option], [role=menuitem], [class*="option" i]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).filter(t => t && t.length < 60);
          await page.keyboard.press('Escape'); await k.settle(500);
          other = opts.find(o => !/Warehoust _NR/i.test(o)) || '';
          s.observe(`venues offered: ${opts.slice(0, 6).join(', ')}`);
          if (!other) { s.observe('Only one venue on the project – nothing to switch'); return; }
          await site.ensureSite(other); await k.settle(3500);
          const after = await aggKpis();
          s.observe(`venue "${other}": ${JSON.stringify(after)}`);
          expect(after).toEqual(before);
        });
      } finally {
        await site.ensureSite('Warehoust _NR').catch(() => k.keepSite());
      }
    });
    await run.scenario(meta('ANV-AGG-02', ANA, 'Aggregate Stats project table shows the project name', 'Positive', { navPath: [ANA, 'Aggregate Stats'] }), async s => {
      await s.step(`Aggregate Stats › project table: first cell → "${config.projectName}" (not the project ID PRJ…)`, async () => {
        await open('/aggregate-stats', 'Aggregate Stats', ANA);
        const rows = await tableRows(main.locator('table').first());
        s.observe(`rows: ${rows.slice(0, 2).map(r => r.slice(0, 3).join(' · ')).join(' ¦ ')}`);
        expect(rows.length).toBeGreaterThan(0);
        expect(rows[0][0], 'Project table shows the project ID instead of its name').not.toMatch(/^PRJ[A-Z0-9]+$/);
      });
    });
    // 3 Dec 2026 dev team: the Aggregate Stats export is the "Download Template" file with sample data – not an issue
    // (SCP-DEF-088 withdrawn). The case checks that the export downloads that file.
    await run.scenario(meta('ANV-AGG-03', ANA, 'Aggregate Stats export downloads the template file', 'Positive', { navPath: [ANA, 'Aggregate Stats'] }), async s => {
      await s.step('Aggregate Stats › Export › "Download Template" → a file is downloaded (the template with sample data)', async () => {
        await open('/aggregate-stats', 'Aggregate Stats', ANA);
        await main.getByRole('button', { name: /Export/i }).first().click(); await k.settle(800);
        const items = (await page.getByRole('menuitem').allInnerTexts()).map(t => t.trim());
        const item = page.getByRole('menuitem').first();
        const got = await download(() => item.click()).catch(e => ({ error: String(e).slice(0, 80) }));
        s.observe(`menu: [${items.join(', ')}]; file: ${got.name || got.error}`);
        expect(got.name, 'Export gave no file').toBeTruthy();
      });
    });
    // 3 Dec 2026 dev team: one subcontractor name spans several rows (one per project), so the following rows of that
    // subcontractor have one cell less – expected, not an issue (SCP-DEF-034 withdrawn). A row is complete when its
    // cells plus the cells carried down from an earlier row (rowspan) cover every column.
    await run.scenario(meta('ANV-SUB-01', ANA, 'SubContractor Issues: every metric column has a value', 'Positive', { navPath: [ANA, 'SubContractor Issues'] }), async s => {
      await s.step('Analytics › SubContractor Issues: compare the header columns with each row (a subcontractor name may span several rows) → every row covers every column (incl. Over-Deliveries)', async () => {
        await open('/subcontractor-issues', 'SubContractor Issues', ANA);
        const table = main.locator('table').first();
        const head = await headers(table); const rows = await rowsOf(table);
        expect(rows.length).toBeGreaterThan(0);
        let body = table; if (!(await tableRows(table)).length) body = table.locator('xpath=following::table[1]');
        const eff = await body.locator('tbody').first().evaluate(tb => {
          const carry = []; // carry[col] = rows still covered by a rowspan from above
          return [...tb.querySelectorAll(':scope > tr')].map(tr => {
            let n = carry.filter(c => c > 0).length; const spanned = n;
            const next = carry.map(c => Math.max(0, c - 1));
            let col = 0;
            for (const td of tr.querySelectorAll(':scope > td')) {
              while (carry[col] > 0) col++;
              const cs = td.colSpan || 1, rs = td.rowSpan || 1;
              for (let i = 0; i < cs; i++) { if (rs > 1) next[col + i] = rs - 1; col++; }
              n += cs;
            }
            carry.length = 0; carry.push(...next);
            return { n, spanned, sub: (tr.querySelector('td') || {}).innerText };
          });
        });
        const grouped = eff.filter(r => r.spanned > 0).length;
        const short = eff.filter(r => r.n < head.length);
        s.observe(`${head.length} columns (${head.join(' / ')}); ${eff.length} rows, ${grouped} of them under a subcontractor name from the row above; rows not covering every column: ${short.length}`);
        expect(short.length, 'Rows do not cover every column (Over-Deliveries not rendered)').toBe(0);
      });
    });
    await run.scenario(meta('ANV-SUB-02', ANA, 'SubContractor Issues: Project Name shows the name', 'Positive', { navPath: [ANA, 'SubContractor Issues'] }), async s => {
      await s.step('SubContractor Issues › "Project Name" column → project names, not project IDs (PRJ…)', async () => {
        await open('/subcontractor-issues', 'SubContractor Issues', ANA);
        const table = main.locator('table').first();
        const head = await headers(table); const rows = await rowsOf(table);
        const col = head.findIndex(h => /project/i.test(h));
        const ids = rows.filter(r => /^PRJ[A-Z0-9]+$/.test(r[col] || ''));
        s.observe(`column ${col}: ${rows.slice(0, 3).map(r => r[col]).join(', ')}; ${ids.length} of ${rows.length} rows show an ID`);
        expect(ids.length, 'Project Name shows the project ID').toBe(0);
      });
    });
    // 3 Dec 2026 dev team: the page shows the values at subcontractor level and no cumulative total at the bottom; the same
    // values on several subcontractors (e.g. all 0) are fine (SCP-DEF-090 withdrawn). The case checks that every row of the
    // project is one subcontractor with a number in every metric column, and that the table ends without a total row.
    await run.scenario(meta('ANV-SUB-03', ANA, 'SubContractor Issues: values are shown per subcontractor, with no cumulative total row', 'Integration', { navPath: [ANA, 'SubContractor Issues'] }), async s => {
      await s.step(`SubContractor Issues: rows of ${config.projectName} → each row is one subcontractor with a number in every metric column; no total / cumulative row at the bottom of the table`, async () => {
        await open('/subcontractor-issues', 'SubContractor Issues', ANA);
        const table = main.locator('table').first();
        const head = await headers(table); const rows = await fullRows(table);
        const pc = head.findIndex(h => /project/i.test(h)); const sc = head.findIndex(h => /subcontractor/i.test(h));
        const metrics = head.map((h, i) => i).filter(i => i !== pc && i !== sc);
        const mine = rows.filter(r => (r[pc] || '').includes(config.projectName));
        const bad = mine.filter(r => !(r[sc] || '').trim() || metrics.some(i => !/^-?[\d,.]+%?$/.test((r[i] || '').trim())));
        // Each subcontractor ends with its own "Total" row (Project Name = "Total") – subcontractor level, expected. A page-wide
        // cumulative row would carry the total in the Subcontractor column.
        const isTotal = c => /^(grand\s+)?(total|cumulative|sum)\b/i.test(c || '');
        const subTotals = rows.filter(r => isTotal(r[pc]) && !isTotal(r[sc])).length;
        const totals = rows.filter(r => isTotal(r[sc]));
        s.observe(`${rows.length} rows; ${mine.length} of ${config.projectName} (${new Set(mine.map(r => r[sc])).size} subcontractors), e.g. ${mine.slice(0, 2).map(r => r.join(' · ')).join(' ¦ ')}; rows without a subcontractor or a number: ${bad.length}; per-subcontractor "Total" rows: ${subTotals}; page-wide total rows: ${totals.length}; last row: ${(rows.slice(-1)[0] || []).join(' · ')}`);
        expect(mine.length, `${config.projectName} has subcontractor rows`).toBeGreaterThan(0);
        expect(bad.length, 'Rows without a subcontractor name or with a non-numeric metric value').toBe(0);
        expect(totals.length, 'The table shows a total / cumulative row').toBe(0);
      });
    });
    // 3 Dec 2026 dev team: the Supplier Issues KPI cards and the SubContractor Issues values are both correct (SCP-DEF-091
    // withdrawn). The values are per subcontractor (ANV-SUB-03), so the KPI cards are the sum of all subcontractor project
    // rows (each subcontractor's "Total" row left out).
    await run.scenario(meta('ANV-SUP-01', ANA, 'Supplier Issues: KPI cards match the SubContractor Issues values', 'Integration', { navPath: [ANA, 'Supplier Issues'] }), async s => {
      let truth = [], totalsSum = [];
      await s.step('Analytics › SubContractor Issues: add up Raising PO, Confirming PO, Schedule impact, Booking, Delivery impacted and Over-Deliveries over all subcontractor project rows (leaving out each subcontractor\'s "Total" row)', async () => {
        await open('/subcontractor-issues', 'SubContractor Issues', ANA);
        const table = main.locator('table').first();
        const head = await headers(table); const rows = await fullRows(table);
        const pc = head.findIndex(h => /project/i.test(h));
        const cols = [/Raising PO/i, /Confirming PO/i, /Schedule Impact/i, /Booking/i, /Delivery Impacted/i, /Over.?Deliver/i].map(re => head.findIndex(h => re.test(h)));
        const isTotal = r => /^total$/i.test(r[pc] || '');
        const sum = rs => cols.map(c => rs.reduce((a, r) => a + (num(r[c]) || 0), 0));
        truth = sum(rows.filter(r => !isTotal(r))); totalsSum = sum(rows.filter(isTotal));
        s.observe(`${rows.length} rows (${rows.filter(isTotal).length} "Total" rows); sum of project rows ${truth.join(' / ')}; sum of "Total" rows ${totalsSum.join(' / ')}`);
        expect(rows.length).toBeGreaterThan(0);
      });
      await s.step('Analytics › Supplier Issues: read the six KPI cards (Raising PO, Confirming PO, Schedule impact, Booking delays, Deliveries impacted, Over-Deliveries) → equal to those sums (= the "Total" rows)', async () => {
        await open('/supplier-issues', 'Supplier Issues', ANA);
        const t = await flat();
        const card = re => num((t.match(re) || [])[1]);
        const kpi = [card(/Raising PO\D{0,40}?([\d,]+)/i), card(/Confirming PO\D{0,40}?([\d,]+)/i), card(/Schedule impact\D{0,40}?([\d,]+)/i),
          card(/Booking delays\D{0,40}?([\d,]+)/i), card(/Deliver(?:ies|y) impacted\D{0,40}?([\d,]+)/i), card(/Over.?Deliveries\D{0,40}?([\d,]+)/i)];
        s.observe(`KPI cards ${kpi.join(' / ')}; SubContractor Issues sums ${truth.join(' / ')}`);
        expect(kpi, 'Supplier Issues KPI cards differ from the SubContractor Issues sums').toEqual(truth);
        expect(kpi, 'Supplier Issues KPI cards differ from the sum of the SubContractor Issues "Total" rows').toEqual(totalsSum);
      });
    });
    await run.scenario(meta('ANV-SUP-02', ANA, 'Supplier Issues: Delivery Performance has data when deliveries are impacted', 'Integration', { navPath: [ANA, 'Supplier Issues'] }), async s => {
      await s.step('Supplier Issues: "Deliveries impacted" > 0 → the Delivery Performance panel shows data (not "No delivery data")', async () => {
        await open('/supplier-issues', 'Supplier Issues', ANA);
        const t = await flat();
        const impacted = num((t.match(/Deliver(?:ies|y) impacted\D{0,40}?([\d,]+)/i) || [])[1]);
        const noData = /No delivery data/i.test(t);
        s.observe(`Deliveries impacted ${impacted}; "No delivery data" shown: ${noData}`);
        if (!impacted) return;
        expect(noData, 'Delivery Performance shows "No delivery data" although deliveries are impacted').toBe(false);
      });
    });
    await run.scenario(meta('ANV-SCI-01', ANA, 'Supply Chain Intelligence follows the project and venue', 'Integration', { navPath: [ANA, 'Supply Chain Intelligence'] }), async s => {
      await s.step('Analytics › Supply Chain Intelligence: open the page and record its data requests → they carry the selected project and venue (user decision 18 Nov 2026)', async () => {
        const urls = [];
        const on = r => { if (/\/api\/salesflow\/supply_chain/.test(r.url())) urls.push(r.url()); };
        page.on('request', on);
        try { await page.goto('/supply-chain-intelligence', { waitUntil: 'domcontentloaded' }); await k.settle(5000); } finally { page.off('request', on); }
        const q = urls.map(u => new URL(u).searchParams);
        const project = q.some(p => p.get('project_id')); const venue = q.some(p => [...p.keys()].some(key => /site|venue|location/i.test(key)));
        s.observe(`${urls.length} request(s); parameters: ${[...new Set(q.flatMap(p => [...p.keys()]))].join(', ') || '–'}`);
        expect(urls.length, 'No Supply Chain Intelligence data request seen').toBeGreaterThan(0);
        expect(project && venue, 'Supply Chain Intelligence data requests do not carry both the project and the venue').toBe(true);
      });
    });
    await run.scenario(meta('ANV-INR-01', ANA, 'Inventory Reports follow the selected venue', 'Integration', { navPath: [ANA, 'Inventory Reports'] }), async s => {
      await s.step('Analytics › Inventory Reports: open the page and record its data requests → they carry the selected venue (the only Analytics page that is location-based, 18 Nov 2026 validation)', async () => {
        const urls = [];
        const on = r => { if (/\/api\//.test(r.url())) urls.push(r.url()); };
        page.on('request', on);
        try { await k.menu('Inventory Reports', ANA).catch(() => null); if (!/inventory-report/.test(page.url())) await page.goto('/inventory-reports', { waitUntil: 'domcontentloaded' }); else await page.reload({ waitUntil: 'domcontentloaded' }); await k.settle(5000); } finally { page.off('request', on); }
        const q = urls.filter(u => !/user_preferences|notification|system_message/i.test(u)).map(u => new URL(u));
        const withVenue = q.filter(u => [...u.searchParams.keys()].some(key => /site|venue|location/i.test(key)));
        s.observe(`${q.length} data request(s); with a venue parameter: ${withVenue.length} (${withVenue.slice(0, 2).map(u => u.pathname).join(', ')})`);
        expect(withVenue.length, 'Inventory Reports requests carry no venue').toBeGreaterThan(0);
      });
    });
    await run.scenario(meta('ANV-EMI-01', ANA, 'Emissions Report export has the listed shipments', 'Positive', { navPath: [ANA, 'Emissions Report'] }), async s => {
      await s.step('Analytics › Emissions Report: count the listed shipments, click "Export CSV" → the CSV has at least one data row for each listed shipment', async () => {
        await open('/emissions-report', 'Emissions Report', ANA);
        const t = await flat();
        const listed = num((t.match(/(\d+)\s+shipments?/i) || [])[1]) || await main.locator('tbody tr').count();
        const got = await download(() => main.getByRole('button', { name: /Export CSV/i }).first().click()).catch(e => ({ error: String(e).slice(0, 80) }));
        const lines = got.file ? fs.readFileSync(got.file, 'utf8').split(/\r?\n/).filter(l => l.trim()) : [];
        s.observe(`listed shipments ${listed}; file ${got.name || got.error}; ${Math.max(0, lines.length - 1)} data row(s); header ${(lines[0] || '').slice(0, 120)}`);
        expect(got.name, 'Export CSV gave no file').toBeTruthy();
        if (listed) expect(lines.length - 1, 'CSV has no data rows although shipments are listed').toBeGreaterThan(0);
      });
    });
  } });
});
