#!/usr/bin/env bash
# Replace the gh-pages branch with one commit that holds the given folder,
# so the branch never grows. Run by .github/workflows/site.yml.
set -euo pipefail

site=$1
remote=$(git remote get-url origin)
# actions/checkout keeps its token in the config of the checkout.
auth=$(git config --get http.https://github.com/.extraheader || true)

touch "$site/.nojekyll"
cd "$site"
git init --quiet --initial-branch=gh-pages
git add --all
git -c user.name="github-actions[bot]" \
    -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
    commit --quiet -m "Publish the site"
git ${auth:+-c "http.https://github.com/.extraheader=$auth"} \
    push --quiet --force "$remote" gh-pages
