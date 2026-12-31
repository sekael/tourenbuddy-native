#!/usr/bin/env bash
# What <commit> changes in the native apps since the latest candidate of <version> (tag
# `uat/<version>-<n>`). Exit 0: nothing, that candidate covers it. candidate.yml builds a new one
# otherwise, and release.yml stops. Needs the tags and the commit fetched.
#
# Usage: scripts/candidate-diff.sh <version> <commit>
set -euo pipefail

tag=$(git for-each-ref --count=1 --sort=-version:refname --format='%(refname:short)' "refs/tags/uat/$1-*")
if [ -z "$tag" ]; then
  echo "$1 has no candidate yet."
  exit 1
fi
echo "Compared with $tag:"

# Left out: what no native build contains. The website and the backend are on UAT after each merge
# (uat.yml). Anything new counts as a change until it is listed here.
git diff --exit-code --stat "$tag" "$2" -- . \
  ':!*.md' ':!docs' ':!openspec' ':!.github' ':!.claude' ':!.vscode' ':!.review-kit' \
  ':!test' ':!scripts' ':!supabase' ':!services' \
  ':!public' ':!*.web.ts' ':!*.web.tsx' ':!*.css' ':!src/core/web' ':!src/locales/web' \
  ':!src/features/*/presentation/web/*'
