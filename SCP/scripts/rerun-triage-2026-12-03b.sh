#!/usr/bin/env bash
# Second re-run after the triage of 3 Dec 2026 (one suite at a time, headless).
set -u
cd "$(dirname "$0")/.."
run() { echo "== $* $(date +%T)"; node scripts/run-pm-flow.js "$@" --headless 2>&1 | grep -E "^  [✔✖]" | cut -c1-200; }
run loads --only=LD-REG-08,LD-REG-09
run app-regression --only=DSH-REG-01,DSH-REG-02,FDI-REG-04
run p2 --only=DOC-REG-18,DOC-REG-23
SCP_PROJECT_NAME=NeuralRays_Demo SCP_PL_SITE='Location 1' run inv-tab
run cfg-live
run np-e2e
run pl-regression3
echo "== end $(date +%T)"
