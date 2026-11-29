// Project date format for Procurement Log imports (28 Nov 2026).
// Since the 28 Nov release, "Import" › "Import Submittal" / "Import Component" / "Import MDL Log" opens a
// "Confirm date format" dialog after the file is chosen: "Dates in this file will be read as <format> (project format)",
// with the radio options DD/MM/YYYY and MM/DD/YYYY, and Cancel / Continue.
// The project format comes from Project Management › Configuration Options › "Date Format". The import files the suites
// generate write their dates in that format, and the dialog is answered with the same format.
//
// Source of the project format, first found wins:
//   1. SCP_DATE_FORMAT in .env (explicit override)
//   2. localStorage "dateDisplayFormat" (the app stores the project's Date Format there)
//   3. the option the dialog marks as "project format"
//   4. DD/MM/YYYY (the NRVC_Hall / NeuralRays_Demo configuration)
const { expect } = require('@playwright/test');

const SUPPORTED = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'DD-MM-YYYY', 'MM-DD-YYYY'];
const DEFAULT_FORMAT = 'DD/MM/YYYY';
const normalise = value => {
  const f = String(value || '').trim().toUpperCase();
  return SUPPORTED.includes(f) ? f : null;
};
const escapeRe = text => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

// Date → text in the given format, e.g. formatDate(new Date(2026, 11, 25), 'DD/MM/YYYY') → "25/12/2026".
function formatDate(date, format = DEFAULT_FORMAT) {
  const f = normalise(format) || DEFAULT_FORMAT;
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = String(date.getFullYear());
  return f.replace('DD', dd).replace('MM', mm).replace('YYYY', yyyy);
}

// Project format from the override or the app (null when the app does not expose it; the dialog then decides).
async function projectDateFormat(page) {
  const override = normalise(process.env.SCP_DATE_FORMAT);
  if (override) return override;
  const stored = await page.evaluate(() => {
    try { return localStorage.getItem('dateDisplayFormat'); } catch { return null; }
  }).catch(() => null);
  return normalise(stored);
}

// The "Confirm date format" dialog, located by its heading and the Continue button it contains.
const dateDialog = page => page.getByText('Confirm date format', { exact: true })
  .locator('xpath=ancestor::div[.//button[normalize-space()="Continue"]][1]');

// Answers the dialog when it appears within `timeout` ms. Returns null when it did not appear, otherwise
// { projectFormat, chosen } – the format the dialog calls "project format" and the one selected.
// When the configured format and the dialog's "project format" differ, the step fails: the dialog must follow the
// project's Configuration Options.
async function confirmDateFormat(page, { format, timeout = 8000 } = {}) {
  const dialog = dateDialog(page);
  if (!(await dialog.isVisible({ timeout }).catch(() => false))) return null;
  const text = (await dialog.innerText()).replace(/\s+/g, ' ');
  const shown = normalise((text.match(/read as\s+([DMY/-]{10})\s*\(project format\)/i) || text.match(/([DMY/-]{10})[^·]*·\s*project format/i) || [])[1]);
  const configured = normalise(format);
  if (configured && shown) expect(shown, `"Confirm date format" project format matches Configuration Options › Date Format (${configured})`).toBe(configured);
  const chosen = configured || shown || DEFAULT_FORMAT;
  const radio = dialog.getByRole('radio', { name: new RegExp(`^\\s*${escapeRe(chosen)}`) });
  if (await radio.count()) await radio.first().check();
  else await dialog.getByText(new RegExp(`^\\s*${escapeRe(chosen)}`)).first().click();
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
  return { projectFormat: shown, chosen };
}

// After the file is chosen for a Procurement Log import: answers the date dialog (if shown), clicks "Upload" (if the
// upload form is shown) and answers the dialog again if it only appears after Upload. Returns a short note for s.observe.
async function finishImportUpload(page, { format } = {}) {
  const notes = [];
  const note = r => r && notes.push(`date format: project ${r.projectFormat || 'not shown'}, chosen ${r.chosen}`);
  note(await confirmDateFormat(page, { format }));
  const upload = page.getByRole('button', { name: 'Upload', exact: true });
  if (await upload.first().isVisible({ timeout: notes.length ? 5000 : 15000 }).catch(() => false)) {
    await upload.first().click();
    notes.push('Upload clicked');
    if (!notes.some(n => n.startsWith('date format'))) note(await confirmDateFormat(page, { format, timeout: 5000 }));
  }
  if (!notes.length) throw new Error('After choosing the import file neither "Confirm date format" nor "Upload" appeared');
  return notes.join('; ');
}

module.exports = { formatDate, projectDateFormat, confirmDateFormat, finishImportUpload, DEFAULT_FORMAT };
