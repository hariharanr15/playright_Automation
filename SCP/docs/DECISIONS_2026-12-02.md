# SCP automation – decisions of 2 Dec 2026

Answers from the user to `reports/OPEN_QUESTIONS_2026-12-02.pdf`, and what was done with each.
Status: ✅ done on 2 Dec · ▶ next · ⏸ waiting · ✖ not possible.

## Pending automation
| Case(s) | Decision | Status |
|---|---|---|
| PM-REG-FDI-05e / 05f | More than one question; 05e builds its own fresh inspection like 05m | ✅ 05f passes with two questions; ▶ 05e: own submittal + new material in an automation-set category |
| PM-REG-FDI-05m | A submittal can be created without a Spec Section No with "Skip For Now" | ✅ automated end to end; registered SCP-DEF-106: the field is saved as "Pending" and the form shows "No documents linked for this Spec Section No." instead of "No Spec Section No provided in submittal." Run data: FDS2612020710-NOSPEC, FDS2612020718-NOSPEC. |
| TC-23 | Dashboard values change with the data | ✅ project-wide totals recorded, not asserted; run rows still exact. Daytime run 2 Dec: E2E 30/33 passed, 0 failed (TC-23/TC-24 known defects only, TC-14B removed feature) |

## Skipped cases
| Case(s) | Decision | Status |
|---|---|---|
| INV-REG-01, 03, 04, 05, 06, 10, 11, 16, 17, 18, 19, 21 | May create more than one record per run | ▶ automate on the Inventory tab |
| ENT-SMK-02, ENT-REG-02, TC-14B | Feature not available → skip and record separately | ▶ separate "feature removed" list in the report |
| SHP-REG-05, SHP-REG-06 | Status comes from ShipsGo automatically; try a manual update if possible | ▶ check whether a manual update exists |
| PL-REG-INT-03, PM-REG-INV-06 | Heavy-data issue: capture separately; use another project for the data | ▶ re-point to a smaller project; record the heavy-data issue |
| UM-REG-09, PM-REG-FDI-18, FDI-26a, FDI-28, FDI-28a, PM-REG-ROLE-12, PM-REG-ROLE-10 | Keep using YOPmail. Invited users accept manually in real use, so the human check is not an issue; the team accepts it manually | ⏸ tests stop at the bot check (automation never completes or bypasses it); a person clicks it in a headed run |
| T548-18 | Inspectors are assigned per material (FDI Configuration › Add Inspector); other users except the Project Admin can view FDI but not modify | ✅ automated with the Supplier account; registered SCP-DEF-107: it is offered "Self Assign" and the FDI Configuration "Save" (not an inspector) |
| PM-REG-ROLE-23 | Use the Project-Admin-only account (stored as SCP_PA_ONLY_* in .env, not in the repo) | ✅ automated and passed (1 project vs 7 for the platform admin; no Voyage Control Admin tile) |
| T548-04, PM-REG-FDI-46, 48, 49 | Use project "Apple-India" (same organisation as NRVC_Hall) after completing its setup | ▶ |
| PM-REG-FDI-05d, 05k | Yes – link a spec document to a run submittal's Spec Section No | ▶ |
| INV-REG-23 | Add a new site | ▶ |
| PM-REG-CFG-11 | Only current data is available | ⏸ |
| PM-REG-CFG-14 | The not-booked alert will be triggered | ▶ two-phase check like CFG-13/15/16 |
| PM-REG-NAV-08, NAV-09 | Use "Apple-India"; once all information is entered and saved the Setup tab disappears | ▶ |
| PM-REG-CFG-17, CFG-18, PSC-05 | Values must always be entered; the fields must not be left empty | ▶ |
| PM-REG-MM-11 | Check whether the app wrongly allows the delete | ✅ added to the full regression (pm-decisions) |
| T548-16 | Automate | ▶ |
| PM-REG-ROLE-02, ROLE-06 | Add to the regular full run | ✅ in the full run. ROLE-02 passes. ROLE-06 detects SCP-DEF-103 before any change and then changes nothing (twice on 2 Dec a role restore after the change did not hold; the Supplier account was put back and verified) |
| PM-REG-ROLE-13 | Users are created per project: (i) Voyage Control Admin › project › users › "Invite User", (ii) Project Admin › User Management › Invite; reuse one test user | ✅ automated via (i): pm.role13@yopmail.com invited once (2 Dec), listed as INVITED / Subcontractor on page 19 of the project users (no search there – the test pages through). Later runs only check it. In the full run. Seen: role names with an untranslated "Translation." prefix; User Management search for the full e-mail returns unrelated yopmail rows. |
| PM-REG-ROLE-22 | Always the "Voyage Control" organisation; create one project and reuse it | ✅ reuses "SCP Auto Test 2611222246" (creates one only when none exists), checks Project Organization = Voyage Control; passed 2 Dec; now in the full run |
| T548-11 | Create a set of questions and promote it to the organisation questions on the FDI page | ▶ |
| T548-12 | Keep as a manual check and inform the team | ✅ manual |
| SL-REG-04 | A supplier must not be created with an invalid e-mail (clarified 2 Dec) | ✅ automated as a negative case (form stays open with a message, supplier not created) |
| PM-SMK-004 | TheLink: requirement not clear yet – keep open to validate (2 Dec) | ✅ page check only (page and sections load; "No credentials configured" recorded); linking a project stays OPEN – to validate |
| FDI-REG-12, DOC-REG-16 | Hold until Procore access | ⏸ |

## Failed cases (app defects?)
| Case | Decision | Status |
|---|---|---|
| FDI-REG-01b | One inspection per material only | ✅ SCP-DEF-104 |
| SHP-REG-15, SHP-REG-20 | Alerts fine; repetition is a trivial issue | ✅ SCP-DEF-096 / 097 (trivial) |
| SHP-REG-18 | "That is correct" | ✅ SCP-DEF-105, pending confirmation of how the answer is read |
| NPE-GAP-02 | Issue – highlight separately | ✅ SCP-DEF-098 |
| NPE-GAP-03, 04, 13, NPE-REG-04, 05 | Need to check / investigate | ▶ |
| NPE-GAP-08 | Not clear | ⏸ |
| NPE-REG-19 | A deleted number must not be reused | ✅ SCP-DEF-099 |
| NPE-REG-21 | Needs a fix | ✅ SCP-DEF-100 |
| XI-GAP-05 | Not an issue | ✅ Quantity 0 now expected to be accepted |
| IR-REG-01 | Dates must follow the configured project format | ✅ SCP-DEF-101 |
| PM-REG-SITE-10 | Location names must be unique | ✅ SCP-DEF-102 |
| PM-REG-ROLE-05, ROLE-08 | Without PM access the tab must not show and a PM URL must not open; minor | ✅ SCP-DEF-103 (minor) |
| TV-REG-08 | Search results must follow the search | ✅ SCP-DEF-108: the TOV search does not filter (684 rows before and after "PLR"; 620 without PLR) |
| DSH-REG-10 | The team will share a document | ⏸ |

## Also found on 2 Dec
- The First Delivery Inspections list can show "No inspections found." on the 2 Dec release: list_inspections (~1.3 MB) exceeds the app's 10 s timeout. The tests reopen the list until it loads; to be reported as an app issue.

## Evening of 2 Dec
- PM-REG-FDI-05e, 05d, 05k, 05f pass (05e adds the questions before the inspection is created – inspections take their questions at creation).
- ENT-REG-01 passes (Enterprise page object no longer needs Supplier Inbox; reconciliation time limit 15 min) and the full run now feeds it to the report.
- PM-REG-MM-11 passes (in-use material cannot be deleted).
- XI-GAP-05 now waits for a Procore submittal: since the 2 Dec release Excel Import only updates Procore submittals; NeuralRays_Demo has only Manual ones.
- 20 cases waiting on input: reports/WAITING_ON_INPUT_2026-12-02.pdf (21 with XI-GAP-05).

## Dev team answers Q47–Q54 (received 2 Dec evening; from the latest develop of the SCP API and frontend)
| Q | Case | Answer (short) | Automation |
|---|---|---|---|
| Q47 | DSH-REG-10 | Batch (Celery, UTC): 05:29 IST threshold alerts; 05:45 IST check_lead_time_confirmed (lead-time confirmation overdue, "Last date for PO has passed", "Expected delivery … past ROJ"; lead-time / create-PO notifications) and alert_inv_balance (stock notifications). Rows are upserted per line and kind. API: list_notifications. | Checks the alerts and notifications the batch updated today 05:25–06:15 IST through the API (63 alerts, 238 notifications on NRVC_Hall on 2 Dec) and finds one in Management Dashboard › Alerts. |
| Q48 | PM-REG-FDI-50 | Bank: GET /api/master_fdi_question/list_questions/?project_id= (organisation taken from the project). Router default /api/master_fdi_question/ has no organisation filter (from the code). | Own project → one organisation; other-organisation project → its own questions only; Supplier account › router default list → no other organisation (SCP-DEF-115, pending until seen). |
| Q49 | PM-REG-ROLE-09 | localStorage userInfo › projects[selectedProjectId].role.permissions; global admin = all; menu gating in sidebar.tsx; routes are not gated. | Supplier, Subcontractor and Project-Admin-only accounts: "Management Dashboard" and "Messages" in the menu follow the permission rules. |
| Q50 | ET-REG-07 | epd_valid_until, set only by the AI parse; on staging PATCH /api/epd/<id>/ {epd_valid_until, parse_status: completed}. Expiring = within expiry_warning_days (default 60). | PATCH the run EPD to today+10 → "Expiring", yesterday → "Expired"; ET-REG-07R clears the date. |
| Q51 | XI-REG-04 | Excel Import never writes to Bulk Upload Status; looks like a gap – the product owner decides. "Never create" applies to submittals only. | The Bulk Upload Status step records what is listed; open for the product owner. |
| Q52 | MS-REG-03 | Messages checks the Delivery Management connection (help text "Booking Integration" is misleading). States: not_connected → not_linked → disabled → ready. | Reads GET /api/messages/status/; staging is "not_connected" – needs a global admin to PUT /api/dm/connection/ (V4 shared secret; no screen). Stays blocked. |
| Q53 | NPE-REG-09 | Seed with POST /api/unallocated/; allocate with POST /api/unallocated/<id>/assign/. | Seeds an unplanned arrival for the run line's site and supplier, checks the page lists it, allocates 1 to a line with quantity left, checks the line's received +1. |
| Q54 | NPE-REG-08 | Real bug: a passed re-inspection sets reinspection_passed but keeps status "reinspection"; "Close NCR" shows only for in_progress. Workaround POST /api/ncrs/<id>/close/. | Confirms reinspection_passed through the API; fails on the missing "Close NCR" → SCP-DEF-114 (confirmed). |

Bugs named by the dev team for a ticket (no Jira writes from here): Q54 NCR cannot be closed in the UI (SCP-DEF-114); Autodesk import failure alert has no project (Q47); EC3 import reads but does not save the EPD expiry date (Q50); possible cross-organisation FDI question leak (Q48, SCP-DEF-115 pending); misleading "Booking Integration" text on Messages (Q52).
Seen while probing (2 Dec): GET /api/site_master/?project_id=<NRVC_Hall> returned a site of another project (PRJV3CONDEL…41) – the project filter seems to be ignored; for the dev team.
