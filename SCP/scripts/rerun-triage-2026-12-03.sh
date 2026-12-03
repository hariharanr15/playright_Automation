#!/usr/bin/env bash
# Re-run of the cases fixed in the triage of the 2–3 Dec 2026 full regression (one suite at a time, headless).
# Usage: bash scripts/rerun-triage-2026-12-03.sh   (from SCP/)
set -u
cd "$(dirname "$0")/.."
run() { echo "== $* $(date +%T)"; node scripts/run-pm-flow.js "$@" --headless 2>&1 | grep -E "^  [✔✖]" | cut -c1-200; }
run loads
run p1 --only=DSH-REG-12,DSH-REG-13
run app-regression --only=DSH-REG-01,DSH-REG-02,FDI-REG-04
run p2 --only=DOC-REG-18,DOC-REG-23
SCP_PROJECT_NAME=NeuralRays_Demo SCP_PL_SITE='Location 1' run inv-tab --only=INV-REG-19,PM-REG-INV-06
run regression --only=PM-REG-FDI-07
run regression2 --only=PM-REG-INT-09,PM-REG-REF-06,PM-REG-REF-08
SCP_PROJECT_NAME=NeuralRays_Demo SCP_PL_SITE='Location 1' run import-rebuild --only=XI-REG-03,XI-REG-04
run tickets
run np-e2e
run pl-regression3
echo "== end $(date +%T)"
