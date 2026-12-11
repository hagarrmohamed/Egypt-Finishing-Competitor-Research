#!/bin/sh
# Rebuild data/research.json from a research directory: dataset -> rule tags -> findings.
# Usage: sh tools/rebuild.sh <research_dir>   (run from the project root; needs python and deno)
set -e
python tools/build_dataset.py "$1" . > /dev/null
${DENO:-deno} run --allow-read --allow-write tools/tag.js
python tools/findings.py . > /dev/null
echo "rebuilt data/research.json"
