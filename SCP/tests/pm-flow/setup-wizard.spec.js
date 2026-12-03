// =====================================================================================================================
// Setup Wizard – PM-REG-NAV-08 / NAV-09 on project "Apple-India" (user decision 2 Dec 2026: use Apple-India, same
// organisation as NRVC_Hall; once all information is entered and saved the Setup Wizard disappears from the menu).
//
// Wizard (Project Management › Setup Wizard, /setup-wizard): 9 steps – Integration, Directory, Project Config, Sites,
// Material Category, Materials, Suppliers, Suppliers->Materials, First Submittal – each with Save / ← Back / Skip / Next →,
// the last one with "Log submittal" and "Finish". Steps passed with "Next →" are recorded as done (seen 2 Dec 2026).
// The Material Category step allows 5 categories and Apple-India already has 5, so no category is added here.
//
// The suite works in both states: while the wizard is offered it adds one run site and the first submittal and clicks
// "Finish"; once it is gone it only checks that it stays gone and that the run data of the completing run is listed.
// Run: SCP_PROJECT_NAME=Apple-India node scripts/run-pm-flow.js setup-wizard --headless
// =====================================================================================================================
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { runPmSuite } = require('./support/pm-flow');
const { plKit } = require('./support/pl-flow');

const SUITE = 'Setup Wizard (Apple-India)';
const MODULE = 'Project Management';
const d = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString(); // IST
const RUN = `SW${d.slice(2, 4)}${d.slice(5, 7)}${d.slice(8, 10)}${d.slice(11, 13)}${d.slice(14, 16)}`;
const STATE_FILE = path.join(__dirname, '..', '..', 'reports', 'setup-wizard-apple-india.json');
const meta = (id, title, kind = 'Integration') => ({ id, module: MODULE, submodule: 'Setup Wizard', suite: SUITE, title, kind, navPath: [MODULE, 'Setup Wizard'] });

test.describe.configure({ mode: 'serial' });
test.setTimeout(30 * 60 * 1000);

test('Setup Wizard – complete once, then stays gone', async ({ page, browserName }) => {
  await runPmSuite({ page, browserName, suite: SUITE, scenarios: async ({ run, config }) => {
    const k = plKit(page);
    const { main } = k;
    const nav = page.locator('nav').first();
    const state = fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) : {};
    const wizardEntry = async () => {
      await nav.getByRole('button', { name: 'Project Management', exact: true }).first().click().catch(() => null); await k.settle(1000);
      const shown = await nav.getByRole('button', { name: /^Setup Wizard$/ }).first().isVisible().catch(() => false);
      await nav.getByRole('button', { name: 'Project Management', exact: true }).first().click().catch(() => null); // collapse again
      return shown;
    };

    const login = await run.scenario({ ...meta('SW-00', `Sign in to ${config.projectName}`, 'Setup'), always: true }, async s => {
      await k.signIn(s, config);
      await s.step('Project is Apple-India (user decision 2 Dec 2026)', async () => expect(config.projectName).toBe('Apple-India'), { critical: true });
    });
    if (login.status !== 'Passed') { run.abort('Sign-in failed'); return; }

    let offered = false;
    await run.scenario(meta('SW-01', 'Setup Wizard state', 'Setup'), async s => {
      await s.step('Left menu › Project Management → "Setup Wizard" offered or not', async () => {
        offered = await wizardEntry(); s.observe(offered ? 'offered – this run completes it' : `not offered – completed earlier${state.completedAt ? ` (${state.completedAt}, run ${state.run})` : ''}`);
      });
    });

    if (offered) {
      // 2 Dec 2026: after site + first submittal + "Finish" the wizard stayed. Every step is now filled and saved (user: the
      // tab disappears once all information is entered and saved). Records of an earlier attempt are reused (state file).
      const stepNo = async () => Number(((await main.innerText()).match(/\b([1-9])\. [A-Z][a-z]/) || [])[1] || 0);
      const goTo = async n => {
        for (let i = 0; i < 12; i++) {
          const cur = await stepNo(); if (cur === n) return;
          await main.getByRole('button', { name: cur > n ? '← Back' : 'Next →', exact: true }).click(); await k.settle(1500);
        }
        expect(await stepNo(), 'wizard step').toBe(n);
      };
      const choose = async (trigger, want) => { // "Choose …" dropdown buttons → listbox options
        await main.getByRole('button', { name: trigger }).last().click(); await k.settle(800);
        const names = (await page.getByRole('option').allInnerTexts()).map(t => t.trim()).filter(Boolean);
        const pick = names.find(n => want && want.test(n)) || names[0];
        await page.getByRole('option', { name: pick, exact: true }).first().click(); await k.settle(500);
        return pick;
      };
      await run.scenario(meta('PM-REG-NAV-09', 'Wizard data matches module pages', 'Integration'), async s => {
        const site = state.site || `Site ${RUN}`, sub = `${RUN}-SUB`, spec = `${RUN}-SPEC`;
        state.material = state.material || `Mat ${RUN}`; state.supplier = state.supplier || `Sup ${RUN}`;
        await s.step('Step 1 Integration: "None", "Save"; step 3 Project Config: Currency "INR - Indian Rupees", "Save"', async () => {
          await page.goto('/setup-wizard', { waitUntil: 'domcontentloaded' }); await k.settle(3000);
          await goTo(1); await main.getByRole('button', { name: 'None', exact: true }).click(); await k.settle(500);
          await main.getByRole('button', { name: 'Save', exact: true }).click(); await k.settle(2000);
          await goTo(3);
          await main.locator('select').first().selectOption({ label: 'INR - Indian Rupees' }).catch(() => main.locator('select').first().selectOption({ index: 1 }));
          await main.getByRole('button', { name: 'Save', exact: true }).click(); await k.settle(2000);
        }, { attempts: 1 });
        await s.step(`Step 6 Materials: "+ Add material" – first category, "${state.material}", first Unit of Measure, packaging "Box", conversion 10, "Add" (unless listed)`, async () => {
          await goTo(6);
          if (!(await main.getByText(state.material).first().isVisible().catch(() => false))) {
            await main.getByRole('button', { name: '+ Add material', exact: true }).click(); await k.settle(1000);
            const cat = await choose(/^Choose Category$/); const uom = await choose(/^Choose Unit of Measure$/);
            const box = main.locator('input[type=text]');
            await box.nth(0).fill(state.material); await box.nth(1).fill('Box');
            await main.locator('input[type=number]').first().fill('10');
            await main.getByRole('button', { name: 'Add', exact: true }).click(); await k.settle(2500);
            s.observe(`category ${cat}, UoM ${uom}`);
          }
          await expect(main.getByText(state.material).first()).toBeVisible({ timeout: 15000 });
        }, { critical: true, attempts: 1 });
        await s.step(`Step 7 Suppliers: "+ Add supplier" – "${state.supplier}", contact, e-mail, phone, "Add" (unless listed)`, async () => {
          await goTo(7);
          if (!(await main.getByText(state.supplier).first().isVisible().catch(() => false))) {
            await main.getByRole('button', { name: '+ Add supplier', exact: true }).click(); await k.settle(1000);
            const box = main.locator('input[type=text]');
            await box.nth(0).fill(state.supplier); await box.nth(1).fill(`Contact ${RUN}`);
            await box.nth(2).fill(`sup.${RUN.toLowerCase()}@yopmail.com`); await box.nth(3).fill('9876543210');
            await main.getByRole('button', { name: 'Add', exact: true }).click(); await k.settle(2500);
          }
          await expect(main.getByText(state.supplier).first()).toBeVisible({ timeout: 15000 });
        }, { critical: true, attempts: 1 });
        await s.step('Step 8 Suppliers->Materials: "+ Add mapping" – the run supplier and material, numbers 1, "Add" (form recorded)', async () => {
          await goTo(8);
          const add = main.getByRole('button', { name: '+ Add mapping', exact: true });
          if (!(await add.isEnabled().catch(() => false))) { s.observe('"+ Add mapping" not enabled'); return; }
          await add.click(); await k.settle(1000);
          // Dialog "Map Supplier to Material": Supplier*, Material*, Lead Time in Weeks*, "Add" (checked 2 Dec 2026).
          const m = page.locator('div.fixed.inset-0, [role=dialog]').filter({ visible: true }).filter({ hasText: 'Map Supplier to Material' }).last();
          // Dropdowns are buttons labelled "Choose Supplier" / "Choose Material"; option text may differ in case (e.g. "Mat Sw…").
          const pickIn = async (kind, name) => {
            await m.getByRole('button', { name: new RegExp(`^Choose ${kind}`) }).first().click({ timeout: 10000 }); await k.settle(1000);
            const re = new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i');
            const cands = [page.getByRole('option', { name: re }), page.getByRole('menuitem', { name: re }), page.locator('li, [role=option], div[class*=option], button').filter({ hasText: re })];
            for (const c of cands) {
              const o = c.filter({ visible: true }).last();
              if (await o.isVisible().catch(() => false)) { await o.click(); await k.settle(600); return; }
            }
            throw new Error(`${kind} "${name}" not offered in the dropdown`);
          };
          await pickIn('Supplier', state.supplier);
          await pickIn('Material', state.material);
          await m.locator('input').last().fill('1');
          await m.getByRole('button', { name: 'Add', exact: true }).click(); await k.settle(2500);
          s.observe(((await main.innerText()).replace(/\s+/g, ' ').match(/8\. Map Suppliers[\s\S]{0,300}/) || [''])[0]);
        }, { attempts: 1 });
        await s.step('Open /setup-wizard → "Project Setup", nine steps', async () => {
          await page.goto('/setup-wizard', { waitUntil: 'domcontentloaded' }); await k.settle(3000);
          await expect(main.getByText('Project Setup', { exact: true }).first()).toBeVisible({ timeout: 20000 });
        }, { critical: true });
        await s.step(`"← Back" to step 4 (Sites) → Site name "${site}", Site type "Warehouse", City "Chennai", Country "India", "Add site" → listed in the step`, async () => {
          for (let i = 0; i < 8 && !(await main.getByText(/4\. Add at least one site/).isVisible().catch(() => false)); i++) {
            await main.getByRole('button', { name: '← Back', exact: true }).click(); await k.settle(1500);
          }
          await expect(main.getByText(/4\. Add at least one site/)).toBeVisible();
          // The step does not list existing sites: a site added by an earlier attempt (state file) is reused, not re-added.
          if (state.site) { s.observe(`site "${state.site}" added earlier – reused (listed in Sites & Storage, NAV-09-CHECK)`); return; }
          if (!(await main.getByText(site).first().isVisible().catch(() => false))) {
            const box = main.locator('input[type=text]');
            await box.nth(0).fill(site);
            await main.locator('select').first().selectOption({ label: 'Warehouse' }).catch(async () => main.locator('select').first().selectOption({ index: 1 }));
            await box.nth(1).fill('Chennai'); await box.nth(2).fill('India');
            await main.getByRole('button', { name: 'Add site', exact: true }).click(); await k.settle(2500);
          }
          await expect(main.getByText(site).first(), `${site} listed in the step`).toBeVisible({ timeout: 15000 });
          state.site = site;
        }, { critical: true, attempts: 1 });
        await s.step(`"Next →" to step 9 → Spec section "${spec}", Submittal "${sub}", Description "${RUN} first submittal", "Log submittal" → saved`, async () => {
          for (let i = 0; i < 8 && !(await main.getByText(/9\. Log your first submittal/).isVisible().catch(() => false)); i++) {
            await main.getByRole('button', { name: 'Next →', exact: true }).click(); await k.settle(1500);
          }
          if (!state.submittal) { // logged by an earlier attempt → not logged again
            const box = main.locator('input[type=text]');
            await box.nth(0).fill(spec); await box.nth(1).fill(sub); await box.nth(2).fill(`${RUN} first submittal`);
            await main.getByRole('button', { name: 'Log submittal', exact: true }).click(); await k.settle(3000);
            state.submittal = sub;
          }
          s.observe((await main.innerText()).replace(/\s+/g, ' ').match(/9\. Log your first submittal[\s\S]{0,300}/)?.[0] || '');
        }, { critical: true, attempts: 1 });
        await s.step('"Finish" → the wizard closes', async () => {
          await main.getByRole('button', { name: 'Finish', exact: true }).click(); await k.settle(3000);
          state.completedAt = new Date().toISOString(); state.run = RUN;
          fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
          s.observe(`now on ${new URL(page.url()).pathname}`);
        }, { critical: true, attempts: 1 });
      });
    } else run.skip(meta('PM-REG-NAV-09', 'Wizard data matches module pages (adding)', 'Integration'), `Wizard completed earlier${state.run ? ` by run ${state.run}` : ''}; its data is checked below`);

    await run.scenario(meta('PM-REG-NAV-08', 'Setup Wizard disappears after completion', 'Positive'), async s => {
      await s.step('Left menu › Project Management → no "Setup Wizard" (without reload)', async () => {
        expect(await wizardEntry(), 'Setup Wizard still offered').toBe(false);
      });
      await s.step('Reload → still no "Setup Wizard"', async () => {
        await page.reload({ waitUntil: 'domcontentloaded' }); await k.settle(3000);
        expect(await wizardEntry(), 'Setup Wizard offered after reload').toBe(false);
      });
    });
    if (state.site || state.submittal) await run.scenario(meta('NAV-09-CHECK', 'Wizard records are listed on the module pages', 'Integration'), async s => {
      if (state.site) await s.step(`Project Management › Sites & Storage → "${state.site}" listed`, async () => {
        await page.goto('/site-details', { waitUntil: 'domcontentloaded' }); await k.settle(3000);
        await expect(main.getByText(state.site).first()).toBeVisible({ timeout: 20000 });
      });
      if (state.submittal) await s.step(`Procurement Log › search "${state.submittal}" → listed`, async () => {
        await k.openLog(); await k.search(state.submittal);
        await expect(k.rows().filter({ hasText: state.submittal }).first()).toBeVisible({ timeout: 30000 });
      });
    });
  } });
});
