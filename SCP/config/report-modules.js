// Module map for the client reports. Each test case records the module and sub-module it belongs to (meta() in the
// spec). The reports group cases by the application module below, in this order.
// from: the recorded module names that belong to the module. sub: sub-module name for cases recorded under a ticket or
// a grouping name rather than a page.
const MODULES = [
  { name: 'Login & Home', from: ['Authentication', 'Login', 'Homepage'] },
  { name: 'Management Dashboard', from: ['Management Dashboard', 'Alerts / Notifications / Tasks'] },
  { name: 'Project Management', from: ['Project Management', 'BUGS-508/507 Material bulk upload'],
    sub: { 'BUGS-508/507 Material bulk upload': 'Material Master › Bulk upload' } },
  { name: 'User Management', from: ['User Management'] },
  { name: 'Suppliers & Subcontractors', from: ['Supplier Management', 'Supplier', 'Subcontractor'] },
  { name: 'User Roles & Access', from: ['Role-based access'] },
  { name: 'Procurement Log', from: ['Procurement Log', 'BUGS-155 Subcontractor pre-shipping checklist', 'BUGS-517 Submittal edit rules'],
    sub: { 'BUGS-155 Subcontractor pre-shipping checklist': 'Pre-Shipping Checklist', 'BUGS-517 Submittal edit rules': 'Edit Submittal / Bulk Edit' } },
  { name: 'Inventory', from: ['Inventory', 'Inventory Management', 'Inventory Rebuild'],
    sub: { 'Inventory Rebuild': 'Inventory Rebuild' } },
  { name: 'Excel Import', from: ['Excel Import'] },
  { name: 'First Delivery Inspections', from: ['First Delivery Inspections', 'FDI Configuration', 'BUGS-543 FDI question set categories', 'BUGS-548 Organisation question sets'],
    sub: { 'FDI Configuration': 'FDI Configuration', 'BUGS-543 FDI question set categories': 'Question set categories', 'BUGS-548 Organisation question sets': 'Organisation question sets' } },
  { name: 'Document Management', from: ['Document Management'] },
  { name: 'International Shipments', from: ['International Shipments'] },
  { name: 'Loads', from: ['Loads', 'Discrepancies', 'Unallocated Deliveries'],
    sub: { Discrepancies: 'Discrepancies', 'Unallocated Deliveries': 'Unallocated Deliveries' } },
  { name: 'NCRs', from: ['NCRs'] },
  { name: 'My Work', from: ['My Work'] },
  { name: 'Messages', from: ['Messages'] },
  { name: 'Analytics', from: ['Analytics', 'Reporting'] },
  { name: 'TOV Analytics', from: ['TOV Analytics'] },
  { name: 'EPD Tracker', from: ['EPD Tracker'] },
  { name: 'Enterprise', from: ['Enterprise'] }
];

// Recorded sub-module values that name a test type, not a part of the application. For these the sub-module is taken
// from the case's menu path instead.
const TEST_TYPES = /^(smoke|positive|negative|integration|boundary|regression|role|security|info|deferred|setup|bulk edit|edge|e2e smoke|e2e regression|login|enterprise|analytics)$/i;

// Preparation and clean-up steps of a suite: not test cases, left out of the reports.
const isHelper = c => /-(SETUP|RESTORE)$/i.test(c.id || '') || /^setup$/i.test(c.module || '') || /^setup$/i.test(c.submodule || '');

function classify(c) {
  const rec = String(c.module || '').trim();
  const mod = MODULES.find(m => m.from.includes(rec)) || { name: rec || 'Other' };
  const nav = [].concat(c.navPath || []).map(String).filter(Boolean);
  let sub = (mod.sub && mod.sub[rec]) || '';
  if (!sub && c.submodule && !TEST_TYPES.test(c.submodule) && c.submodule !== rec && c.submodule !== mod.name) sub = c.submodule;
  if (!sub) {
    const rest = nav.filter(n => n !== rec && n !== mod.name);
    sub = rest.join(' › ');
  }
  const type = c.submodule && TEST_TYPES.test(c.submodule) && !/^(setup|enterprise|analytics)$/i.test(c.submodule) ? c.submodule : '';
  return { module: mod.name, submodule: sub || 'General', type };
}

module.exports = { MODULES, classify, isHelper, order: name => { const i = MODULES.findIndex(m => m.name === name); return i < 0 ? 99 : i; } };
