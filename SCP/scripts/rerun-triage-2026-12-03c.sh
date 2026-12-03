#!/usr/bin/env bash
# Third re-run after the triage of 3 Dec 2026 afternoon (one suite at a time, headless).
set -u
cd "$(dirname "$0")/.."
run() { echo "== $* $(date +%T)"; node scripts/run-pm-flow.js "$@" --headless 2>&1 | grep -E "^  [✔✖]" | cut -c1-200; }
run p2 --only=DOC-REG-18,DOC-REG-23
run pl-regression3 --only=PL-REG-LST-14
SCP_PROJECT_NAME=NeuralRays_Demo SCP_PL_SITE='Location 1' run inv-tab --only=INV-REG-19,PM-REG-INV-06
run np-e2e
echo "== end $(date +%T)"
