"""Writes the test cases (test-cases.json from build-reports.js) to an Excel workbook.
Usage: python test-cases-xlsx.py <test-cases.json> <out.xlsx>
Sheets: "Summary" (results by module) and "Test Cases" (No, Test case ID, Module, Sub-module, Description, Steps,
Expected result, Actual result, Status)."""
import json
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

data = json.load(open(sys.argv[1], encoding="utf-8"))
rows = data["rows"]
STATUSES = ["Passed", "Known Defect", "Failed", "Blocked", "Skipped"]
FILL = {"Passed": "C8E6D0", "Known Defect": "FCE3B5", "Failed": "F5C6C0", "Blocked": "E2D3EC", "Skipped": "E5E7EB"}
thin = Side(style="thin", color="BFC7D1")
border = Border(left=thin, right=thin, top=thin, bottom=thin)
head_fill = PatternFill("solid", fgColor="0B4F6C")
head_font = Font(bold=True, color="FFFFFF")
wrap = Alignment(wrap_text=True, vertical="top")

wb = Workbook()
ws = wb.active
ws.title = "Summary"
ws.append([f"SCP – {data['label']}: results by module"])
ws["A1"].font = Font(bold=True, size=14)
ws.append([])
ws.append(["Module", "Total"] + STATUSES + ["Pass %"])
modules = []
for r in rows:
    if r["module"] not in modules:
        modules.append(r["module"])
for m in modules + ["Total"]:
    sel = rows if m == "Total" else [r for r in rows if r["module"] == m]
    counts = [sum(1 for r in sel if r["status"] == s) for s in STATUSES]
    ws.append([m, len(sel)] + counts + [round(counts[0] / len(sel), 3) if sel else 0])
for c in ws[3]:
    c.fill, c.font, c.border = head_fill, head_font, border
for row in ws.iter_rows(min_row=4, max_row=ws.max_row):
    for c in row:
        c.border = border
    row[-1].number_format = "0.0%"
for c in ws[ws.max_row]:
    c.font = Font(bold=True)
ws.column_dimensions["A"].width = 30
for i in range(2, 9):
    ws.column_dimensions[get_column_letter(i)].width = 13

ws = wb.create_sheet("Test Cases")
cols = [("No.", 6), ("Test case ID", 15), ("Module", 20), ("Sub-module", 22), ("Test case", 34), ("Description", 45),
        ("Steps (execution)", 60), ("Expected result", 50), ("Actual result", 50), ("Status", 13)]
ws.append([c for c, _ in cols])
for i, (_, w) in enumerate(cols, 1):
    ws.column_dimensions[get_column_letter(i)].width = w
for c in ws[1]:
    c.fill, c.font, c.border, c.alignment = head_fill, head_font, border, wrap
for r in rows:
    ws.append([r["no"], r["id"], r["module"], r["submodule"], r["title"], r["description"],
               "\n".join(r["steps"]), "\n".join(r["expected"]), r["actual"], r["status"]])
    for c in ws[ws.max_row]:
        c.alignment, c.border = wrap, border
    ws.cell(ws.max_row, 10).fill = PatternFill("solid", fgColor=FILL.get(r["status"], "FFFFFF"))
ws.freeze_panes = "A2"
ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{ws.max_row}"
wb.save(sys.argv[2])
