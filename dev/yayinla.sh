#!/bin/sh
# Oyunu derleyip GitHub Pages'e (gh-pages dalı) yükler.
set -e
cd "$(dirname "$0")/../web"
npx tsc --noEmit -p .
npx vite build --emptyOutDir
cd dist
touch .nojekyll
git init -q -b gh-pages
git add -A
git -c user.name=Claude -c user.email=noreply@anthropic.com commit -qm "Oyun derlemesi $(cat surum.json)"
git push -q -f https://github.com/umutaliymn/kasaba-oyunu gh-pages
echo "Yayınlandı: $(cat surum.json)"
