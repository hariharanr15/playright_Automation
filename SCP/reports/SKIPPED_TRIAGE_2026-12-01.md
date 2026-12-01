# SCP full regression – triage of the 68 skipped cases (run of 28 Nov 2026)

Prepared 1 Dec 2026. Source: `reports/full-regression-2026-11-28T08-45-47-500Z/SKIPPED_CASES.json`.

| # | Group | Cases | Count | What unblocks it |
|---|---|---|---|---|
| A | Automatable | T508-14 ✅, PM-REG-PLC-06 ✅, PM-REG-FDI-05m, PM-REG-FDI-05e, PM-REG-FDI-05f | 5 | Automation work (see below) |
| B | Covered by another case / retired | INV-REG-14 ✅, T508-17 ✅, INV-REG-25, LD-REG-13, FDI-REG-01a, UM-REG-10, ENT-REG-01, PM-REG-ROLE-10 | 8 | ✅ = mapped in `config/scp-covered-by.js` on 1 Dec. FDI-REG-01a and UM-REG-10 follow their covering cases (FDI-REG-01b, PM-REG-ROLE-08 – both app failures). ENT-REG-01 needs the Enterprise suite evidence passed to the report. ROLE-10 follows FDI-18 (group E). |
| C | One-record rule on NeuralRays_Demo (Inventory tab) | INV-REG-01, 03, 04, 05, 06, 10, 11, 16, 17, 18, 19, 21 | 12 | **Decision:** allow more than one inventory record per run, or name a project where these may write |
| D | Feature removed – awaiting client answer | ENT-SMK-02, ENT-REG-02, TC-14B (Supplier Inbox, Q3); SHP-REG-05, SHP-REG-06 (ShipsGo status); PL-REG-INT-03, PM-REG-INV-06 (Inventory Management, Q2) | 7 | **Client:** retire or re-point each case |
| E | Mailbox / extra sign-in needed | UM-REG-09, PM-REG-FDI-18, FDI-26a, FDI-28, FDI-28a, PM-REG-ROLE-12 (YOPmail + Cloudflare, not bypassed); T548-18 (fdi:view-only account); PM-REG-ROLE-23 (Project-Admin-only account) | 8 | **Provide:** test inbox without a bot check, and the extra accounts in `.env` |
| F | Environment data missing | T548-04, PM-REG-FDI-46, 48, 49 (second project in the org); DOC-REG-11, DOC-REG-12 (sample PO / BOM, Q-DOC-3); PM-REG-FDI-05d, 05k (spec documents linked to a Spec Section No); INV-REG-23 (second site on NeuralRays_Demo); PM-REG-CFG-11 (items older than 60 days); PM-REG-CFG-14 (booking link, Q-ANT-6) | 11 | **Provide** the data / projects listed |
| G | Irreversible or shared-config change – needs approval | PM-REG-NAV-08, NAV-09 (Setup Wizard on SCP_Testing_Ram); PM-REG-CFG-17, CFG-18, PSC-05 (SCP_Testing_Ram settings); PM-REG-MM-11 (delete in-use material); T548-16 (could delete a real bank question); PM-REG-ROLE-02, ROLE-06 (role change); PM-REG-ROLE-13, ROLE-22 (create platform user / project in admin portal) | 11 | **Product-owner approval** per case |
| H | Manual or developer-prepared | T548-11 (developer prepares the data); T548-12 (two-tab race); SL-REG-04 (app blocks invalid e-mail – propose retire) | 3 | Manual run / retire |
| I | External systems | PM-SMK-004 (TheLink access); FDI-REG-12, DOC-REG-16 (Procore) | 3 | Access to the external system |
| | **Total** | | **68** | |

## Group A – status (2 Dec 2026)
- **T508-14 ✅** – automated in `tickets-regression.spec.js`: one-row upload → decision step → "Cancel upload" › "Keep going" (still waiting) → "Cancel upload" › "Yes, cancel upload" → "Upload cancelled. No changes were saved." → material not created. Passed on staging 2 Dec.
- **PM-REG-PLC-06 ✅** – `pm-decisions --only=PMD-SETUP,PM-REG-PLC-06` passed on staging 2 Dec (order restored) and is now a step of `npm run full:regression` (key `plc-order`).
- **PM-REG-FDI-05m** – to do: needs an inspection whose submittal has an empty Spec Section No (expected text "No Spec Section No provided in submittal.").
- **PM-REG-FDI-05e / 05f** – to do: read the inspection's question set from the FDI list (2nd line of the Material cell), add "FDI Q <RUN>" (Text) to it, check the form, delete it, check a new form. Writes to a shared question set; the question is deleted at the end.
