# SCP – End-to-End Test Automation

Automated tests for **Supply Chain Planner (SCP)**, built with [Playwright](https://playwright.dev) and the Page Object
Model. The tests run in Google Chrome against the staging environment and produce module-wise A4 reports.

## Folder structure

```text
SCP/
  playwright.config.js        Playwright settings (Chrome, one worker, video, timeouts)
  .env.example                Settings and accounts to copy into .env
  config/
    scp.config.js             Reads the settings from .env
    suites.js                 Test suites: name → spec file
    report-modules.js         Application modules used to group the reports
    scp-known-defects.js      Registered application defects (a failure that matches one is reported as Known Defect)
    scp-covered-by.js         Cases whose check is carried out inside another case
    scp-plain-language.json   Plain-language description, steps and expected results per test case
  src/
    pages/                    Page objects (login, project and site selectors, module pages)
    support/                  Test framework: suite runner, step recorder, navigation, shared flows, report writer
    utils/                    Helpers (environment, workbook files, mailbox, evidence)
  tests/
    e2e/                      E2E business flow (smoke): the end-to-end procurement chain across modules
    smoke/                    Smoke suites: every page opens and its main controls work
    regression/
      project-management/     Project Management (reference data, configuration, integrations, uploads, roles in projects)
      procurement-log/        Procurement Log, Inventory tab, Excel Import / Inventory Rebuild
      application-modules/    Dashboard, User Management, Supplier List, FDI, Documents, Shipments, Analytics, Enterprise
      first-delivery-inspections/  FDI settings and inspection form
      user-roles/             Role-based access
      analytics-enterprise/   Analytics, Enterprise, TOV Analytics, EPD Tracker
      loads/                  Loads, receipts, discrepancies, NCRs
      my-work/                My Work
      tickets/                Ticket-based regression (fixes verified per ticket)
  test-data/                  Upload templates and sample data
  scripts/
    run-suite.js              Runs one suite
    run-full-regression.js    Runs all suites in order and builds the reports
    reports/build-reports.js  Builds the A4 PDF reports and the Excel test case list
  reports/                    Run output (not in source control)
```

## Setup

Requirements: Node.js 18 or later, Google Chrome, Python 3 with `openpyxl` (for workbook files and the Excel report).

```bash
cd SCP
npm run setup
cp .env.example .env      # then fill in the URLs and accounts
```

## Running the tests

| What | Command |
| --- | --- |
| E2E smoke – business flow | `npm run test:e2e-smoke` |
| E2E full regression (all suites, then the E2E flow) | `npm run test:full-regression` |
| The same, headless (1920 × 1080) | `npm run test:full-regression:headless` / `npm run test:e2e-smoke:headless` |
| List the suites | `npm run suites` |
| One suite | `npm run suite -- <suite> [--headless]` |
| Selected test cases of a suite | `npm run suite -- <suite> --only=ID1,ID2` |

Suites run one at a time in one Chrome window. Each run is recorded on video (MP4) with a screenshot after every
step. Some suites run in a fixed order because they reuse the records an earlier suite creates (one submittal and
delivery chain per run); `npm run test:full-regression` follows that order.

## Reports

Every run writes to `reports/`:

- `reports/suites/<suite>-<time>/`: `results.json`, `report.html`, step screenshots and `run.mp4` for each suite.
- `reports/full-regression-<time>/`: the reports for the whole run:
  - `SCP_<run>_Results.pdf` (A4): overall result, results by module, every test case by module, known defects.
  - `SCP_<run>_Test_Cases.pdf` (A4 landscape): every test case with No., Module, Sub-module, Description,
    Steps (execution), Expected result, Actual result and Status.
  - `SCP_<run>_Test_Cases.xlsx`: the same test case list as a spreadsheet.

To rebuild the reports of a run: `npm run report -- reports/full-regression-<time> --label="E2E Full Regression"`.

### Test case status

| Status | Meaning |
| --- | --- |
| Passed | The application worked as expected. |
| Known Defect | The application failed in the way a registered defect (`config/scp-known-defects.js`) describes. |
| Failed | The application did not behave as expected and no registered defect explains it. |
| Blocked | The test could not run because something it depends on was not available or an earlier step failed. |
| Skipped | Not run in this execution (for example it needs an outside system or data that is not available); the reason is reported. |

## Writing a test case

Each suite calls `runPmSuite()` (`src/support/pm-flow.js`) and adds test cases with `run.scenario(meta, body)`:

```js
test('Procurement Log – smoke', async ({ page, browserName }) => {
  await runPmSuite({ page, browserName, suite: 'Procurement Log Smoke', scenarios: async ({ run, config }) => {
    await run.scenario({ id: 'PL-SMK-007', module: 'Procurement Log', submodule: 'Smoke',
      title: 'Add Submittal form and validation', navPath: ['Procurement Log'] }, async s => {
      await s.step('Click "Add Submittal", then "Add" with all fields empty → the required-field messages are shown', async () => {
        /* Playwright actions and expect() checks */
      });
    });
  } });
});
```

Step names use the form `action → expected result`; the reports split them into the Steps and Expected result
columns. A plain-language description and steps can be added to `config/scp-plain-language.json` under the case id.
