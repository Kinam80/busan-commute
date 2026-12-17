#!/usr/bin/env bash
# main 브랜치를 빌드해 gh-pages 브랜치로 배포한다.
# 사용:  bash scripts/deploy-gh-pages.sh
# (GitHub Actions 워크플로 권한이 없는 환경에서도 동작하는 배포 방식)
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"
export VITE_BASE="${VITE_BASE:-/busan-commute/}"
export VITE_API_BASE="${VITE_API_BASE:-https://api.hancum.com}"

npx tsc --noEmit
npm test
npm run build

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cp -R dist/. "$TMP/"
touch "$TMP/.nojekyll"

cd "$TMP"
git init -q -b gh-pages
git add -A
git -c user.name="Kinam80" -c user.email="hancum2@gmail.com" commit -q -m "deploy: busan-commute $(date +%Y-%m-%dT%H:%M:%S%z)"
git push -f "https://github.com/Kinam80/busan-commute.git" gh-pages
echo "gh-pages 배포 완료"
