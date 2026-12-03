// Skipped cases whose check is executed by another case of the same full regression (22 Nov 2026).
// scripts/non-pass-report.js counts such a case as Passed ("covered") only when every covering case, or the named step of
// it, passed in the consolidated results; otherwise the case stays Skipped and the report says which covering result
// prevented it. Keys are the runner's suite keys (app-regression, regression, regression2, pl-regression, pl-regression3, …).
// Only cases whose covering check was verified step by step on the 21/22 Nov runs are listed.
const COVERED_BY = [
  { suite: 'app-regression', id: 'UM-REG-04', by: [{ suite: 'app-regression', id: 'UM-REG-01', step: /leave organization empty/ }] },
  { suite: 'app-regression', id: 'UM-REG-05', by: [{ suite: 'app-regression', id: 'UM-REG-01', step: /"Add Another User"/ }] },
  { suite: 'app-regression', id: 'FDI-REG-01', by: [{ suite: 'pl-regression3', id: 'PL-REG-INT-01' }] },
  { suite: 'app-regression', id: 'FDI-REG-01a', by: [{ suite: 'app-regression', id: 'FDI-REG-01b' }] },
  { suite: 'app-regression', id: 'FDI-REG-02', by: [{ suite: 'app-regression', id: 'FDI-REG-06' }] },
  { suite: 'app-regression', id: 'FDI-REG-03', by: ['FDI-REG-08', 'FDI-REG-09', 'FDI-REG-10'].map(id => ({ suite: 'app-regression', id })) },
  { suite: 'app-regression', id: 'FDI-REG-11', by: [{ suite: 'app-regression', id: 'FDI-REG-10' }] },
  { suite: 'app-regression', id: 'SHP-REG-07', by: [{ suite: 'pl-regression3', id: 'PL-REG-EDT-07', step: /\(PL-REG-INT-02\)/ }] },
  // The Loss activity is executed in INV-REG-15; that step is a Known Defect (grid not refreshed), so INV-REG-03 stays Skipped.
  { suite: 'inv-regression', id: 'INV-REG-03', by: [{ suite: 'inv-regression', id: 'INV-REG-15', step: /action "Loss"/ }] },
  // Enterprise suite (tests/regression/enterprise, BUGS-325 oracle): open-submittal reconciliation against the Procurement
  // Log, turned into evidence with scripts/playwright-evidence.js (22 Nov 2026).
  { suite: 'app-regression', id: 'ENT-REG-01', by: [{ suite: 'enterprise', id: 'ENT-ORACLE-RECON' }] },
  // BUGS-155 rule of 22 Nov 2026: a subcontractor can fill the checklist whatever the supplier organisation.
  { suite: 'tickets', id: 'T155-03', by: [{ suite: 'tickets', id: 'T155-01' }] },
  // Role access applies to screens: checked by the read-only role suite (menus follow the Roles tab).
  { suite: 'app-regression', id: 'UM-REG-10', by: [{ suite: 'roles', id: 'PM-REG-ROLE-08' }] },
  // Executed by the role suite (npm: node scripts/run-pm-flow.js roles), passed as --evidence to the report.
  ...['PM-REG-ROLE-01', 'PM-REG-ROLE-20'].map(id => ({ suite: 'regression2', id, by: [{ suite: 'roles', id }] })),
  // Inventory tab (1 Dec 2026): INV-REG-13 checks that the schedule list follows the chosen submittal, which is INV-REG-14.
  { suite: 'inv-tab', id: 'INV-REG-14', by: [{ suite: 'inv-tab', id: 'INV-REG-13' }] },
  // BUGS-508 (1 Dec 2026): a fully failed material upload (UPL-MM-04, every row rejected, no decision step) is shown in
  // Bulk Upload Status as "Failed" with a failure report and no success report (PM-REG-BUS-09) – the T508-17 check.
  { suite: 'tickets', id: 'T508-17', by: [{ suite: 'regression2', id: 'UPL-MM-04' }, { suite: 'regression2', id: 'PM-REG-BUS-09' }] },
  // Heavy-data issue (user, 2 Dec 2026): NRVC_Hall's Inventory tab does not load ("Couldn't load inventory."), so the
  // "received quantity reaches Inventory" check runs on NeuralRays_Demo as INV-REG-01 (GRN → on hand rises).
  { suite: 'pl-regression3', id: 'PL-REG-INT-03', by: [{ suite: 'inv-tab', id: 'INV-REG-01' }] },
  // Moved to part 2 on 22 Nov 2026; older part 1 results still list it as Skipped.
  { suite: 'regression', id: 'PM-REG-SYS-11', by: [{ suite: 'regression2', id: 'PM-REG-SYS-11' }] },
  // Same case executed in PM regression part 2 with the data that part creates.
  ...['PM-REG-FDI-25a', 'PM-REG-FDI-42c', 'UPL-MM-15', 'UPL-SITE-13'].map(id => ({ suite: 'regression', id, by: [{ suite: 'regression2', id }] }))
];

module.exports = { COVERED_BY };
