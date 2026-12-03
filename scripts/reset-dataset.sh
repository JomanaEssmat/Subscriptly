#!/usr/bin/env bash
# Rebuild the demo dataset end-to-end: seed → train → score → parity check.
set -e
cd "$(dirname "$0")/.."
bun run prisma/seed.ts
python3 scripts/train_model.py
bun run scripts/score-all.ts
bun run scripts/parity-check.ts
