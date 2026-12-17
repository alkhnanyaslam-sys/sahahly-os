#!/usr/bin/env bash
# لقطة مقنّعة من صفحة مراجعة التصحيح، من سطر أوامر واحد.
# الاستخدام: bash mask-shot.sh <lease-id> [tab-id]
# بيطبع مسار الـ PNG اللي اتحفظ في /downloads.
set -euo pipefail
lease="${1:?usage: mask-shot.sh <lease-id> [tab-id]}"
tab="${2:-1}"
js="$(cat "$(dirname "$0")/mask-grading-shot.js")"
tools cloud_browser execute-js --lease-id="$lease" --tab-id="$tab" --script "$js" --json | jq -c '.structured'
tools cloud_browser screenshot --lease-id="$lease" --tab-id="$tab" --save --json | jq -r '.structured.path'
