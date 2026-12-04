// Test suites: key → spec file. The key is what scripts/run-suite.js and scripts/run-full-regression.js take.
// env: settings the suite needs (for example the project it runs on). optional: not part of the full regression;
// these suites change project set-up permanently and are run on their own when needed.
const DEMO = { SCP_PROJECT_NAME: 'NeuralRays_Demo', SCP_PL_SITE: 'Location 1' };

const SUITES = {
  // E2E business flow (smoke)
  'e2e-smoke': { spec: 'tests/e2e/business-flow-e2e.spec.js', title: 'E2E business flow (smoke)' },
  // Smoke
  'pl-smoke': { spec: 'tests/smoke/procurement-log.smoke.spec.js', title: 'Procurement Log smoke' },
  smoke: { spec: 'tests/smoke/project-management.smoke.spec.js', title: 'Project Management smoke' },
  'app-smoke': { spec: 'tests/smoke/application-modules.smoke.spec.js', title: 'Application modules smoke' },
  'new-pages': { spec: 'tests/smoke/new-pages.smoke.spec.js', title: 'New pages smoke (My Work, Loads, Messages, NCRs, EPD Tracker, TOV, Imports)' },
  // Regression – Project Management
  regression: { spec: 'tests/regression/project-management/pm-regression-part1.spec.js', title: 'Project Management regression part 1' },
  regression2: { spec: 'tests/regression/project-management/pm-regression-part2.spec.js', title: 'Project Management regression part 2' },
  'cfg-live': { spec: 'tests/regression/project-management/configuration-live-effects.spec.js', title: 'Configuration Options – live effects' },
  'pm-decisions': { spec: 'tests/regression/project-management/column-order-and-material-delete.spec.js', title: 'Column order and in-use material delete' },
  'setup-wizard': { spec: 'tests/regression/project-management/setup-wizard.spec.js', title: 'Setup Wizard', optional: true },
  'fresh-project': { spec: 'tests/regression/project-management/fresh-project.spec.js', title: 'Fresh project checks', optional: true },
  // Regression – Procurement Log
  'pl-regression': { spec: 'tests/regression/procurement-log/pl-regression-part1.spec.js', title: 'Procurement Log regression part 1' },
  'pl-regression2': { spec: 'tests/regression/procurement-log/pl-regression-part2.spec.js', title: 'Procurement Log regression part 2' },
  'pl-regression3': { spec: 'tests/regression/procurement-log/pl-regression-part3.spec.js', title: 'Procurement Log regression part 3' },
  'inv-tab': { spec: 'tests/regression/procurement-log/inventory-tab.spec.js', title: 'Inventory tab', env: DEMO },
  'import-rebuild': { spec: 'tests/regression/procurement-log/excel-import-and-rebuild.spec.js', title: 'Excel Import, Inventory Rebuild and Messages', env: DEMO },
  'demo-gaps': { spec: 'tests/regression/procurement-log/review-gaps.spec.js', title: 'Review gaps (NeuralRays_Demo)', env: DEMO, optional: true },
  // Regression – application modules
  'app-regression': { spec: 'tests/regression/application-modules/all-modules-regression.spec.js', title: 'Application modules regression' },
  p1: { spec: 'tests/regression/application-modules/priority1-modules.spec.js', title: 'Priority 1 modules regression' },
  p2: { spec: 'tests/regression/application-modules/priority2-modules.spec.js', title: 'Priority 2 modules regression' },
  'fdi-settings': { spec: 'tests/regression/first-delivery-inspections/fdi-settings.spec.js', title: 'FDI settings → inspection form' },
  roles: { spec: 'tests/regression/user-roles/role-access-readonly.spec.js', title: 'Role-based access (read-only)' },
  'roles-write': { spec: 'tests/regression/user-roles/role-access-admin-changes.spec.js', title: 'Role-based access (admin changes)' },
  'ana-ent': { spec: 'tests/regression/analytics-enterprise/analytics-enterprise-validation.spec.js', title: 'Analytics and Enterprise validation' },
  'tov-epd': { spec: 'tests/regression/analytics-enterprise/tov-analytics-epd-tracker.spec.js', title: 'TOV Analytics and EPD Tracker' },
  loads: { spec: 'tests/regression/loads/loads-regression.spec.js', title: 'Loads regression' },
  'np-e2e': { spec: 'tests/regression/loads/loads-receipt-ncr-e2e.spec.js', title: 'Loads → receipt → discrepancies → NCR' },
  'my-work': { spec: 'tests/regression/my-work/my-work-regression.spec.js', title: 'My Work regression' },
  tickets: { spec: 'tests/regression/tickets/ticket-regression.spec.js', title: 'Ticket regression' }
};

module.exports = { SUITES };
