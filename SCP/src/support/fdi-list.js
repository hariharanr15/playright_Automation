// First Delivery Inspections list on the staging release of 2 Dec 2026: the app loads every inspection with all of its
// answers in one request (list_inspections, ~1.3 MB on NRVC_Hall) and gives up after its own 10 s timeout
// ("AxiosError: timeout of 10000ms exceeded"); the table then shows "No inspections found." although the KPI card
// counts the inspections. Reported as an app issue; until it is fixed the list is reopened until the rows arrive.
const INSPECTIONS_KPI = /INSPECTIONS\s*(\d+)/i;

/**
 * Waits for the inspection rows; reopens the list (reopen()) while it shows "No inspections found." and the KPI card
 * says there are inspections. Returns { attempts, empty } – empty stays true only when the list never loaded.
 */
async function waitForFdiRows(page, reopen, { attempts = 4 } = {}) {
  const main = page.locator('main');
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const rows = main.locator('table').filter({ has: page.getByRole('columnheader', { name: 'Outcome' }) }).first()
      .locator('tbody tr').filter({ has: page.locator('td') }).filter({ hasNotText: /No inspections found/i });
    const loaded = await rows.first().waitFor({ timeout: 20000 }).then(() => true, () => false);
    if (loaded) return { attempts: attempt, empty: false };
    const kpi = Number(((await main.innerText().catch(() => '')).match(INSPECTIONS_KPI) || [])[1] || 0);
    if (!kpi) return { attempts: attempt, empty: true, kpi };
    if (attempt < attempts) await reopen();
  }
  return { attempts, empty: true };
}

module.exports = { waitForFdiRows };
