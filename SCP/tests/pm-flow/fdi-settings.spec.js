// FDI settings → inspection form (PM-REG-FDI-05a…n, docs/functional-discovery/PM_REGRESSION_SCENARIOS.md), 22 Nov 2026.
// Project Management › First Delivery Inspection Config › "FDI Settings" has four project settings; each case sets them,
// opens a real inspection form (First Delivery Inspections › a run inspection "Auditor Not Yet Assigned" › Self Assign ›
// "Fill Inspection Report") and checks the effect. The four settings are recorded first and ALWAYS restored at the end.
// Run inspections come from Procurement Log part 3 (new material → first delivery → FDI record).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runPmSuite } = require('./support/pm-flow');
const { plKit, SUPPLIER, MATERIAL } = require('./support/pl-flow');
const { waitForFdiRows } = require('./support/fdi-list');

const SUITE = 'FDI settings regression';
const MODULE = 'Project Management';
const SUB = 'First Delivery Inspection Config';
const RUN = `FDS${new Date().toISOString().replace(/\D/g, '').slice(2, 12)}`;
const SETTINGS = ['Need Overall Notes to be captured', 'Enable Uploading of Photos?', 'Photos are mandatory?', 'Provide Link to Submittal Spec Documents?'];
const [NOTES, UPLOADS, MANDATORY, SPEC] = SETTINGS;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fdi-settings-'));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const file = (name, content) => { const p = path.join(tmp, name); fs.writeFileSync(p, content); return p; };

const meta = (id, title, kind = 'Integration') => ({ id, module: MODULE, submodule: SUB, suite: SUITE, title, kind, navPath: [MODULE, SUB] });

test.describe.configure({ mode: 'serial' });
test.setTimeout(2 * 60 * 60 * 1000);

test('FDI settings – effect on the inspection form', async ({ page, browserName }) => {
  await runPmSuite({ page, browserName, suite: SUITE, scenarios: async ({ run, config }) => {
    const k = plKit(page);
    const { main } = k;
    const state = { initial: null, used: [] };

    // ---------------- FDI Settings ----------------
    const openConfig = async () => { await page.goto('/first-delivery-inspection-config', { waitUntil: 'domcontentloaded' }); await k.settle(2500); await main.getByText('FDI Settings', { exact: true }).first().waitFor({ timeout: 30000 }); };
    const box = label => main.locator('label', { hasText: label }).locator('input[type="checkbox"]').first();
    const readSettings = async () => { const out = {}; for (const l of SETTINGS) out[l] = await box(l).isChecked(); return out; };
    // Uploads before "mandatory" (mandatory can only be ticked while uploads is ticked); Save; reload; verify.
    const applySettings = async wanted => {
      await openConfig();
      for (const l of [UPLOADS, NOTES, MANDATORY, SPEC]) if (l in wanted && (await box(l).isChecked()) !== wanted[l]) await box(l).click();
      await main.getByRole('button', { name: 'Save', exact: true }).first().click(); await k.settle(2000);
      await openConfig();
      // The saved values load after the page: poll so an unticked default is not read too early.
      const same = o => Object.keys(wanted).every(l => o[l] === wanted[l]);
      await expect.poll(async () => same(await readSettings()), { timeout: 15000 }).toBe(true).catch(() => null);
      const now = await readSettings();
      for (const l of Object.keys(wanted)) expect(now[l], `${l} saved`).toBe(wanted[l]);
      return now;
    };
    const describe = w => Object.entries(w).map(([l, v]) => `"${l}" ${v ? 'Yes' : 'No'}`).join(', ');

    // ---------------- Inspection forms ----------------
    // 25 Nov 2026: with the grouping unticked the page shows two tables – the category summary first, then the
    // inspections (the one with the "Outcome" column). Only the inspection rows are used.
    const fdiRows = () => main.locator('table').filter({ has: page.getByRole('columnheader', { name: 'Outcome' }) }).first().locator('tbody tr').filter({ has: page.locator('td') });
    // Since 24 Nov 2026 the page opens grouped by material category; the inspection rows show only with the grouping unticked.
    const openList = async () => {
      const once = async () => {
      await page.goto('/first-delivery-inspections', { waitUntil: 'domcontentloaded' }); await k.settle(2500);
      // a page load lets the app pick the newest (run-created) site in the header (OBS-INV-12): put the run site back
      if (await k.keepSite().catch(() => false)) await k.settle(1500);
      const group = k.main.getByRole('checkbox', { name: /Group by (material category|CSI division)/i });
      if (await group.isChecked().catch(() => false)) { await group.uncheck(); await k.settle(2000); }
      };
      await once();
      // 2 Dec 2026: the list request can exceed the app's 10 s timeout ("No inspections found."): reopen until it loads.
      await waitForFdiRows(page, once);
      await fdiRows().first().waitFor({ timeout: 30000 });
    };
    const freeRow = () => fdiRows().filter({ hasText: /Auditor Not Yet Assigned/i }).filter({ hasText: /Auto Fdi|Pld|Pl[tr]/i }).first();
    // Self-assigns the next free run inspection and opens its form; returns the material name.
    // Since 24 Nov 2026 unassigned rows show no "Self Assign" button for this account; run inspections already assigned
    // to it and still "Awaiting Inspection Completion" offer "Fill Inspection Report" – one of those is used instead.
    const mineRow = () => fdiRows().filter({ hasText: /Awaiting Inspection/i }).filter({ hasText: /Auto Fdi|Pld|Pl[tr]/i })
      .filter({ has: page.getByRole('button', { name: 'Fill Inspection Report' }) });
    // 26 Nov 2026 (user decision): a full run submits more inspections than it creates (one per run, pl-regression-3).
    // When no run inspection is left, Self Assign one of the older unassigned inspections of the project instead.
    const olderFreeRow = () => fdiRows().filter({ hasText: /Auditor Not Yet Assigned/i }).filter({ has: page.getByRole('button', { name: 'Self Assign' }) });
    const selfAssign = async pick => {
      await pick.row.getByRole('button', { name: 'Self Assign' }).click();
      await k.toast('You have been assigned as the auditor for this inspection');
    };
    const newForm = async () => {
      await openList();
      await fdiRows().first().waitFor({ timeout: 30000 }).catch(() => null);
      const pickFrom = async (rows, runOnly = true) => {
        for (let i = 0, n = await rows.count(); i < n; i++) {
          // the Material cell (2nd column) shows the material and, on a second line, its question set (since 24 Nov): keep line 1 only
          const cells = await rows.nth(i).getByRole('cell').allInnerTexts();
          const material = ((runOnly ? cells.find(c => /Auto Fdi|Pld|Pl[tr]/i.test(c)) : cells[1]) || '').split(/\n/)[0].trim();
          if (material && !state.used.includes(material)) return { row: rows.nth(i), material };
        }
        return null;
      };
      let pick = await pickFrom(freeRow());
      if (pick && await pick.row.getByRole('button', { name: 'Self Assign' }).isVisible().catch(() => false)) await selfAssign(pick);
      else if ((pick = await pickFrom(mineRow()))) { /* run inspection already assigned to this account */ }
      else {
        pick = await pickFrom(olderFreeRow(), false);
        expect(pick, 'a run inspection, or an older unassigned inspection that offers Self Assign').toBeTruthy();
        s_log(`no run inspection left – older inspection ${pick.material} self-assigned`);
        await selfAssign(pick);
      }
      state.used.push(pick.material);
      await openForm(pick.material);
      return pick.material;
    };
    const s_log = text => console.log(`      note: ${text}`);
    const openForm = async material => {
      await openList();
      // After "Save Progress" the row action can read differently from "Fill Inspection Report" – accept any form-opening action.
      const action = page.getByRole('button', { name: /Fill Inspection Report|Continue|Resume|Edit (Inspection|Report)/i });
      const row = fdiRows().filter({ hasText: material }).filter({ has: action }).first();
      await expect(row, `inspection row for ${material} with a form action`).toBeVisible({ timeout: 30000 });
      s_log(`Row actions for ${material}: ${(await row.getByRole('button').allInnerTexts()).join(' / ')}`);
      await row.getByRole('button', { name: /Fill Inspection Report|Continue|Resume|Edit (Inspection|Report)/i }).first().click();
      await expect(page).toHaveURL(/\/form/, { timeout: 30000 });
      await page.getByRole('button', { name: 'Submit Inspection' }).waitFor({ timeout: 30000 }); await k.settle(1500);
    };
    const formText = async () => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    const answerAllPass = async () => {
      const pass = page.getByRole('button', { name: /^pass$/i }).or(page.getByRole('radio', { name: /^pass$/i }));
      for (let i = 0, n = await pass.count(); i < n; i++) await pass.nth(i).click();
      const texts = page.locator('main textarea:visible, main input[type="text"]:visible');
      for (let i = 0, n = await texts.count(); i < n; i++) if (!(await texts.nth(i).inputValue())) await texts.nth(i).fill(`${RUN} answer`);
      // Since 24 Nov 2026 the form ends with a required "Inspection outcome": "Does the product match the approved
      // submittal? *" and "Inspection status *" (Accepted / Rejected / Pending Review) – without them Submit is refused.
      const outcome = page.locator('main').getByText('Inspection outcome', { exact: true }).locator('xpath=..');
      const pickIn = async (label, wanted) => {
        const sel = outcome.locator('select').filter({ has: page.locator('option', { hasText: wanted }) }).first();
        if (!(await sel.count())) return;
        const opt = (await sel.locator('option').allInnerTexts()).find(o => wanted.test(o.trim()));
        if (opt) await sel.selectOption({ label: opt.trim() });
      };
      if (await outcome.isVisible().catch(() => false)) {
        await pickIn('match', /^Yes\b/i);
        await pickIn('status', /^Accepted$/i);
      }
    };
    const addPhoto = async files => {
      const ch = page.waitForEvent('filechooser', { timeout: 15000 });
      await page.getByRole('button', { name: /Add photo/i }).first().click();
      await (await ch).setFiles(files); await k.settle(2000);
    };
    const photoSection = () => page.getByRole('button', { name: /Add photo/i }).first().isVisible().catch(() => false);
    const notesField = () => page.getByText(/Overall Notes|Observation\s*\/\s*Notes/i).first().isVisible().catch(() => false);
    // The outcome can be empty again after "Save Progress", a photo upload or a reopen: fill it right before every submit.
    const fillOutcome = async () => {
      const outcome = page.locator('main').getByText('Inspection outcome', { exact: true }).locator('xpath=..');
      if (!(await outcome.isVisible().catch(() => false))) return;
      for (const wanted of [/^Yes\b/i, /^Accepted$/i]) {
        const sel = outcome.locator('select').filter({ has: page.locator('option', { hasText: wanted }) }).first();
        if (!(await sel.count())) continue;
        const opt = (await sel.locator('option').allInnerTexts()).find(o => wanted.test(o.trim()));
        if (opt) await sel.selectOption({ label: opt.trim() });
      }
    };
    const submit = async () => { await fillOutcome(); await page.getByRole('button', { name: 'Submit Inspection' }).click(); await k.settle(2500); };
    const submitted = () => page.getByText('Inspection Detail').first().isVisible({ timeout: 30000 }).catch(() => false);

    const login = await run.scenario({ ...meta('FDS-SETUP', 'Sign in and record the FDI Settings', 'Setup'), always: true }, async s => {
      await k.signIn(s, config);
      await s.step('Project Management › First Delivery Inspection Config → record the four FDI Settings (restored at the end)', async () => {
        await openConfig(); state.initial = await readSettings();
        s.observe(describe(state.initial));
      }, { critical: true });
    });
    if (login.status !== 'Passed') { run.abort('Sign-in failed'); return; }

    // ================= FDI-05e / 05f (automated 2 Dec 2026) =================
    // Only a question set created by earlier automation runs is changed ("FDI Question Set N <yyyymmdd>", "Set PMR2-…"):
    // its categories are run categories, so no real inspection form gets the temporary question. The question is
    // deleted at the end of 05f (also when 05e fails).
    const AUTO_SET = /^(FDI Question Set \d+ \d{8}|Set PMR2-\d+|SET PMR2-\d+)/;
    // User 2 Dec 2026: more than one question per run (two Text questions).
    const QS = [`FDI Q1 ${RUN}`, `FDI Q2 ${RUN}`];
    const Q = QS.join('" and "');
    const qs = { questions: QS };
    const dlg = () => page.locator('div.fixed.inset-0').filter({ visible: true }).last();
    const setTab = name => main.getByRole('button', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first();
    const qTable = () => main.locator('table').filter({ has: page.getByText('Added On') }).first();
    const deleteQuestion = async () => {
      await openConfig(); await setTab(qs.set).click(); await k.settle(2000);
      let found = 0;
      for (const text of QS) {
        const row = qTable().locator('tbody tr').filter({ hasText: text }).first();
        if (!(await row.isVisible().catch(() => false))) continue;
        found += 1;
        const accept = d => d.accept().catch(() => null); page.on('dialog', accept);
        try {
          await row.getByRole('button', { name: 'Delete', exact: true }).click(); await page.waitForTimeout(800);
          const yes = dlg().getByRole('button', { name: /^(Delete|Yes|Confirm|OK|Remove)$/i }).first();
          if (await yes.isVisible().catch(() => false)) await yes.click();
          await k.settle(2000);
        } finally { page.off('dialog', accept); }
        await expect(qTable().locator('tbody tr').filter({ hasText: text })).toHaveCount(0, { timeout: 15000 });
      }
      if (!found) return false;
      qs.deleted = true;
      return true;
    };
    try {
      await run.scenario(meta('PM-REG-FDI-05a', '"Need Overall Notes" shows / hides the notes field'), async s => {
        await s.step(`FDI Settings: ${NOTES} Yes, Save → a new inspection form has an Overall Notes / Observation-Notes field`, async () => {
          await applySettings({ [NOTES]: true });
          state.viewForm = await newForm();
          const shown = await notesField(); s.observe(`notes field ${shown ? 'shown' : 'not shown'} · ${(await formText()).slice(-300)}`);
          expect(shown, 'notes field shown').toBe(true);
        }, { critical: true });
        await s.step(`${NOTES} No, Save → reopen the same form → no notes field`, async () => {
          await applySettings({ [NOTES]: false });
          await openForm(state.viewForm);
          expect(await notesField(), 'notes field hidden').toBe(false);
        });
      });
      await run.scenario(meta('PM-REG-FDI-05g', 'Uploads off hides the Photos section'), async s => {
        await s.step(`${UPLOADS} No (mandatory No), Save → reopen the form → no "Add photo"`, async () => {
          await applySettings({ [UPLOADS]: false });
          await openForm(state.viewForm);
          expect(await photoSection(), 'Photos section hidden').toBe(false);
        });
      });
      // Run submittals have a Spec Section No without linked documents (seen 22 Nov 2026), which is case 05l.
      await run.scenario(meta('PM-REG-FDI-05l', 'Spec link on, Spec Section No without documents → clear "no documents" state'), async s => {
        await s.step(`${SPEC} Yes, Save → form of a run inspection shows "No documents linked for this Spec Section No." and no error`, async () => {
          await applySettings({ [SPEC]: true });
          await openForm(state.viewForm);
          const text = await formText(); s.observe(text.slice(-300));
          expect(text).toContain('No documents linked for this Spec Section No.');
          expect(text).not.toMatch(/something went wrong|error occurred/i);
        });
        await s.step(`${SPEC} No, Save → reopen the form → no "Submittal Spec Documents" section`, async () => {
          await applySettings({ [SPEC]: false });
          await openForm(state.viewForm);
          expect(await formText()).not.toContain('Submittal Spec Documents');
        });
      });
      await run.scenario(meta('PM-REG-FDI-05h', 'Upload accepts jpg, png, pdf, xlsx, csv'), async s => {
        await s.step(`${UPLOADS} Yes, Save → in the form add one file each: .jpg, .png, .pdf, .xlsx, .csv → every file listed`, async () => {
          await applySettings({ [UPLOADS]: true, [MANDATORY]: false });
          await openForm(state.viewForm);
          const names = ['jpg', 'png', 'pdf', 'xlsx', 'csv'].map(ext => `${RUN}-file.${ext}`);
          const files = names.map(n => file(n, n.endsWith('png') || n.endsWith('jpg') ? PNG : n.endsWith('csv') ? 'a,b\n1,2\n' : 'x'));
          const rejected = [];
          for (const f of files) { await addPhoto(f).catch(() => null); const msg = (await page.getByRole('status').allInnerTexts()).join(' '); if (/not (allowed|supported)|invalid/i.test(msg)) rejected.push(`${path.basename(f)}: ${msg.slice(0, 80)}`); }
          const text = await formText();
          const listed = names.filter(n => text.includes(n));
          const images = await page.locator('main img').count();
          s.observe(`listed by name: ${listed.join(', ') || 'none'}; images on the form: ${images}; rejected: ${rejected.join(' | ') || 'none'}`);
          expect(rejected, 'all five types accepted').toEqual([]);
          // Each attachment must appear on the form: images as thumbnails, other files by name.
          expect(images + listed.filter(n => !/\.(png|jpg)$/.test(n)).length, 'jpg, png, pdf, xlsx and csv all listed on the form').toBeGreaterThanOrEqual(5);
        });
      });
      await run.scenario(meta('PM-REG-FDI-05b', 'Uploads on, photos not mandatory → submit without a photo'), async s => {
        await s.step(`${UPLOADS} Yes, ${MANDATORY} No → new form: Photos section present; answer every question, no photo, "Submit Inspection" → submitted, no photo message`, async () => {
          await applySettings({ [UPLOADS]: true, [MANDATORY]: false });
          await newForm();
          expect(await photoSection(), 'Photos section present').toBe(true);
          await answerAllPass(); await submit();
          const photoMsg = await page.getByText('At least one photo is required before submitting this inspection.').first().isVisible().catch(() => false);
          expect(photoMsg, 'no photo validation').toBe(false);
          expect(await submitted(), 'Inspection Detail shown').toBe(true);
        });
      });
      await run.scenario(meta('PM-REG-FDI-05c', 'Photos mandatory: save allowed, submit needs a photo'), async s => {
        await s.step(`${UPLOADS} Yes, ${MANDATORY} Yes → new form, answer every question without a photo → "Save Progress" succeeds; "Submit Inspection" → photo message, not submitted`, async () => {
          await applySettings({ [UPLOADS]: true, [MANDATORY]: true });
          state.photoForm = await newForm();
          // Assigned run inspections are reused across runs: one can already hold photos from an earlier "Save Progress",
          // which makes the mandatory-photo check meaningless (26 Nov: Auto Fdi 2611221134 had 4). Take a form without photos.
          const photos = () => page.locator('main img').filter({ hasNot: page.locator('[alt*="logo" i]') }).count();
          for (let i = 0; i < 4 && await photos() > 0; i++) {
            s.observe(`${state.photoForm} already holds ${await photos()} saved photo(s) – next run inspection`);
            state.photoForm = await newForm();
          }
          expect(await photos(), 'a form without saved photos').toBe(0);
          await answerAllPass();
          await page.getByRole('button', { name: 'Save Progress' }).click(); await k.settle(2000);
          s.observe(`after Save Progress: ${(await page.getByRole('status').allInnerTexts()).join(' | ') || '(no message)'}`);
          await submit();
          await expect(page.getByText('At least one photo is required before submitting this inspection.').first()).toBeVisible();
          expect(await submitted()).toBe(false);
        }, { critical: true });
        await s.step('Add two photos, "Save Progress", reopen the form in edit mode → both thumbnails shown (PM-REG-FDI-05i, edit mode)', async () => {
          await addPhoto(file(`${RUN}-a.png`, PNG)); await addPhoto(file(`${RUN}-b.png`, PNG)); // the picker takes one file at a time
          await page.getByRole('button', { name: 'Save Progress' }).click(); await k.settle(2000);
          await openForm(state.photoForm);
          state.thumbsEdit = await page.locator('main img').filter({ hasNot: page.locator('[alt*="logo" i]') }).count();
          s.observe(`images in edit mode: ${state.thumbsEdit}`);
          expect(state.thumbsEdit).toBeGreaterThanOrEqual(2);
        });
        await s.step('"Submit Inspection" → submitted (Inspection Detail)', async () => { await submit(); expect(await submitted()).toBe(true); });
      });
      await run.scenario(meta('PM-REG-FDI-05i', 'Photo thumbnails in edit and view mode'), async s => {
        await s.step('Submitted report of PM-REG-FDI-05c (Inspection Detail) → the photo thumbnails are shown in view mode; edit mode had them too', async () => {
          if (!(await submitted())) throw new Error('PM-REG-FDI-05c did not submit the report');
          const view = await page.locator('main img').count();
          s.observe(`edit mode ${state.thumbsEdit}, view mode ${view} images`);
          expect(state.thumbsEdit || 0).toBeGreaterThanOrEqual(2);
          expect(view).toBeGreaterThanOrEqual(2);
        });
      });
      await run.scenario(meta('PM-REG-FDI-05j', 'Photo popup with Next / Previous'), async s => {
        await s.step('Inspection Detail: click the first photo thumbnail → full-size popup; Next / Previous move between the photos without closing', async () => {
          await page.locator('main img').last().click(); await k.settle(1000);
          const next = page.getByRole('button', { name: /next|›|→/i }).last();
          const prev = page.getByRole('button', { name: /prev|‹|←/i }).last();
          const popup = await page.locator('[role="dialog"], .fixed.inset-0').filter({ visible: true }).count();
          s.observe(`popup layers ${popup}; next ${await next.isVisible().catch(() => false)}; previous ${await prev.isVisible().catch(() => false)}`);
          expect(popup, 'popup open').toBeGreaterThan(0);
          await next.click(); await k.settle(500); await prev.click(); await k.settle(500);
          expect(await page.locator('[role="dialog"], .fixed.inset-0').filter({ visible: true }).count(), 'popup still open').toBeGreaterThan(0);
          await page.keyboard.press('Escape');
        });
      });
      await run.scenario(meta('PM-REG-FDI-05n', 'A submitted report keeps the settings it was made with'), async s => {
        await s.step(`${NOTES} Yes, uploads Yes, mandatory No → new form: fill the notes field with "${RUN} notes", answer all, submit → Inspection Detail shows "${RUN} notes"`, async () => {
          await applySettings({ [NOTES]: true, [UPLOADS]: true, [MANDATORY]: false });
          state.notesForm = await newForm();
          await answerAllPass();
          const notes = page.getByText(/Overall Notes|Observation\s*\/\s*Notes/i).first().locator('xpath=following::textarea[1]');
          await notes.fill(`${RUN} notes`);
          await submit();
          expect(await submitted()).toBe(true);
          await expect(page.getByText(`${RUN} notes`).first()).toBeVisible();
          state.reportUrl = page.url();
        }, { critical: true });
        await s.step(`${NOTES} No, Save → the submitted report still shows "${RUN} notes"; a new form has no notes field`, async () => {
          await applySettings({ [NOTES]: false });
          await page.goto(state.reportUrl, { waitUntil: 'domcontentloaded' }); await k.settle(3000);
          await expect(page.getByText(`${RUN} notes`).first(), 'submitted report unchanged').toBeVisible({ timeout: 20000 });
          await openForm(state.viewForm);
          expect(await notesField(), 'new form follows the new setting').toBe(false);
        });
      });
      // Candidate: an inspection in a category whose question set was created by automation. A form keeps the questions it
      // had when it was first opened (seen 2 Dec 2026: an added question is not on an already-opened form, and "Unassign
      // Self" does not reset it), so 05e needs an inspection nobody has opened yet ("Self Assign"); 05f works with either.
      const findCandidate = async () => {
        await openList();
        const sets = {};
        for (const cells of await main.locator('table').first().locator('tbody tr').evaluateAll(rs => rs.map(r => [...r.cells].map(c => c.innerText.trim())))) {
          const category = (cells[0] || '').split('\n')[0].trim(); const set = ((cells[1] || '').split(' · ')[0] || '').trim();
          if (category && AUTO_SET.test(set)) sets[category] = set;
        }
        qs.sets = sets;
        const rows = fdiRows();
        for (const preferred of ['Self Assign', 'Fill Inspection Report']) {
          for (let i = 0, n = await rows.count(); i < n && !qs.material; i++) {
            const row = rows.nth(i);
            const cells = (await row.getByRole('cell').allInnerTexts()).map(t => t.trim());
            const category = (cells[2] || '').split('\n')[0].trim();
            if (!sets[category] || !(await row.getByRole('button', { name: preferred, exact: true }).isVisible().catch(() => false))) continue;
            Object.assign(qs, { material: cells[1].split('\n')[0].replace(/⚠/g, '').trim(), category, set: sets[category], submittal: cells[4], action: preferred });
          }
        }
        return qs;
      };
      const addRunQuestion = async s => {
        await openConfig(); await setTab(qs.set).click(); await k.settle(2000);
        for (const text of QS) {
          await main.getByRole('button', { name: 'Add Question', exact: true }).first().click();
          await expect(dlg()).toContainText(`Adding to Question Set: ${qs.set}`);
          await dlg().locator('label', { hasText: 'Question Text' }).locator('xpath=following::input[1]').fill(text);
          await dlg().getByRole('button', { name: 'Choose Answer Type' }).click();
          await page.getByRole('listbox').last().getByRole('option', { name: /^text$/i }).first().click();
          await dlg().getByRole('button', { name: 'Add', exact: true }).click(); await k.settle(2000);
          qs.added = true;
          const row = qTable().locator('tbody tr').filter({ hasText: text }).first();
          await expect(row, `"${text}" listed`).toBeVisible({ timeout: 15000 });
          await expect(row).toContainText('Enabled');
          s.observe((await row.innerText()).replace(/\s+/g, ' '));
        }
      };
      await findCandidate().catch(error => { qs.findError = String(error.message || error).split('\n')[0]; });
      const where = () => `${qs.material} · category ${qs.category} · set "${qs.set}" · submittal ${qs.submittal}`;
      // User 2 Dec 2026: 05e builds its own fresh inspection, the same way as 05m: a run submittal with a new material in a
      // category whose question set was created by automation → delivery → GRN → a new, never-opened inspection.
      const buildInspection = async (s, { number, description, material, category, skipSpec = false }) => {
        const day = d => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() + d); };
        await page.goto('/procurement-log', { waitUntil: 'domcontentloaded' }); await expect.poll(k.count, { timeout: 30000 }).toBeGreaterThan(0);
        await k.keepSite().catch(() => null);
        await main.getByRole('button', { name: 'Add Submittal', exact: true }).click();
        const m = page.getByRole('heading', { name: 'Add Submittal' }).locator('xpath=../..');
        const field = label => m.getByText(label, { exact: false }).first().locator('xpath=following::input[1]');
        if (skipSpec) await m.getByRole('button', { name: 'Skip for Now' }).first().click();
        else await field('Spec selection no.').fill(`${number}-SPEC`);
        await field('Spec description').fill(description); await field('Schedule Id').fill(RUN.replace(/\D/g, '').slice(0, 12)); await field('Submittal no.').fill(number);
        await k.pick('Choose Suppliers', SUPPLIER, m);
        await m.getByRole('button', { name: 'Choose Materials' }).click();
        await page.getByRole('listbox').last().getByRole('option', { name: MATERIAL, exact: true }).click();
        await page.getByRole('heading', { name: 'Add Submittal' }).click();
        await m.getByRole('button', { name: 'Add', exact: true }).click(); await k.settle(2500);
        await expect(page.getByRole('heading', { name: 'Add Submittal' }), 'Add Submittal closes').toBeHidden({ timeout: 20000 });
        await k.search(number); await expect(k.rows().filter({ hasText: number }).first()).toBeVisible({ timeout: 30000 });
        await k.openSubmittal(description);
        await page.getByRole('button', { name: 'New material' }).last().click();
        const nf = page.getByText('Lead Time (Weeks)').locator('xpath=ancestor::div[.//button[normalize-space()="Add"]][1]');
        await nf.getByRole('button', { name: 'Choose Category' }).click();
        const opts = page.getByRole('listbox').last();
        if (category) await opts.getByRole('option', { name: category, exact: true }).first().click(); else await opts.getByRole('option').first().click();
        await nf.locator('input[type=text]').first().fill(material);
        await nf.getByRole('button', { name: 'Choose Unit' }).click(); await page.getByRole('listbox').last().getByRole('option', { name: 'Pieces', exact: true }).click();
        await nf.locator('input[name="lead_time_in_weeks"]').fill('1');
        await nf.getByRole('button', { name: 'Add', exact: true }).click();
        await k.toast('Material added to submittal.');
        await k.addComponent({ material, rojDate: day(28), qty: 5, value: 500, po: `${number}-PO`, poDate: day(0) });
        await k.deliverToGrn({ material, qty: 5, tag: RUN });
        s.observe(`${number} · material ${material} · category ${category || '(first)'} · delivered to GRN`);
      };
      // Seen 2 Dec 2026: an inspection takes its questions when it is CREATED (at the GRN), not when its form is first
      // opened – so the questions are added to the set first, and only then is the fresh inspection built.
      await run.scenario(meta('PM-REG-FDI-05e', 'New question appears on the form'), async s => {
        await s.step(`A category with an automation-created question set › FDI Config › that set › "Add Question": "${Q}" (Text) → listed as Enabled`, async () => {
          const category = Object.keys(qs.sets || {}).find(c => /^(Material|FDI) Category \d+ \d{8}$/.test(c)) || Object.keys(qs.sets || {})[0];
          expect(category, 'a category with an automation-created question set').toBeTruthy();
          Object.assign(qs, { category, set: qs.sets[category] });
          s.observe(`category ${category} · set "${qs.set}"`);
          await addRunQuestion(s);
        }, { critical: true });
        await s.step('Build a fresh inspection: run submittal + new material in that category → delivery → GRN (the inspection is created now, with the new questions)', async () => {
          const fresh = { number: `${RUN}-QSET`, description: `${RUN} question set`, material: `Fdi Qset ${RUN.slice(3)}`, category: qs.category };
          await buildInspection(s, fresh);
          Object.assign(qs, { material: fresh.material, submittal: fresh.number, action: 'Self Assign', built: true });
        }, { critical: true, attempts: 1 }); // a retry would hit the duplicate submittal number
        await s.step('First Delivery Inspections → the new inspection › "Self Assign"', async () => {
          s.observe(where());
          await openList();
          const row = fdiRows().filter({ hasText: qs.material }).filter({ has: page.getByRole('button', { name: 'Self Assign' }) }).first();
          await expect(row, `unassigned inspection for ${qs.material}`).toBeVisible({ timeout: 60000 });
          await row.getByRole('button', { name: 'Self Assign' }).click();
          await k.toast('You have been assigned as the auditor for this inspection');
          state.used.push(qs.material);
        }, { critical: true });
        await s.step(`Open the inspection form → "${Q}" are shown with a text answer field`, async () => {
          await openForm(qs.material);
          for (const text of QS) await expect(page.locator('main').getByText(text, { exact: false }).first(), `"${text}" on the form`).toBeVisible({ timeout: 20000 });
          s.observe((await formText()).slice(0, 400));
        });
      });
      await run.scenario(meta('PM-REG-FDI-05f', 'Deleted / other-category question not shown'), async s => {
        if (!qs.added) await s.step(`FDI Config › question set of the inspection (${'from the FDI list'}) › "Add Question" "${Q}" (Text) → listed as Enabled`, async () => {
          expect(qs.set, 'a category with an automation-created question set').toBeTruthy();
          s.observe(where());
          await addRunQuestion(s);
        }, { critical: true });
        await s.step(`FDI Config › the same set › Delete "${Q}", confirm → removed from the Questions list`, async () => {
          expect(await deleteQuestion(), 'question row found and deleted').toBe(true);
        }, { critical: true });
        await s.step('Another automation set\'s question (a different category) is not on this inspection form', async () => {
          await openConfig();
          const other = main.getByRole('button', { name: AUTO_SET }).filter({ hasNotText: qs.set });
          await setTab(qs.set).click(); await k.settle(1500);
          const own = (await qTable().locator('tbody tr td:nth-child(2)').allInnerTexts().catch(() => [])).map(t => t.replace(/[▲▼]/g, '').trim());
          let foreign = null;
          for (let i = 0, n = Math.min(await other.count(), 8); i < n && !foreign; i++) {
            await other.nth(i).click(); await k.settle(1500);
            const texts = (await qTable().locator('tbody tr td:nth-child(2)').allInnerTexts().catch(() => [])).map(t => t.replace(/[▲▼]/g, '').trim());
            foreign = texts.find(t => t && !QS.includes(t) && !own.includes(t)) || null;
          }
          s.observe(`question of another set: ${foreign || '(none found)'}`);
          await openForm(qs.material);
          const text = await formText();
          if (foreign) expect(text, 'question of another category\'s set').not.toContain(foreign);
          s.observe(`form (reopened draft – questions are kept from when it was opened): ${QS.map(q => `${q}: ${text.includes(q) ? 'still listed' : 'not listed'}`).join(', ')}`);
        });
        await s.step(`A new inspection form of the same category (if another one is open) → no "${Q}"`, async () => {
          await openList();
          const next = fdiRows().filter({ hasText: qs.category })
            .filter({ has: page.getByRole('button', { name: 'Self Assign' }) }).first();
          if (!(await next.isVisible().catch(() => false))) { s.observe(`no other open inspection in "${qs.category}" – only the other-category check applies`); return; }
          const material = (await next.getByRole('cell').nth(1).innerText()).split('\n')[0].replace(/⚠/g, '').trim();
          await next.getByRole('button', { name: 'Self Assign' }).click(); await k.toast('You have been assigned as the auditor for this inspection');
          await openForm(material);
          const newText = await formText();
          for (const q of QS) expect(newText, `deleted question "${q}" not on a new form`).not.toContain(q);
        });
      });

      // ================= FDI-05d / 05k (automated 2 Dec 2026, user: yes) =================
      // Document Management › Spec Documents: upload a small PDF, link it to the Spec Section No of the 05e inspection's
      // submittal ("Add" in the Spec Section No column), then the inspection form shows it (05d) and opens it (05k).
      // The uploaded document is deleted at the end.
      const doc = { name: `${RUN}-spec.pdf` };
      const docRow = () => main.locator('tbody tr').filter({ hasText: doc.name }).first();
      const specOf = async number => {
        await page.goto('/procurement-log', { waitUntil: 'domcontentloaded' }); await expect.poll(k.count, { timeout: 30000 }).toBeGreaterThan(0);
        await k.search(number);
        const row = k.rows().filter({ hasText: number }).first(); await row.waitFor({ timeout: 30000 });
        const heads = (await main.getByRole('columnheader').allInnerTexts()).map(t => t.trim());
        return (await row.getByRole('cell').allInnerTexts())[heads.indexOf('Spec Section No')]?.trim();
      };
      const d05 = await run.scenario(meta('PM-REG-FDI-05d', 'Spec documents shown as thumbnails'), async s => {
        await s.step('Spec Section No of the 05e inspection\'s submittal (Procurement Log) is known', async () => {
          expect(qs.submittal, 'the 05e inspection').toBeTruthy();
          doc.spec = await specOf(qs.submittal);
          s.observe(`${qs.submittal}: Spec Section No "${doc.spec}" · inspection ${qs.material}`);
          expect(doc.spec || '', 'a Spec Section No').not.toMatch(/^(-|—|Pending)?$/i);
        }, { critical: true });
        await s.step(`Document Management › Spec Documents: upload "${doc.name}" → listed as uploaded`, async () => {
          await page.goto('/spec-documents', { waitUntil: 'domcontentloaded' }); await k.settle(3000);
          const pdf = file(doc.name, `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n`);
          await main.locator('input[type=file]').first().setInputFiles(pdf); await k.settle(4000);
          await expect(docRow(), `${doc.name} listed`).toBeVisible({ timeout: 60000 });
          doc.uploaded = true;
        }, { critical: true });
        await s.step('Its "Spec Section No" › "Add" → "Spec Section No" dialog: choose the Spec Section No (list pulled from the project\'s submittals), "Save" → the row shows it', async () => {
          await docRow().getByRole('button', { name: 'Add', exact: true }).click(); await k.settle(1000);
          const dialog = page.locator('div.fixed.inset-0, [role=dialog]').filter({ visible: true }).filter({ hasText: 'Spec Section No' }).last();
          await expect(dialog, '"Spec Section No" dialog').toBeVisible({ timeout: 10000 });
          await dialog.getByRole('button', { name: /None|Choose|Select/ }).first().click(); await k.settle(800);
          const list = page.getByRole('listbox').last();
          const search = list.locator('input').first();
          if (await search.isVisible().catch(() => false)) { await search.fill(doc.spec); await k.settle(800); }
          await list.getByRole('option', { name: doc.spec, exact: true }).first().click();
          await dialog.getByRole('button', { name: 'Save', exact: true }).click(); await k.settle(2000);
          await page.reload({ waitUntil: 'domcontentloaded' }); await k.settle(3000);
          await expect(docRow()).toContainText(doc.spec, { timeout: 20000 });
        }, { critical: true });
        await s.step(`FDI Settings "${SPEC}" Yes → inspection form of ${'the 05e material'} › "Submittal Spec Documents" shows "${doc.name}" (thumbnail) – no "No documents linked"`, async () => {
          await applySettings({ [SPEC]: true });
          await openForm(qs.material);
          const text = await formText(); s.observe(text.slice(text.indexOf('Submittal Spec Documents'), text.indexOf('Submittal Spec Documents') + 250));
          expect(text).toContain('Submittal Spec Documents');
          expect(text, 'linked document listed').not.toContain('No documents linked for this Spec Section No.');
          await expect(page.locator('main').getByText(doc.name.replace(/\.pdf$/, ''), { exact: false }).first().or(page.locator('main img[alt*="spec" i], main [title*="spec" i]').first())).toBeVisible({ timeout: 20000 });
        });
      });
      if (d05.status !== 'Passed') run.skip(meta('PM-REG-FDI-05k', 'Spec document opens in a viewer'), 'PM-REG-FDI-05d did not pass');
      else await run.scenario(meta('PM-REG-FDI-05k', 'Spec document opens in a viewer'), async s => {
        await s.step(`Inspection form › click "${doc.name}" → it opens in a viewer (popup layer or new tab)`, async () => {
          const thumb = page.locator('main').getByText(doc.name.replace(/\.pdf$/, ''), { exact: false }).first();
          const tab = page.context().waitForEvent('page', { timeout: 8000 }).catch(() => null);
          await thumb.click();
          const opened = await tab;
          const layer = page.locator('div.fixed.inset-0, [role=dialog]').filter({ visible: true }).last();
          const inLayer = await layer.isVisible({ timeout: 5000 }).catch(() => false);
          s.observe(opened ? `new tab: ${new URL(opened.url()).pathname}` : inLayer ? `viewer layer: ${(await layer.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)}` : 'nothing opened');
          expect(Boolean(opened) || inLayer, 'document viewer opened').toBe(true);
          if (opened) await opened.close().catch(() => null); else await page.keyboard.press('Escape').catch(() => null);
        });
      });
      // Clean-up: delete the uploaded spec document (Spec Documents › row "Delete", confirm).
      // Every spec PDF uploaded by this suite ("FDS<stamp>-spec.pdf", also ones left by an earlier run) is removed.
      {
        await page.goto('/spec-documents', { waitUntil: 'domcontentloaded' }).catch(() => null); await k.settle(3000);
        const runDocs = () => main.locator('tbody tr').filter({ hasText: /FDS\d{10}-spec\.pdf/ });
        const accept = d => d.accept().catch(() => null); page.on('dialog', accept);
        try {
          for (let i = 0; i < 10 && await runDocs().count().catch(() => 0); i++) {
            await runDocs().first().getByRole('button', { name: 'Delete', exact: true }).click({ timeout: 15000 }).catch(() => null); await k.settle(1000);
            const yes = page.locator('div.fixed.inset-0, [role=dialog]').filter({ visible: true }).last().getByRole('button', { name: /^(Delete|Yes|Confirm|OK)$/i }).first();
            if (await yes.isVisible().catch(() => false)) await yes.click();
            await k.settle(2000);
          }
        } finally { page.off('dialog', accept); }
      }

      // ================= FDI-05m (automated 2 Dec 2026) =================
      // User 2 Dec 2026: the app allows a submittal without a Spec Section No unless the field is mandatory. Add Submittal
      // offers "Skip for Now" beside "Spec selection no.*" (Edit Submittal does not). One run submittal, one new material
      // (a first delivery of a new material creates the inspection), delivery to GRN, then the inspection form.
      const ns = { description: `${RUN} no spec`, number: `${RUN}-NOSPEC`, material: `Fdi Nospec ${RUN.slice(3)}` };
      await run.scenario(meta('PM-REG-FDI-05m', 'Empty Spec Section No → exact message'), async s => {
        const day = d => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate() + d); };
        await s.step(`Procurement Log › "Add Submittal": "Skip for Now" on "Spec selection no.", description "${ns.description}", schedule id, submittal no. ${ns.number}, supplier ${SUPPLIER}, material ${MATERIAL}, "Add" → listed with no Spec Section No`, async () => {
          await page.goto('/procurement-log', { waitUntil: 'domcontentloaded' }); await expect.poll(k.count, { timeout: 30000 }).toBeGreaterThan(0);
          await k.keepSite().catch(() => null);
          await main.getByRole('button', { name: 'Add Submittal', exact: true }).click();
          const m = page.getByRole('heading', { name: 'Add Submittal' }).locator('xpath=../..');
          const spec = m.getByText('Spec selection no.', { exact: false }).first().locator('xpath=ancestor::div[.//button[normalize-space()="Skip for Now"]][1]');
          await spec.getByRole('button', { name: 'Skip for Now' }).first().click().catch(() => null);
          const tb = m.getByRole('textbox');
          const field = label => m.getByText(label, { exact: false }).first().locator('xpath=following::input[1]');
          await field('Spec description').fill(ns.description); await field('Schedule Id').fill(RUN.replace(/\D/g, '').slice(0, 12)); await field('Submittal no.').fill(ns.number);
          s.observe(`Spec selection no. value: "${await tb.nth(0).inputValue().catch(() => '?')}"`);
          await k.pick('Choose Suppliers', SUPPLIER, m);
          await m.getByRole('button', { name: 'Choose Materials' }).click();
          await page.getByRole('listbox').last().getByRole('option', { name: MATERIAL, exact: true }).click();
          await page.getByRole('heading', { name: 'Add Submittal' }).click();
          await m.getByRole('button', { name: 'Add', exact: true }).click(); await k.settle(2500);
          await expect(page.getByRole('heading', { name: 'Add Submittal' }), 'Add Submittal closes (saved without a Spec Section No)').toBeHidden({ timeout: 20000 });
          await k.search(ns.number);
          const row = k.rows().filter({ has: page.getByRole('cell', { name: ns.number, exact: true }) }).first();
          await expect(row, `${ns.number} listed`).toBeVisible({ timeout: 30000 });
          const heads = (await main.getByRole('columnheader').allInnerTexts()).map(t => t.trim());
          const cells = (await row.getByRole('cell').allInnerTexts()).map(t => t.trim());
          const specs = heads.map((h, i) => h === 'Spec Section No' ? cells[i] : null).filter(v => v !== null);
          s.observe(`${ns.number}: Spec Section No ${JSON.stringify(specs)}`);
          // Seen 2 Dec 2026: "Skip for Now" saves the placeholder "Pending" (the app never stores an empty Spec Section No).
          for (const v of specs) expect(v, 'Spec Section No empty or the Skip-for-Now placeholder').toMatch(/^(-|—|Pending)?$/i);
          ns.spec = specs[0] || '';
          ns.created = true;
        }, { critical: true, attempts: 1 }); // a retry would hit the duplicate submittal number
        await s.step(`Open the submittal › "New material" "${ns.material}" (first category, Pieces, 1 week) › "Add component" for it (ROJ +28 days, QTY 5, value 500, PO) → component listed`, async () => {
          await k.openSubmittal(ns.description);
          await page.getByRole('button', { name: 'New material' }).last().click();
          const f = page.getByText('Lead Time (Weeks)').locator('xpath=ancestor::div[.//button[normalize-space()="Add"]][1]');
          await f.getByRole('button', { name: 'Choose Category' }).click(); await page.getByRole('listbox').last().getByRole('option').first().click();
          await f.locator('input[type=text]').first().fill(ns.material);
          await f.getByRole('button', { name: 'Choose Unit' }).click(); await page.getByRole('listbox').last().getByRole('option', { name: 'Pieces', exact: true }).click();
          await f.locator('input[name="lead_time_in_weeks"]').fill('1');
          await f.getByRole('button', { name: 'Add', exact: true }).click();
          await k.toast('Material added to submittal.');
          await k.addComponent({ material: ns.material, rojDate: day(28), qty: 5, value: 500, po: `${RUN}-PO`, poDate: day(0) });
          await expect(k.componentRow(ns.material)).toBeVisible({ timeout: 30000 });
        }, { critical: true });
        await s.step(`Component ${ns.material}: log a delivery of 5, pre-shipping checklist, approve, receive, shipping info, conditions, Generate GRN`, async () => {
          await k.deliverToGrn({ material: ns.material, qty: 5, tag: RUN });
        }, { critical: true });
        await s.step(`FDI Settings: "${SPEC}" Yes, Save → First Delivery Inspections › ${ns.material} › "Self Assign" › "Fill Inspection Report" → exactly "No Spec Section No provided in submittal." and no error`, async () => {
          await applySettings({ [SPEC]: true });
          await openList();
          const row = fdiRows().filter({ hasText: ns.material }).first();
          await expect(row, `inspection for ${ns.material}`).toBeVisible({ timeout: 60000 });
          if (await row.getByRole('button', { name: 'Self Assign' }).isVisible().catch(() => false)) {
            await row.getByRole('button', { name: 'Self Assign' }).click(); await k.toast('You have been assigned as the auditor for this inspection');
          }
          state.used.push(ns.material);
          await openForm(ns.material);
          const text = await formText(); s.observe(text.slice(-400));
          // 2 Dec 2026: with "Pending" (the Skip-for-Now placeholder) the form shows "No documents linked for this Spec Section
          // No." – the app treats "Pending" as a real Spec Section No, so an empty one cannot be produced through the app.
          if (!text.includes('No Spec Section No provided in submittal.') && /No documents linked for this Spec Section No/.test(text) && /^pending$/i.test(ns.spec)) {
            // User 2 Dec 2026: a submittal created with "Skip For Now" has no Spec Section No – so this is an app defect.
            throw new Error('Submittal created with "Skip For Now" (no Spec Section No) is treated as having one: the inspection form shows "No documents linked for this Spec Section No." instead of "No Spec Section No provided in submittal." (the field is saved as "Pending")');
          }
          expect(text).toContain('No Spec Section No provided in submittal.');
          expect(text).not.toMatch(/something went wrong|error occurred/i);
        });
      });
    } finally {
      if (qs && qs.added && !qs.deleted) await deleteQuestion().catch(() => null);
      await run.scenario({ ...meta('FDS-RESTORE', 'Restore the four FDI Settings', 'Setup'), always: true }, async s => {
        await s.step('FDI Settings back to the values recorded at the start, Save, reload → equal', async () => {
          if (!state.initial) return;
          const now = await applySettings(state.initial);
          s.observe(`${describe(now)} · run inspections self-assigned: ${state.used.join(', ')}`);
        });
      });
    }
  } });
});
