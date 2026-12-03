// Writes a small text-based EPD PDF (real text, Helvetica) so the EPD "Parse" (AI) can read it – dev team Q50,
// 2 Dec 2026: the expiry date (epd_valid_until) is filled only by the parse, and scanned/blank PDFs fail.
const fs = require('fs');

function epdPdf(file, { product, manufacturer, validFrom, validUntil, number }) {
  const lines = [
    'ENVIRONMENTAL PRODUCT DECLARATION (EPD)',
    'In accordance with ISO 14025 and EN 15804+A2',
    `Product: ${product}`,
    `Manufacturer: ${manufacturer}`,
    `Declaration number: ${number}`,
    'Program operator: Test Program Operator',
    'Declared unit: 1 tonne of product',
    'Product category: Cement',
    `Date of issue: ${validFrom}`,
    `Valid until: ${validUntil}`,
    'Global warming potential (GWP-total), A1-A3: 850 kg CO2e per declared unit',
    'This document is a test declaration created for software testing.'
  ];
  const esc = t => t.replace(/[\\()]/g, '\\$&');
  const stream = ['BT', '/F1 11 Tf', '14 TL', '50 780 Td', ...lines.map(l => `(${esc(l)}) Tj T*`), 'ET'].join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out)); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  fs.writeFileSync(file, out);
  return file;
}

module.exports = { epdPdf };
