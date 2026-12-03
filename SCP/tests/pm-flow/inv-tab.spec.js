// =====================================================================================================================
// Inventory (Procurement Log › Inventory tab) – smoke + regression for the 24 Nov 2026 redesign.
//
// Since 24 Nov 2026 "Inventory Management" is no longer a page: stock lives in the Procurement Log "Inventory" tab
// (grid of materials, a side panel per material with "Record an activity" Move / Issue / Return / Loss / Add stock,
// and a History ledger). On NRVC_Hall the tab stays on "Loading inventory…" (heavy data, app issue confirmed by the
// user on 25 Nov), so this suite runs on NeuralRays_Demo, site "Location 1":
//   SCP_PROJECT_NAME=NeuralRays_Demo SCP_PL_SITE="Location 1" node scripts/run-pm-flow.js inv-tab --headless
//
// Data rule (user, 25 Nov 2026): ONE record per run, named with the date and time. This suite records exactly one
// activity – "Issue to construction" of 1 unit, comment "INV <YYMMDD-HHMM>" – and checks every effect of it (grid,
// panel balance, History). All other checks are read-only or empty submits (validation only). Cases that would need
// more records (receipts, returns written back to Procurement, uploads, movements) are reported as Skipped with the
// reason; they run in inv-regression.spec.js once a project with working inventory may take more records.
// =====================================================================================================================
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { runPmSuite } = require('./support/pm-flow');
const { plKit } = require('./support/pl-flow');
const { readXlsxRows } = require('./support/pl-files');

const SUITE = 'Inventory Tab';
const MODULE = 'Inventory';
const MATERIAL = process.env.SCP_INV_MATERIAL || 'White_Cement';
const pad = n => String(n).padStart(2, '0');
const NOW = new Date();
const STAMP = `${String(NOW.getFullYear()).slice(2)}${pad(NOW.getMonth() + 1)}${pad(NOW.getDate())}-${pad(NOW.getHours())}${pad(NOW.getMinutes())}`;
const TAG = `INV ${STAMP}`; // the one record of this run
const ISO_TODAY = `${NOW.getFullYear()}-${pad(NOW.getMonth() + 1)}-${pad(NOW.getDate())}`;
const US_TODAY = `${pad(NOW.getMonth() + 1)}/${pad(NOW.getDate())}/${NOW.getFullYear()}`;
const meta = (id, title, kind = 'Smoke', extra = {}) => ({ id, module: MODULE, submodule: kind, suite: SUITE, title: `[${kind}] ${title}`, navPath: ['Procurement Log', 'Inventory'], ...extra });
const num = t => { const m = String(t ?? '').replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : 0; }; // "—" counts as 0

test.describe.configure({ mode: 'serial' });
test.setTimeout(45 * 60 * 1000);

test('Inventory tab – smoke and regression', async ({ page, browserName }) => {
  await runPmSuite({ page, browserName, suite: SUITE, scenarios: async ({ run, config, outDir }) => {
    const k = plKit(page);
    const { main } = k;
    const flat = async loc => (await loc.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    const shared = {};

    // ---------- Tab, grid and panel helpers ----------
    const search = () => main.getByPlaceholder('Search material, location, submittal…');
    const counter = async () => { const m = (await flat(main)).match(/(\d+) of (\d+)/); return m ? { shown: +m[1], total: +m[2] } : null; };
    const openTab = async () => {
      await page.keyboard.press('Escape').catch(() => null);
      await k.menu('Procurement Log').catch(() => page.goto('/procurement-log', { waitUntil: 'domcontentloaded' }));
      await k.settle(2000);
      if (await k.keepSite().catch(() => false)) await k.settle(1500);
      await page.getByRole('tab', { name: 'Inventory', exact: true }).or(page.getByRole('button', { name: 'Inventory', exact: true })).first().click();
      await expect(search()).toBeVisible({ timeout: 30000 });
      await expect(main.getByText(/Loading inventory/i), 'inventory loaded').toBeHidden({ timeout: 90000 });
      await k.settle(1500);
    };
    // Grid rows are div grids that share the header's column template: cells are read by the header names.
    const header = () => main.locator('div.grid:not(:has(div.grid))').filter({ has: page.getByRole('button', { name: /^On hand/i }) }).first();
    const gridRow = name => main.locator('div.grid:not(:has(div.grid))').filter({ hasText: name }).filter({ has: page.getByRole('button', { name: 'Issue', exact: true }) }).first();
    const rowData = async name => {
      const heads = await header().evaluate(h => [...h.children].map(c => c.innerText.replace(/[↕↑↓▲▼]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()));
      const cells = await gridRow(name).evaluate(r => [...r.children].map(c => c.innerText.replace(/\s+/g, ' ').trim()));
      return Object.fromEntries(heads.map((h, i) => [h || `#${i}`, cells[i] ?? '']));
    };
    const visibleRows = () => main.locator('div.grid:not(:has(div.grid))').filter({ has: page.getByRole('button', { name: 'Issue', exact: true }) });
    const panel = () => page.locator('div.fixed.inset-0').filter({ hasText: /record an activity/i }).last();
    const openPanel = async (name = MATERIAL) => {
      await closePanel();
      await search().fill(''); await k.settle(800);
      await gridRow(name).getByRole('button', { name: 'Issue', exact: true }).click();
      await expect(panel()).toBeVisible({ timeout: 20000 });
      await expect(panel().getByText(name).first()).toBeVisible();
      await k.settle(1500);
    };
    const closePanel = async () => {
      if (!(await panel().isVisible().catch(() => false))) return;
      const edge = panel().locator('button').filter({ hasText: /^\s*$/ }).first();
      await edge.click({ timeout: 5000 }).catch(() => page.mouse.click(200, 600));
      await expect(panel()).toBeHidden({ timeout: 10000 }).catch(async () => { await page.keyboard.press('Escape'); await openTab(); });
      await k.settle(800);
    };
    // "ON HAND · LOCATION 1  100 Pounds": the number after the site name (site names can contain digits).
    const SITE = process.env.SCP_PL_SITE || '';
    const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const onHand = async () => {
      let v = null;
      await expect.poll(async () => {
        const t = await flat(panel());
        const uom = (t.match(/UoM\s+([A-Za-z]+)/) || [])[1];
        const m = (SITE && t.match(new RegExp(`ON HAND · ${esc(SITE)}\\s+([\\d,]+)\\s+[A-Za-z]{2,}`, 'i')))
          || (uom && t.match(new RegExp(`ON HAND · .*?\\s([\\d,]+)\\s+${esc(uom)}\\b`, 'i')));
        v = m ? num(m[1]) : null; return v !== null;
      }, { timeout: 20000, message: 'ON HAND figure shown (not "Loading…")' }).toBe(true);
      return v;
    };
    // The row "Issue" button opens the panel with the Issue form already shown, and clicking the selected activity
    // again closes its form: click only when the form's title is not shown yet.
    const TITLES = { Move: /Move between locations/i, Issue: /Issue to construction/i, Return: /Return to supplier/i, Loss: /Record loss/i, 'Add stock': /Add stock \(unplanned\)/i };
    const actButton = act => panel().getByRole('button', { name: new RegExp(`^\\s*${act}\\s*$`, 'i') }).first();
    const activity = async act => {
      const shown = async () => TITLES[act].test(await flat(panel())) && await panel().getByRole('button', { name: 'Cancel', exact: true }).first().isVisible().catch(() => false);
      if (await shown()) return;
      await actButton(act).click(); await k.settle(1200);
      if (!(await shown())) { await actButton(act).click(); await k.settle(1200); }
    };
    // Form selects, identified by their placeholder option (labels are not linked to the controls).
    const selectWith = placeholder => panel().locator('select').filter({ has: page.locator('option', { hasText: placeholder }) });
    const schedule = () => panel().locator('select').filter({ has: page.locator('option', { hasText: /Choose a schedule|Choose a submittal first/ }) }).first();
    const options = async sel => (await sel.locator('option').allInnerTexts()).map(t => t.trim());
    const submit = act => panel().getByRole('button', { name: new RegExp(`^Record ${act}`, 'i') }).first();
    const cancelForm = async () => { await panel().getByRole('button', { name: 'Cancel', exact: true }).first().click().catch(() => null); await k.settle(800); };
    const historyText = async () => ((await flat(panel())).match(/History[\s\S]*/i) || [''])[0];
    const download = async (trigger, pattern) => {
      const dl = page.waitForEvent('download', { timeout: 60000 }); dl.catch(() => null);
      await trigger();
      const d = await dl; const file = path.join(outDir || 'reports', d.suggestedFilename()); await d.saveAs(file);
      expect(d.suggestedFilename()).toMatch(pattern);
      return file;
    };

    const login = await run.scenario(meta('INV-TAB-00', `Sign in to ${config.projectName}`, 'Setup', { always: true }), s => k.signIn(s, config));
    if (login.status !== 'Passed') { run.abort('Sign-in failed'); return; }

    // ================================ Smoke (read-only) ================================
    const loaded = await run.scenario(meta('INV-SMK-01', 'Inventory tab loads'), async s => {
      await s.step('Procurement Log › "Inventory" tab → grid loads (no "Loading inventory…" / "Couldn\'t load inventory.")', async () => {
        await openTab();
        await expect(main.getByText(/Couldn.t load inventory/i)).toBeHidden();
      }, { critical: true });
      await s.step('Toolbar → site select (All sites / run site), search "Search material, location, submittal…", chips "All materials", "In stock · n", "Short · n", buttons "Receive booking", "Upload", "Export"', async () => {
        const site = main.locator('select').filter({ has: page.locator('option', { hasText: 'All sites' }) }).first();
        expect(await options(site)).toContain('All sites');
        for (const b of [/^All materials$/, /^In stock · \d+$/, /^Short · \d+$/, /^Receive booking$/, /^Upload$/, /^Export$/]) await expect(main.getByRole('button', { name: b }).first(), String(b)).toBeVisible();
      });
      await s.step('Grid → columns Material, On hand, Stored at, Received, Issued, Expected, Required, Shortfall, Last movement, Action; counter "n of n"; at least one material', async () => {
        const h = await header().innerText();
        for (const c of ['Material', 'On hand', 'Stored at', 'Received', 'Issued', 'Expected', 'Required', 'Shortfall', 'Last movement', 'Action']) expect(h.toLowerCase(), c).toContain(c.toLowerCase());
        const c = await counter(); s.observe(JSON.stringify(c));
        expect(c?.total).toBeGreaterThan(0);
        await expect(gridRow(MATERIAL), `${MATERIAL} listed`).toBeVisible();
        shared.before = await rowData(MATERIAL); s.observe(JSON.stringify(shared.before));
      }, { critical: true });
    });
    if (loaded.status !== 'Passed') {
      run.abort(`Inventory tab did not load on ${config.projectName}`);
      return;
    }
    await run.scenario(meta('INV-SMK-02', 'Search by material, location, submittal; no match'), async s => {
      const { total } = await counter();
      await s.step(`Search "${MATERIAL.toLowerCase()}" (lower case) → only ${MATERIAL} rows`, async () => {
        await search().fill(MATERIAL.toLowerCase()); await k.settle(1500);
        await expect.poll(async () => (await counter())?.shown).toBeGreaterThan(0);
        for (const t of await visibleRows().allInnerTexts()) expect(t.toLowerCase()).toContain(MATERIAL.toLowerCase());
      });
      await s.step(`Search the storage location "${(shared.before?.['stored at'] || '').split(' ')[0]}" → ${MATERIAL} still listed`, async () => {
        const loc = (shared.before?.['stored at'] || '').split(' ')[0];
        if (!loc) { s.observe('No storage location shown'); return; }
        await search().fill(loc); await k.settle(1500);
        await expect(gridRow(MATERIAL)).toBeVisible();
      }, { optional: true });
      await s.step('Search "zz-no-such-material-zz" → "0 of" and no rows; clear → original total', async () => {
        await search().fill('zz-no-such-material-zz'); await k.settle(1500);
        await expect.poll(async () => (await counter())?.shown ?? 0).toBe(0);
        expect(await visibleRows().count()).toBe(0);
        await search().fill(''); await k.settle(1500);
        await expect.poll(async () => (await counter())?.total).toBe(total);
      });
    });
    await run.scenario(meta('INV-SMK-03', 'Site filter and stock chips'), async s => {
      await s.step(`Site select › "${process.env.SCP_PL_SITE || 'site'}" → rows of that site; "All sites" → back to all`, async () => {
        const site = main.locator('select').filter({ has: page.locator('option', { hasText: 'All sites' }) }).first();
        const opts = (await options(site)).filter(o => o !== 'All sites');
        s.observe(`Sites: ${opts.join(', ')}`);
        if (!opts.length) return;
        const all = (await counter())?.total;
        await site.selectOption({ label: opts[0] }); await k.settle(2000);
        // With one site chosen, "Stored at" shows only the storage location (the site name is dropped): compare counts.
        const one = (await counter())?.total;
        s.observe(`All sites ${all} · ${opts[0]} ${one} · rows: ${(await visibleRows().allInnerTexts()).map(t => t.split('\n')[0]).join(', ')}`);
        expect(one).toBeGreaterThan(0); expect(one).toBeLessThanOrEqual(all);
        await site.selectOption({ label: 'All sites' }); await k.settle(2000);
        expect((await counter())?.total).toBe(all);
      });
      await s.step('"In stock · n" → n rows, each with stock on hand; "Short · n" → n rows; "All materials" → all', async () => {
        const chip = re => main.getByRole('button', { name: re }).first();
        const n = async re => num((await chip(re).innerText()).split('·')[1]);
        const inStock = await n(/^In stock ·/); const short = await n(/^Short ·/);
        await chip(/^In stock ·/).click(); await k.settle(1500);
        expect((await counter())?.shown, 'In stock rows').toBe(inStock);
        await chip(/^Short ·/).click(); await k.settle(1500);
        expect((await counter())?.shown ?? 0, 'Short rows').toBe(short);
        await chip(/^All materials$/).click(); await k.settle(1500);
        s.observe(`In stock ${inStock} · Short ${short}`);
      });
    });
    await run.scenario(meta('INV-SMK-04', 'Material side panel'), async s => {
      await s.step(`${MATERIAL} › "Issue" → side panel: material name, ID · category · UoM, Site select, "ON HAND · <site>", stock per location`, async () => {
        await openPanel();
        const t = await flat(panel()); s.observe(t.slice(0, 300));
        expect(t).toMatch(/UoM/); expect(t).toMatch(/ON HAND/i);
        shared.panelOnHand = await onHand();
        expect(shared.panelOnHand, 'panel on hand = grid on hand').toBe(num(shared.before['on hand']));
      }, { critical: true });
      await s.step('"Record an activity" → buttons Move, Issue, Return, Loss, Add stock', async () => {
        for (const a of ['Move', 'Issue', 'Return', 'Loss', 'Add stock']) await expect(panel().getByRole('button', { name: new RegExp(`^\\s*${a}\\s*$`) }).first(), a).toBeVisible();
      });
      await s.step('History → date range From/To, location filter "All locations", "Opening … → Closing …" and the "All · n" chip', async () => {
        const h = await historyText(); s.observe(h.slice(0, 300));
        expect(h).toMatch(/Opening/); expect(h).toMatch(/Closing/); expect(h).toMatch(/All · \d+/);
        expect(await panel().locator('input[type="date"]').count()).toBeGreaterThanOrEqual(2);
        expect(await options(panel().locator('select').filter({ has: page.locator('option', { hasText: 'All locations' }) }).first())).toContain('All locations');
      });
    });
    const forms = [
      ['INV-SMK-05', 'Issue', 'issue', /Issue to construction/i, 'From location'],
      ['INV-SMK-06', 'Move', 'move', /Move between locations/i, 'To location'],
      ['INV-SMK-07', 'Return', 'return', /Return to supplier/i, 'From location'],
      ['INV-SMK-08', 'Loss', 'loss', /Record loss/i, 'From location'],
      ['INV-SMK-09', 'Add stock', 'add stock', /Add stock \(unplanned\)/i, 'Into location']
    ];
    for (const [id, act, verb, title, locField] of forms) {
      await run.scenario(meta(id, `${act} form and validation`), async s => {
        await s.step(`Panel › "${act}" → form "${String(title).replace(/^\/|\/i$/g, '').replace(/\\/g, '')}" dated today with Item *, Quantity *, ${locField} *, Supplier (optional), Subcontractor (optional), Submittal *, Schedule *, Comments (optional)`, async () => {
          if (!(await panel().isVisible().catch(() => false))) await openPanel();
          await activity(act);
          const t = await flat(panel());
          expect(t).toMatch(title);
          expect(t).toContain(`Dated today, ${US_TODAY}`);
          for (const f of ['Item *', 'Quantity *', `${locField} *`, 'Supplier (optional)', 'Subcontractor (optional)', 'Submittal *', 'Schedule *', 'Comments (optional)']) expect(t, f).toContain(f);
        }, { critical: true });
        await s.step(`Item list offers only ${MATERIAL.replace(/_/g, ' ')}; Schedule says "Choose a submittal first" until a submittal is chosen`, async () => {
          const items = (await options(selectWith('Choose an item').first())).filter(o => !/^Choose/.test(o));
          s.observe(`Items: ${items.join(', ')}`);
          expect(items.length).toBeGreaterThan(0);
          for (const i of items) expect(i.replace(/[_\s]/g, '').toLowerCase()).toBe(MATERIAL.replace(/[_\s]/g, '').toLowerCase());
          expect(await options(schedule())).toContain('Choose a submittal first');
        });
        await s.step(`"Record ${verb}" with nothing filled → "Item is required", "Quantity is required", "Submittal is required", "Schedule is required" and a location message; nothing recorded`, async () => {
          await submit(verb).click(); await k.settle(1200);
          const t = await flat(panel());
          for (const m of ['Item is required', 'Quantity is required', 'Submittal is required', 'Schedule is required']) expect(t, m).toContain(m);
          expect(t).toMatch(/location is required/i);
          if (act === 'Add stock' && /From location is required/.test(t)) s.observe('OBS: the "Into location" field shows the message "From location is required"');
          expect(await onHand()).toBe(shared.panelOnHand);
          await cancelForm();
        }, { attempts: 1 });
      });
    }

    await run.scenario(meta('INV-SMK-10', 'Receive booking dialog'), async s => {
      await s.step('"Receive booking" → dialog "Receive a delivery" lists due loads ("LOADS", "LD-…") or "Nothing is waiting to be received…"; "Cancel" closes it without receiving', async () => {
        await closePanel();
        await main.getByRole('button', { name: /^Receive booking$/ }).click(); await k.settle(2000);
        const d = page.getByText('Receive a delivery').first();
        await expect(d).toBeVisible({ timeout: 15000 });
        const body = await flat(page.locator('body'));
        s.observe((body.match(/Receive a delivery[\s\S]{0,300}/) || [''])[0]);
        expect(body).toMatch(/LD-\d+|Nothing is waiting to be received/);
        await page.getByRole('button', { name: 'Cancel', exact: true }).last().click();
        await expect(d).toBeHidden({ timeout: 10000 });
      });
    });
    await run.scenario(meta('INV-SMK-11', 'Upload dialog'), async s => {
      await s.step('"Upload" → upload dialog opens (template download offered); closed without uploading', async () => {
        await closePanel();
        // "Upload" needs one site: with "All sites" it is disabled with the hint "Choose a site to upload activities".
        const site = main.locator('select').filter({ has: page.locator('option', { hasText: 'All sites' }) }).first();
        await site.selectOption({ label: 'All sites' }); await k.settle(1500);
        const up = main.getByRole('button', { name: /^Upload$/ });
        if (await up.isDisabled()) s.observe(`All sites -> Upload disabled ("${await up.getAttribute('title')}")`);
        await site.selectOption({ index: 1 }); await k.settle(1500);
        await expect(up).toBeEnabled({ timeout: 10000 });
        await up.click(); await k.settle(2000);
        const body = await flat(page.locator('body'));
        s.observe((body.match(/Upload[^]{0,400}$/) || [''])[0].slice(0, 400));
        await expect(page.getByText(/template/i).first()).toBeVisible({ timeout: 15000 });
        await page.getByRole('button', { name: /^(Cancel|Close)$/ }).last().click().catch(() => page.keyboard.press('Escape'));
      });
    });
    await run.scenario(meta('INV-SMK-12', 'Export'), async s => {
      await s.step(`"Export" → a spreadsheet downloads and lists ${MATERIAL}`, async () => {
        await page.keyboard.press('Escape').catch(() => null);
        const file = await download(() => main.getByRole('button', { name: /^Export$/ }).click(), /\.(xlsx|csv)$/i);
        const rows = /\.csv$/i.test(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.split(',')) : readXlsxRows(file);
        s.observe(`${path.basename(file)} · ${rows.length} row(s) · header ${rows[0]?.slice(0, 8).join(' | ')}`);
        expect(rows.some(r => r.join(' ').replace(/[_\s]/g, '').toLowerCase().includes(MATERIAL.replace(/[_\s]/g, '').toLowerCase()))).toBe(true);
        shared.exportRows = rows;
      });
    });

    // ================================ Regression ================================
    await run.scenario(meta('INV-REG-12', 'From location shows the location balance (= on hand)', 'Positive'), async s => {
      await s.step(`${MATERIAL} › "Issue" → "From location" options read "<location> — <balance> <UoM>"; the balances add up to ON HAND`, async () => {
        await openTab(); await openPanel(); await activity('Issue');
        const opts = (await options(selectWith('Choose a location').first())).filter(o => !/^Choose/.test(o));
        s.observe(opts.join(' · '));
        expect(opts.length).toBeGreaterThan(0);
        const sum = opts.reduce((a, o) => a + num(o.split('—')[1]), 0);
        expect(sum).toBe(await onHand());
        shared.fromLocation = opts.find(o => num(o.split('—')[1]) >= 1);
        expect(shared.fromLocation, 'a location with stock').toBeTruthy();
        await cancelForm();
      });
    });
    await run.scenario(meta('INV-REG-13', 'Submittal and schedule pickers follow the material', 'Positive'), async s => {
      await s.step(`Issue form › Submittal → only submittals of ${MATERIAL}; choosing one fills Schedule with its schedules`, async () => {
        await activity('Issue');
        const subs = (await options(selectWith('Choose a submittal').first())).filter(o => !/^Choose/.test(o));
        s.observe(`Submittals: ${subs.join(', ')}`);
        expect(subs.length).toBeGreaterThan(0);
        await selectWith('Choose a submittal').first().selectOption({ label: subs[0] }); await k.settle(1500);
        const scheds = (await options(schedule())).filter(o => !/^Choose/.test(o));
        s.observe(`Schedules of ${subs[0]}: ${scheds.join(', ')}`);
        expect(scheds.length).toBeGreaterThan(0);
        shared.submittals = subs;
        await cancelForm();
      });
    });
    await run.scenario(meta('INV-REG-26', 'Quantity 0 is rejected', 'Negative'), async s => {
      await s.step('Issue form filled completely but Quantity 0 → not recorded (message shown, ON HAND unchanged)', async () => {
        await activity('Issue');
        const before = await onHand();
        const chipBefore = num(((await historyText()).match(/Issued to construction · (\d+)/) || [])[1]);
        await selectWith('Choose an item').first().selectOption({ index: 1 });
        await selectWith('Choose a location').first().selectOption({ label: shared.fromLocation });
        await selectWith('Choose a submittal').first().selectOption({ index: 1 }); await k.settle(1200);
        await schedule().selectOption({ index: 1 }).catch(async () => { const sel = panel().locator('select').nth((await panel().locator('select').count()) - 3); await sel.selectOption({ index: 1 }); });
        await panel().locator('input[type="number"]').first().fill('0');
        await submit('issue').click(); await k.settle(2000);
        const t = await flat(panel());
        s.observe((t.match(/[^.]{0,60}(greater than|at least|more than|positive|invalid|required)[^.]{0,60}/i) || ['no message'])[0]);
        expect(await onHand()).toBe(before);
        expect(num((t.match(/Issued to construction · (\d+)/) || [])[1]), 'no new issue in History').toBe(chipBefore);
        await cancelForm();
      }, { attempts: 1 });
    });

    // ---- The one record of this run: Issue to construction, 1 item, comment "INV <YYMMDD-HHMM>" ----
    // Quantity is entered in ITEMS (packs) while stock is kept in the UoM: issuing 1 × White Cement removes one pack
    // (25 Pounds on NeuralRays_Demo – the receipt "4 × White Cement" added 100 Pounds). The expected change is read from
    // the History entry of the record ("−25 Pounds … 1 × White Cement") and checked against the pack size of the receipt.
    // Verify mode – SCP_INV_RECORD="INV 261126-0114": no new record; every check runs against that earlier run record.
    const VERIFY = process.env.SCP_INV_RECORD || '';
    const RECORD = VERIFY || TAG;
    const entryOf = async tag => {
      const h = await historyText();
      const i = h.indexOf(tag); if (i < 0) return null;
      const block = h.slice(Math.max(0, h.lastIndexOf('Issued to construction', i)), i + tag.length + 5);
      const delta = num((block.match(/[-−]\s?([\d,]+(\.\d+)?)\s+[A-Za-z]+/) || [])[1]);
      const items = num((block.match(/([\d,]+)\s*×/) || [])[1]);
      return { block, delta, items };
    };
    const packSize = async () => { const m = (await historyText()).match(/Received into stock[^]*?\+([\d,]+)\s+[A-Za-z]+[^]*?([\d,]+)\s*×/); return m ? num(m[1]) / num(m[2]) : null; };
    const issued = await run.scenario(meta('INV-REG-02', `Issue To Construction (the run record "${RECORD}")`, 'Positive'), async s => {
      await s.step(VERIFY ? `Verify mode: no new record – History of ${MATERIAL} lists the earlier run record "${VERIFY}"` : `Issue form: Item ${MATERIAL}, Quantity 1 (item), From ${shared.fromLocation}, first submittal and schedule, Comments "${TAG}" → "Record issue"`, async () => {
        if (!(await panel().isVisible().catch(() => false))) await openPanel();
        shared.onHandBefore = await onHand();
        shared.issuedChip = num(((await historyText()).match(/Issued to construction · (\d+)/) || [])[1]);
        if (VERIFY) { await expect.poll(async () => !!(await entryOf(VERIFY)), { timeout: 20000 }).toBe(true); return; }
        await activity('Issue');
        await selectWith('Choose an item').first().selectOption({ index: 1 });
        await panel().locator('input[type="number"]').first().fill('1');
        await selectWith('Choose a location').first().selectOption({ label: shared.fromLocation });
        await selectWith('Choose a submittal').first().selectOption({ index: 1 }); await k.settle(1200);
        await schedule().selectOption({ index: 1 });
        shared.issueSubmittal = (await selectWith('Choose a submittal').first().locator('option:checked').innerText()).trim();
        await panel().locator('textarea').first().fill(TAG);
        await submit('issue').click();
        await expect(submit('issue')).toBeHidden({ timeout: 20000 });
        await k.settle(2500);
        s.observe(`${TAG}: 1 × ${MATERIAL} from ${shared.fromLocation}, submittal ${shared.issueSubmittal}`);
      }, { critical: true, attempts: 1, evidence: true });
      await s.step(`History entry of "${RECORD}" → "Issued to construction", "1 ×" item, minus one pack (pack size = receipt quantity / its items)`, async () => {
        await expect.poll(async () => !!(await entryOf(RECORD)), { timeout: 20000 }).toBe(true);
        const e = await entryOf(RECORD); const pack = await packSize();
        s.observe(`${e.block.replace(/\s+/g, ' ').slice(0, 200)} · pack size ${pack ?? 'unknown'}`);
        expect(e.items).toBe(1);
        expect(e.delta).toBeGreaterThan(0);
        if (pack) expect(e.delta, 'one pack').toBe(pack);
        shared.delta = e.delta;
        if (VERIFY) { shared.onHandBefore = (await onHand()) + e.delta; shared.issuedChip -= 1; }
      }, { critical: true });
      await s.step('Panel → ON HAND decreased by exactly the issued amount (before − pack)', async () => {
        await expect.poll(onHand, { timeout: 20000 }).toBe(shared.onHandBefore - shared.delta);
      }, { critical: true });
    });
    if (issued && issued.status === 'Passed') { // issued is undefined when INV-REG-02 is not selected (--only)
      await run.scenario(meta('INV-REG-20', 'History ledger shows the run record', 'Positive'), async s => {
        await s.step(`History → chip "Issued to construction · n"${VERIFY ? '' : ' up by 1'}; entry of ${RECORD} with the comment and a minus amount`, async () => {
          const h = await historyText(); s.observe(h.slice(0, 600));
          expect(num((h.match(/Issued to construction · (\d+)/) || [])[1])).toBe(shared.issuedChip + 1);
          await expect(panel().getByText(RECORD).first()).toBeVisible({ timeout: 10000 });
          expect((await entryOf(RECORD)).block).toMatch(/[-−]\s?[\d,]+/);
        });
        await s.step('History → Closing balance = ON HAND', async () => {
          const closing = num(((await historyText()).match(/Closing ([\d,]+)/) || [])[1]);
          expect(closing).toBe(await onHand());
        });
      });
      await run.scenario(meta('INV-REG-15', 'Grid refreshes after the activity', 'Positive'), async s => {
        await s.step(`Close the panel → grid row ${MATERIAL}: On hand = panel on hand${VERIFY ? '' : ' (before − pack)'}, Issued includes the pack, Last movement ${US_TODAY}`, async () => {
          const panelNow = await onHand();
          await closePanel();
          await expect.poll(async () => num((await rowData(MATERIAL))['on hand']), { timeout: 30000 }).toBe(panelNow);
          const after = await rowData(MATERIAL); s.observe(JSON.stringify(after));
          if (VERIFY) expect(num(after.issued)).toBeGreaterThanOrEqual(shared.delta);
          else { expect(panelNow).toBe(num(shared.before['on hand']) - shared.delta); expect(num(after.issued)).toBe(num(shared.before.issued) + shared.delta); }
          expect(after['last movement']).toContain(US_TODAY);
          shared.onHandNow = panelNow;
        });
      });
      await run.scenario(meta('INV-REG-24', 'History date filter', 'Positive'), async s => {
        await s.step('History From = To = today → the run record is listed; From = To = yesterday → it is not', async () => {
          await openPanel();
          const [from, to] = [panel().locator('input[type="date"]').nth(0), panel().locator('input[type="date"]').nth(1)];
          await from.fill(ISO_TODAY); await to.fill(ISO_TODAY); await k.settle(2000);
          expect(await historyText()).toContain(RECORD);
          const y = new Date(NOW.getTime() - 86400000); const yIso = `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`;
          await from.fill(yIso); await to.fill(yIso); await k.settle(2000);
          const h = await historyText(); s.observe(h.slice(0, 300));
          expect(h).not.toContain(RECORD);
        });
      });
      await run.scenario(meta('INV-REG-22', 'Export reflects the new balance', 'Integration'), async s => {
        await s.step(`"Export" after the issue → ${MATERIAL} row carries the current on-hand`, async () => {
          await closePanel();
          const file = await download(() => main.getByRole('button', { name: /^Export$/ }).click(), /\.(xlsx|csv)$/i);
          const rows = /\.csv$/i.test(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).map(l => l.split(',')) : readXlsxRows(file);
          const row = rows.find(r => r.join(' ').replace(/[_\s]/g, '').toLowerCase().includes(MATERIAL.replace(/[_\s]/g, '').toLowerCase()));
          s.observe(`header: ${rows[0]?.join(' | ')} · row: ${row?.join(' | ')}`);
          expect(row?.map(c => num(c))).toContain(shared.onHandNow);
        });
      });
    } else for (const id of ['INV-REG-20', 'INV-REG-15', 'INV-REG-24', 'INV-REG-22']) run.skip(meta(id, 'Depends on the run record', 'Positive'), 'INV-REG-02 (the run record) did not pass');

    // ---- More records per run (user decision 2 Dec 2026: "You can create more record") ----
    // Each activity is 1 item with the comment "INV <YYMMDD-HHMM> <case>", checked in History and against the balances.
    const LOC_A = process.env.SCP_INV_LOC_A || 'Cntr_Area_One'; // storage location that holds the stock
    const balances = async () => { // "From location" options: "<location> — <n> <UoM>" (balance per storage location)
      const opts = (await options(selectWith('Choose a location').first())).filter(o => !/^Choose/.test(o));
      return opts.map(o => ({ label: o, name: o.split('—')[0].trim(), qty: num(o.split('—')[1]) }));
    };
    const entryAt = async tag => { const h = await historyText(); const i = h.indexOf(tag); return i < 0 ? null : h.slice(Math.max(0, i - 260), i + tag.length); };
    const record = async (act, { tag, qty = 1, from, toIndex, intoIndex, scheduleIndex = 1 }) => {
      await activity(act);
      await selectWith('Choose an item').first().selectOption({ index: 1 });
      await panel().locator('input[type="number"]').first().fill(String(qty));
      const locs = selectWith('Choose a location');
      if (from) await locs.first().selectOption({ label: (await balances()).find(b => b.name === from).label });
      if (toIndex !== undefined) await locs.nth(1).selectOption({ index: toIndex });
      if (intoIndex !== undefined) await locs.first().selectOption({ index: intoIndex });
      await selectWith('Choose a submittal').first().selectOption({ index: 1 }); await k.settle(1200);
      await schedule().selectOption({ index: scheduleIndex }).catch(() => null);
      await panel().locator('textarea').first().fill(tag);
      const name = act === 'Add stock' ? 'add stock' : act.toLowerCase();
      await submit(name).click(); await k.settle(2500);
      const recorded = !(await submit(name).isVisible().catch(() => false));
      const message = recorded ? '' : ((await flat(panel())).match(/[^.]{0,80}(cannot|can't|must|exceed|more than|greater|same location|different|invalid|not enough|insufficient)[^.]{0,80}/i) || [''])[0];
      if (!recorded) await cancelForm();
      return { recorded, message };
    };
    const toNameIndex = async (want, exclude) => { // index of a To/Into option by name (names can repeat, e.g. "Location 2")
      const opts = await options(selectWith('Choose a location').last());
      return opts.findIndex((o, i) => i > 0 && (want ? o.trim() === want : o.trim() !== exclude));
    };
    const caseTag = id => `${TAG} ${id}`;
    const activityCase = (id, title, kind, body) => run.scenario(meta(id, title, kind), async s => { await openTab(); await openPanel(); await body(s); });

    await activityCase('INV-REG-03', 'Loss', 'Positive', async s => {
      await s.step(`Loss: 1 × ${MATERIAL} from ${LOC_A}, comment "${caseTag('L03')}" → recorded; ON HAND and ${LOC_A} fall by one pack; History lists the loss`, async () => {
        const before = await onHand();
        const r = await record('Loss', { tag: caseTag('L03'), from: LOC_A }); s.observe(JSON.stringify(r));
        expect(r.recorded, `loss recorded (${r.message})`).toBe(true);
        await expect.poll(async () => !!(await entryAt(caseTag('L03'))), { timeout: 20000 }).toBe(true);
        const e = await entryAt(caseTag('L03')); s.observe(e.replace(/\s+/g, ' ').slice(-200));
        expect(await onHand()).toBeLessThan(before);
      }, { attempts: 1 });
    });
    await activityCase('INV-REG-04', 'Return reduces stock and writes back to Procurement', 'Positive', async s => {
      await s.step(`Return to supplier: 1 × ${MATERIAL} from ${LOC_A}, first submittal and schedule, comment "${caseTag('R04')}" → recorded; ON HAND falls; History lists the return`, async () => {
        const before = await onHand(); shared.returnRowBefore = await rowData(MATERIAL).catch(() => null);
        const r = await record('Return', { tag: caseTag('R04'), from: LOC_A }); s.observe(JSON.stringify(r));
        expect(r.recorded, `return recorded (${r.message})`).toBe(true);
        await expect.poll(async () => !!(await entryAt(caseTag('R04'))), { timeout: 20000 }).toBe(true);
        expect(await onHand()).toBeLessThan(before);
      }, { attempts: 1 });
      await s.step(`Grid row ${MATERIAL} after the return → "Received" (Procurement) is lower than before (the return is written back)`, async () => {
        await closePanel();
        const after = await rowData(MATERIAL); s.observe(`received ${shared.returnRowBefore?.received} → ${after.received}`);
        expect(num(after.received)).toBeLessThan(num(shared.returnRowBefore?.received));
      });
    });
    await activityCase('INV-REG-05', 'Manual incoming on a partial schedule', 'Positive', async s => {
      await s.step(`Add stock (unplanned): 1 × ${MATERIAL} into ${LOC_A}, first submittal and its first schedule, comment "${caseTag('A05')}" → recorded; ON HAND rises; History lists it`, async () => {
        const before = await onHand();
        await activity('Add stock');
        const r = await record('Add stock', { tag: caseTag('A05'), intoIndex: await toNameIndex(LOC_A) }); s.observe(JSON.stringify(r));
        expect(r.recorded, `add stock recorded (${r.message})`).toBe(true);
        await expect.poll(async () => !!(await entryAt(caseTag('A05'))), { timeout: 20000 }).toBe(true);
        expect(await onHand()).toBeGreaterThan(before);
      }, { attempts: 1 });
    });
    // INV-REG-06 (2 Dec 2026): the app RECORDS incoming beyond the schedule (999,999 items were accepted on 2 Dec and
    // reversed with a Loss). The upload template says incoming above the required quantity "is recorded and raised as an
    // over delivery". So a small over-quantity (50) is used and reversed at once; the case reports the open question.
    await activityCase('INV-REG-06', 'Incoming beyond the scheduled quantity rejected', 'Negative', async s => {
      await s.step(`Add stock: 50 × ${MATERIAL} on the first schedule (beyond its quantity), comment "${caseTag('A06')}" → expected: not recorded; if recorded, reversed at once with a Loss of 50`, async () => {
        const before = await onHand();
        await activity('Add stock');
        const r = await record('Add stock', { tag: caseTag('A06'), qty: 50, intoIndex: await toNameIndex(LOC_A) }); s.observe(JSON.stringify(r));
        if (r.recorded) {
          const back = await record('Loss', { tag: `${caseTag('A06')} reversal`, qty: 50, from: LOC_A });
          s.observe(`reversal ${JSON.stringify(back)} · on hand ${before} → ${await onHand()}`);
          throw new Error('Incoming beyond the scheduled quantity is accepted (Add stock 50 on the first schedule was recorded; reversed with a Loss) – the upload template says it "is recorded and raised as an over delivery": is a rejection still expected?');
        }
        expect(await onHand()).toBe(before);
      }, { attempts: 1 });
    });
    await activityCase('INV-REG-10', 'Move to the same location rejected', 'Negative', async s => {
      await s.step(`Move form: From ${LOC_A} → the "To location" list does not offer ${LOC_A} (a move to the same location cannot be chosen); nothing recorded`, async () => {
        await activity('Move');
        const before = await balances();
        const locs = selectWith('Choose a location');
        await locs.first().selectOption({ label: before.find(b => b.name === LOC_A).label }); await k.settle(800);
        const to = (await options(locs.nth(1))).filter(o => !/^Choose/.test(o)).map(o => o.trim());
        s.observe(`To options with From ${LOC_A}: ${to.join(', ')}`);
        await cancelForm();
        expect(to, `${LOC_A} offered as To location`).not.toContain(LOC_A);
        expect(to.length, 'other locations offered').toBeGreaterThan(0);
      }, { attempts: 1 });
    });
    await activityCase('INV-REG-11', 'Move between two locations', 'Positive', async s => {
      await s.step(`Move: 1 × ${MATERIAL} from ${LOC_A} to another storage location of the site, comment "${caseTag('M11')}" → recorded; ${LOC_A} falls and the other location rises by the same amount; ON HAND unchanged`, async () => {
        await activity('Move');
        const before = await balances(); const total = await onHand();
        const toIndex = await toNameIndex(null, LOC_A);
        const toName = (await options(selectWith('Choose a location').last()))[toIndex].trim();
        const r = await record('Move', { tag: caseTag('M11'), from: LOC_A, toIndex }); s.observe(`${JSON.stringify(r)} · to ${toName}`);
        expect(r.recorded, `move recorded (${r.message})`).toBe(true);
        await activity('Move'); const after = await balances(); await cancelForm();
        const a0 = before.find(b => b.name === LOC_A).qty, a1 = after.find(b => b.name === LOC_A).qty;
        const sum = list => list.filter(b => b.name !== LOC_A).reduce((x, b) => x + b.qty, 0);
        s.observe(`${LOC_A} ${a0} → ${a1}; others ${sum(before)} → ${sum(after)}`);
        expect(a1).toBeLessThan(a0);
        expect(sum(after) - sum(before)).toBe(a0 - a1);
        expect(await onHand()).toBe(total);
      }, { attempts: 1 });
    });
    await run.scenario(meta('INV-REG-23', 'Site isolation', 'Positive'), async s => {
      await s.step('Toolbar site select → "Location 1" and "Location 2" listed; choosing each site shows only its own stock (grid counter / on-hand differ, no cross-site rows)', async () => {
        await openTab(); await closePanel();
        const siteSel = main.locator('select').filter({ has: page.locator('option', { hasText: 'All sites' }) }).first();
        const sites = (await options(siteSel)).filter(o => o !== 'All sites'); s.observe(`sites: ${sites.join(', ')}`);
        expect(sites.length, 'two sites on the project').toBeGreaterThan(1);
        const seen = {};
        for (const site of sites) {
          await siteSel.selectOption({ label: site }); await k.settle(2500);
          const row = gridRow(MATERIAL);
          seen[site] = (await row.isVisible().catch(() => false)) ? num((await rowData(MATERIAL))['on hand']) : 0;
        }
        await siteSel.selectOption({ label: 'All sites' }).catch(() => null); await k.settle(2000);
        const all = num((await rowData(MATERIAL))['on hand']);
        s.observe(`${MATERIAL} on hand per site ${JSON.stringify(seen)} · all sites ${all}`);
        expect(Object.values(seen).reduce((a, b) => a + b, 0), 'sites add up to All sites').toBe(all);
      });
    });

    // ---------------- Upload (Inventory tab › site selected › "Upload"), automated 2 Dec 2026 ----------------
    // Dialog "Upload inventory activities": "Download template" (sheet "Inventory Template", 12 columns, lists on _Lists),
    // "Choose file", "Upload". Nothing is saved unless every row is valid; failures offer an error file.
    const { writeUpload } = require('./support/pm-workbook');
    const { readWorkbook } = require('../../utils/bulk-upload/inventory-workbook');
    const up = {};
    const siteSelect = () => main.locator('select').filter({ has: page.locator('option', { hasText: 'All sites' }) }).first();
    const upDialog = () => page.locator('div.fixed.inset-0, [role=dialog]').filter({ hasText: 'Upload inventory activities' }).last();
    const openUpload = async () => {
      await openTab(); await closePanel();
      await siteSelect().selectOption({ label: SITE || 'Location 1' }); await k.settle(2000);
      await main.getByRole('button', { name: /^Upload$/ }).first().click();
      await expect(upDialog()).toBeVisible({ timeout: 15000 });
    };
    const prepareUpload = async s => {
      if (up.template) return;
      // A schedule line of the material: "<DD/MM/YYYY>-<material>-<PO>" from the Issue form (first submittal, first schedule).
      await openTab(); await openPanel(); await activity('Issue');
      const sub = (await options(selectWith('Choose a submittal').first())).filter(o => !/^Choose/.test(o))[0];
      await selectWith('Choose a submittal').first().selectOption({ label: sub }); await k.settle(1500);
      const sched = (await options(schedule())).filter(o => !/^Choose/.test(o))[0] || '';
      await cancelForm(); await closePanel();
      // The schedule date is shown in the project's own format (NeuralRays_Demo: MM/DD/YYYY) and the upload reads dates in
      // the project format by default ("Confirm date format" › Continue), so the date is written exactly as shown.
      const afterMat = sched.indexOf(`-${MATERIAL}-`);
      const po = afterMat >= 0 ? sched.slice(afterMat + MATERIAL.length + 2) : ((sched.match(/-([^-]+)$/) || [])[1] || '');
      up.schedule = { submittal: sub, date: (sched.match(/\d{2}\/\d{2}\/\d{4}/) || [''])[0], po };
      await openUpload();
      const dl = page.waitForEvent('download', { timeout: 30000 });
      await upDialog().getByRole('button', { name: 'Download template', exact: true }).click();
      const d0 = await dl; up.template = path.join(outDir || 'reports', `inv-template-${STAMP}.xlsx`); await d0.saveAs(up.template);
      const lists = readWorkbook(up.template)._Lists || [];
      const col = c => lists.map((r, i) => r[`${c}${i + 1}`]).filter(Boolean);
      const mi = col('C').findIndex(v => new RegExp(`- ${esc(MATERIAL)}$`).test(v));
      up.material = col('C')[mi]; up.item = col('H')[mi];
      await upDialog().getByRole('button', { name: 'Cancel', exact: true }).click().catch(() => page.keyboard.press('Escape'));
      s.observe(`schedule ${sched} → ${JSON.stringify(up.schedule)} · material "${up.material}" item "${up.item}"`);
      expect(up.material, `${MATERIAL} in the template list`).toBeTruthy();
    };
    const upRow = ({ action, qty, from = LOC_A, to = '', comments = '' }) => ({
      'Submittal No': up.schedule.submittal, Material: up.material, Item: up.item, 'Date Required On Site': up.schedule.date, 'PO Number': up.schedule.po,
      Action: action, 'From Location': from, 'To Location': to, Quantity: qty, UoM: '', Supplier: '', Comments: comments });
    const uploadRows = async (name, rows) => {
      const file = writeUpload({ template: up.template, sheet: 'Inventory Template', rows, output: path.join(outDir || 'reports', 'uploads', `${name}.xlsx`) });
      await openUpload();
      await upDialog().locator('input[type=file]').setInputFiles(file); await k.settle(1500);
      // "Confirm date format" (project format preselected) appears once the file is chosen.
      const confirmFmt = page.locator('div.fixed.inset-0, [role=dialog]').filter({ hasText: 'Confirm date format' }).last();
      if (await confirmFmt.isVisible({ timeout: 5000 }).catch(() => false)) { await confirmFmt.getByRole('button', { name: 'Continue', exact: true }).click(); await k.settle(1500); }
      const go = upDialog().getByRole('button', { name: 'Upload', exact: true });
      if (await go.isEnabled().catch(() => false)) await go.click();
      await expect.poll(async () => /success|uploaded|saved|failed|error/i.test(await flat(upDialog())), { timeout: 60000 }).toBe(true).catch(() => null);
      await k.settle(1500);
      const text = await flat(upDialog());
      let errors = null;
      const errBtn = upDialog().getByRole('button', { name: /error file/i }).or(upDialog().getByText(/Download error file/i)).first();
      if (await errBtn.isVisible().catch(() => false)) {
        const dl = page.waitForEvent('download', { timeout: 30000 }); await errBtn.click();
        const f = path.join(outDir || 'reports', 'uploads', `${name}-errors.xlsx`); await (await dl).saveAs(f);
        errors = Object.values(readWorkbook(f)).flat().map(r => Object.values(r).join(' | '));
      }
      await upDialog().getByRole('button', { name: /^(Close|Cancel|×)$/ }).first().click().catch(() => page.keyboard.press('Escape'));
      await k.settle(1500);
      return { text: text.replace(/Upload inventory activities[\s\S]*?Download template/, '').slice(0, 300), errors };
    };
    const handBalance = async () => { await openTab(); await openPanel(); const v = await onHand(); return v; };
    const tagged = id => `${TAG} ${id}`;

    const u19 = await run.scenario(meta('INV-REG-19', 'Upload with optional columns blank', 'Positive'), async s => {
      await s.step('Inventory tab › site › "Upload" › "Download template" → sheet "Inventory Template"; a schedule line of the material is read for the rows', () => prepareUpload(s), { critical: true });
      await s.step(`Upload one row: Loss, 1 × ${MATERIAL} from ${LOC_A}, UoM / Supplier / Comments blank → saved; ON HAND falls`, async () => {
        const before = await handBalance();
        const r = await uploadRows(`${STAMP}-u19`, [upRow({ action: 'Loss', qty: 1 })]); s.observe(JSON.stringify(r).slice(0, 500));
        expect(r.errors, `no error file (${r.text})`).toBeNull();
        expect(r.text, 'upload saved').toMatch(/All rows were valid and have been saved/i);
        await k.settle(3000); const after = await handBalance(); s.observe(`on hand ${before} → ${after}`);
        expect(after).toBeLessThan(before);
      }, { attempts: 1 });
    });
    if (u19 && u19.status === 'Passed') {
      await run.scenario(meta('INV-REG-17', 'Upload applies rows top to bottom', 'Positive'), async s => {
        await s.step(`Upload two rows (Issue To Construction 1 "${tagged('U17a')}", Loss 1 "${tagged('U17b')}") → saved; ON HAND falls by both; History lists both comments`, async () => {
          const before = await handBalance(); const pack = await packSize();
          const r = await uploadRows(`${STAMP}-u17`, [upRow({ action: 'Issue To Construction', qty: 1, comments: tagged('U17a') }), upRow({ action: 'Loss', qty: 1, comments: tagged('U17b') })]);
          s.observe(JSON.stringify(r).slice(0, 500));
          expect(r.errors, `no error file (${r.text})`).toBeNull();
          await openTab(); await openPanel();
          await expect.poll(async () => (await historyText()).includes(tagged('U17a')) && (await historyText()).includes(tagged('U17b')), { timeout: 30000 }).toBe(true);
          const after = await onHand(); s.observe(`on hand ${before} → ${after} (pack ${pack})`);
          if (pack) expect(before - after).toBe(2 * pack); else expect(after).toBeLessThan(before);
        }, { attempts: 1 });
      });
      await run.scenario(meta('INV-REG-16', 'Upload is all-or-nothing', 'Negative'), async s => {
        await s.step(`Upload Loss 1 ("${tagged('U16')}") + Loss 999,999 → not saved ("nothing saved" / error file with a valid-not-saved row and a stock error); ON HAND unchanged`, async () => {
          const before = await handBalance();
          const r = await uploadRows(`${STAMP}-u16`, [upRow({ action: 'Loss', qty: 1, comments: tagged('U16') }), upRow({ action: 'Loss', qty: 999999, comments: tagged('U16') })]);
          s.observe(JSON.stringify(r).slice(0, 700));
          expect(r.errors, 'error file offered').toBeTruthy();
          up.errorRows = r.errors;
          await openTab(); await openPanel();
          expect(await onHand(), 'nothing saved').toBe(before);
          expect(await historyText(), 'valid row not saved').not.toContain(tagged('U16'));
        }, { attempts: 1 });
      });
      await run.scenario(meta('INV-REG-18', 'Upload available stock matches the form', 'Positive'), async s => {
        await s.step(`Error file of INV-REG-16 → the stock figure it gives for ${LOC_A} matches the Issue form's balance of ${LOC_A} (after the row above it)`, async () => {
          expect(up.errorRows, 'INV-REG-16 error file').toBeTruthy();
          await openTab(); await openPanel(); await activity('Issue');
          const bal = (await balances()).find(b => b.name === LOC_A).qty; const pack = await packSize(); await cancelForm();
          const line = up.errorRows.find(r => /available|enough|stock/i.test(r) && /999999|999,999/.test(r)) || up.errorRows.find(r => /available|enough/i.test(r)) || '';
          const avail = num((line.match(/([\d,.]+)\s*(available|on hand|in stock)/i) || line.match(/(available|stock)[^\d]*([\d,.]+)/i) || [])[1] || (line.match(/(available|stock)[^\d]*([\d,.]+)/i) || [])[2]);
          s.observe(`error row: ${line.slice(0, 200)} · form ${LOC_A} ${bal} · pack ${pack}`);
          const expected = [bal - (pack || 0), pack ? bal / pack - 1 : null, bal].filter(v => v !== null);
          expect(expected, `upload "available" ${avail} vs form balance ${bal}`).toContain(avail);
        });
      });
    } else for (const id of ['INV-REG-17', 'INV-REG-16', 'INV-REG-18']) run.skip(meta(id, 'Depends on the upload template (INV-REG-19)', 'Regression'), 'INV-REG-19 did not pass');

    // ---------------- GRN → inventory (INV-REG-01 / 21), automated 2 Dec 2026 ----------------
    // One run submittal "INV <stamp>" with a White_Cement component (10, PO) → delivery of 2 (1 damaged) taken to GRN.
    // INV-REG-01: on hand rises and History lists the receipt. INV-REG-21: "Received" rises by more than "On hand"
    // (damaged units are counted as received but are not usable stock).
    const grn = await run.scenario(meta('INV-REG-01', 'GRN creates an incoming load', 'Integration'), async s => {
      const { poToday } = require('./support/pl-flow');
      const digits = STAMP.replace('-', ''); shared.grnSub = `INV${digits}`; shared.grnDesc = `INV ${STAMP} grn`;
      await s.step(`Inventory tab → ${MATERIAL} row recorded (On hand, Received) before the delivery`, async () => {
        await openTab(); await closePanel(); await siteSelect().selectOption({ label: SITE || 'Location 1' }).catch(() => null); await k.settle(2000);
        shared.grnBefore = await rowData(MATERIAL); s.observe(JSON.stringify(shared.grnBefore));
      }, { critical: true });
      await s.step(`Procurement Log › "Add Submittal" ${shared.grnSub} (${MATERIAL}) › component QTY 100 Pounds with PO → delivery of 2 items (1 damaged; 1 item = 25 Pounds) › checklist › receive › GRN`, async () => {
        await k.openLog();
        await k.addSubmittal({ spec: `${shared.grnSub}-SPEC`, description: shared.grnDesc, scheduleId: digits.slice(-8), number: shared.grnSub, supplier: process.env.SCP_INV_SUPPLIER || 'CKW10000020', materials: [MATERIAL] });
        await k.toast('Submittal added successfully');
        await k.openLog(); await k.search(shared.grnSub); await k.openSubmittal(shared.grnDesc);
        const t = new Date(); await k.addComponent({ rojDate: new Date(t.getFullYear(), t.getMonth(), t.getDate() + 14), qty: 100, po: `${shared.grnSub}-PO`, poDate: poToday() });
        // Reopen the submittal fresh: the state left by "Add component" kept "Open component" from opening the drawer (2 Dec).
        await k.openLog(); await k.search(shared.grnSub); await k.openSubmittal(shared.grnDesc);
        const r = await k.deliverToGrn({ material: MATERIAL, qty: 2, good: 25, damage: 25, tag: TAG }); // conditions are in Pounds: 1 item = 25
        s.observe(JSON.stringify(r));
      }, { critical: true, attempts: 1 });
      await s.step(`Inventory tab → ${MATERIAL}: On hand higher than before; History lists "Received into stock" today`, async () => {
        await openTab(); await closePanel(); await siteSelect().selectOption({ label: SITE || 'Location 1' }).catch(() => null); await k.settle(2000);
        await expect.poll(async () => num((await rowData(MATERIAL))['on hand']), { timeout: 60000 }).toBeGreaterThan(num(shared.grnBefore['on hand']));
        shared.grnAfter = await rowData(MATERIAL); s.observe(JSON.stringify(shared.grnAfter));
        await openPanel(); expect(await historyText()).toMatch(/Received into stock/);
      });
    });
    if (grn && grn.status === 'Passed') await run.scenario(meta('INV-REG-21', 'Damaged units counted as received', 'Integration'), async s => {
      // REQ-INV-004 / PL-R16: units delivered damaged still enter stock (Incoming Load = delivered QTY incl. damaged).
      // GRN of 2 items = 50 Pounds (good 25 + damaged 25) → On hand must rise by the full 50, not only the good 25.
      await s.step('Grid deltas of the GRN (2 items = 50 Pounds; good 25, damaged 25) → "On hand" rose by the full 50 (damaged units enter stock)', async () => {
        const dr = num(shared.grnAfter.received) - num(shared.grnBefore.received);
        const dh = num(shared.grnAfter['on hand']) - num(shared.grnBefore['on hand']);
        s.observe(`received +${dr}, on hand +${dh}`);
        expect(dh, 'damaged units entered stock with the good ones').toBe(50);
      });
    });
    else run.skip(meta('INV-REG-21', 'Damaged units counted as received', 'Integration'), 'INV-REG-01 (the GRN) did not pass');

    // ---------------- PM-REG-INV-06 Breach notification (2 Dec 2026, heavy data: runs here, not on NRVC_Hall) ----------------
    // Project Management › Inventory Control › "Add Rule": White Cement, Min = the location balance minus half a pack,
    // Max well above, "Notify on min balance breach" → a Loss of 1 item takes the location below Min → a notification.
    // The rule is deleted at the end.
    // Deletes the White_Cement rule on Inventory Control: ⋮ = right-most clickable element on the rule's line → "Delete" →
    // confirm; true when the rule is gone after a reload.
    const deleteCementRule = async () => {
      await page.goto('/inventory-control', { waitUntil: 'domcontentloaded' }); await k.settle(3000);
      const name = main.getByText(/^White.?Cement$/).first();
      if (!(await name.isVisible().catch(() => false))) return true;
      const accept = d => d.accept().catch(() => null); page.on('dialog', accept);
      try {
        await main.locator('div').filter({ has: page.getByText(/^White.?Cement$/) }).filter({ has: page.getByRole('img', { name: 'Menu' }) }).last()
          .getByRole('img', { name: 'Menu' }).first().click(); await k.settle(1200); // ⋮ = <img alt="Menu">; menu "Edit / Delete"
        await page.getByRole('menuitem', { name: /Delete/i }).or(page.getByText(/^Delete$/)).first().click({ timeout: 10000 });
        await k.settle(1200);
        const yes = page.locator('div.fixed.inset-0, [role=dialog]').filter({ visible: true }).last().getByRole('button', { name: /^(Delete|Yes|Confirm|OK|Remove)$/i }).first();
        if (await yes.isVisible().catch(() => false)) await yes.click();
        await k.settle(2500); await page.reload({ waitUntil: 'domcontentloaded' }); await k.settle(3000);
        return !(await main.getByText(/^White.?Cement$/).first().isVisible().catch(() => false));
      } finally { page.off('dialog', accept); }
    };
    await run.scenario({ ...meta('PM-REG-INV-06', 'Breach notification', 'Integration'), module: 'Project Management', submodule: 'Inventory Control' }, async s => {

      let added = false;
      try {
        await s.step(`Inventory tab → balance of ${LOC_A} and the pack size read`, async () => {
          await openTab(); await openPanel(); await activity('Loss');
          shared.locBal = (await balances()).find(b => b.name === LOC_A).qty; shared.pack = await packSize() || 25; await cancelForm();
          shared.siteBal = await onHand(); await closePanel();
          s.observe(`${LOC_A} ${shared.locBal} · site on hand ${shared.siteBal} · pack ${shared.pack}`);
          expect(shared.locBal).toBeGreaterThan(shared.pack);
        }, { critical: true });
        await s.step('Inventory Control › "Add Rule": White Cement, Min = balance − half a pack, Max = balance × 10, "Notify on min balance breach" On, "Add" → rule listed', async () => {
          await page.goto('/inventory-control', { waitUntil: 'domcontentloaded' }); await k.settle(3000);
          if (await main.getByText(/^White.?Cement$/).first().isVisible().catch(() => false)) {
            s.observe(`left-over rule of an earlier run: ${(await main.innerText()).replace(/\s+/g, ' ').match(/Inventory Item[\s\S]{0,80}/)?.[0]} – deleted first`);
            expect(await deleteCementRule(), 'left-over White_Cement rule deleted').toBe(true);
          }
          await main.getByRole('button', { name: 'Add Rule', exact: true }).click(); await k.settle(1500);
          const f = page.locator('div.fixed.inset-0, [role=dialog]').filter({ visible: true }).filter({ hasText: 'Add Rule' }).last();
          await f.getByRole('button', { name: /Choose Inventory Item/ }).click(); await k.settle(800);
          await page.getByRole('option', { name: /White.?Cement/i }).first().click(); await k.settle(500);
          const min = Math.round(shared.siteBal - shared.pack / 2), max = Math.round(shared.siteBal * 10); // the rule compares the site on-hand
          await f.locator('input[type=number]').nth(0).fill(String(min)); await f.locator('input[type=number]').nth(1).fill(String(max));
          await f.getByRole('button', { name: 'Add', exact: true }).click(); await k.settle(2500);
          // The rules list is a card per rule (no table): "Inventory Item / Min Balance / Max Balance" + two switches
          // under the "Notify on Min" / "Notify on Max" headings, and a ⋮ menu (Edit, Delete) at the right edge.
          await expect(main.getByText(/^White.?Cement$/).first(), 'rule listed').toBeVisible({ timeout: 15000 }); added = true;
          const rowY = async () => { const b = await main.getByText(/^White.?Cement$/).first().boundingBox(); return b.y + b.height / 2; };
          const head = await main.getByText('Notify on Min', { exact: true }).first().boundingBox();
          await page.mouse.click(head.x + head.width / 2, await rowY()); await k.settle(2000); // "Notify on Min" switch on
          s.observe(`rule: min ${min}, max ${max} · ${(await main.innerText()).replace(/\s+/g, ' ').match(/Inventory Item[\s\S]{0,120}/)?.[0]}`);
        }, { critical: true, attempts: 1 });
        await s.step(`Inventory tab › Loss 1 × ${MATERIAL} from ${LOC_A} ("${caseTag('INV06')}") → the location falls below Min`, async () => {
          await openTab(); await openPanel();
          const r = await record('Loss', { tag: caseTag('INV06'), from: LOC_A }); s.observe(JSON.stringify(r));
          expect(r.recorded, `loss recorded (${r.message})`).toBe(true);
        }, { critical: true, attempts: 1 });
        await s.step('Management Dashboard › Notifications (within 2 minutes) → a notification about White Cement / the min balance breach', async () => {
          let rows = [];
          await expect.poll(async () => {
            await page.goto('/management-dashboard', { waitUntil: 'domcontentloaded' }); await k.settle(3000);
            await main.getByRole('button', { name: /^Notifications(\s+\d+\+?)?$/ }).or(main.getByRole('tab', { name: /^Notifications/ })).last().click().catch(() => null); await k.settle(2500);
            rows = (await main.locator('tbody tr, li').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')).filter(t => /white.?cement/i.test(t) && !/over delivery|more than required/i.test(t) && /\b(min(imum)?\b|below|breach|threshold|low stock)/i.test(t)); // not "Incoming" (2 Dec: false match)
            return rows.length;
          }, { timeout: 120000, intervals: [15000] }).toBeGreaterThan(0).catch(() => null);
          s.observe(rows.slice(0, 2).join(' ¦ ').slice(0, 300) || 'no breach notification found');
          expect(rows.length, 'breach notification for White Cement').toBeGreaterThan(0);
        });
      } finally {
        if (added) {
          const gone = await deleteCementRule().catch(() => false); s.observe(`clean-up: run rule deleted ${gone}`);
        }
        if (false) {
          const accept = d => d.accept().catch(() => null); page.on('dialog', accept);
          try {
            // ⋮ at the right edge of the card (an icon without a name), then "Delete" (checked 2 Dec 2026).
            const t = await main.getByText(/^White.?Cement$/).first().boundingBox(); const m = await main.boundingBox();
            if (t && m) { await page.mouse.click(m.x + m.width - 60, t.y + t.height / 2); await k.settle(1000); }
            await page.getByText(/^Delete$/).first().click({ timeout: 10000 }).catch(() => null); await k.settle(1000);
            const yes = page.locator('div.fixed.inset-0, [role=dialog]').filter({ visible: true }).last().getByRole('button', { name: /^(Delete|Yes|Confirm|OK|Remove)$/i }).first();
            if (await yes.isVisible().catch(() => false)) await yes.click();
            await k.settle(2000);
          } finally { page.off('dialog', accept); }
        }
      }
    });

    for (const [id, title, why] of [
      ['INV-REG-14', 'Schedule must match the submittal', 'Covered by INV-REG-13 (the schedule list follows the chosen submittal)'],
      ['INV-REG-25', 'Activity date picker', 'Retired (26 Nov 2026): the new forms have no date field – activities are "Dated today"']
    ]) run.skip(meta(id, title, 'Regression'), why);
  } });
});
