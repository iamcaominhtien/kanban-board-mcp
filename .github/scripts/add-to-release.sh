#!/usr/bin/env bash
# Adds files to the GitHub release of a version, and makes the release when these are its first files.
#
#   TAG=v5.8.0 NOTES="..." GITHUB_SHA=<commit> add-to-release.sh <file>...
#
# Each platform's build calls it when it is done, so one that fails or waits for a machine does not hold back the
# others. Two may call it at the same moment, and a failed one again later: the release is made once, and a file that
# is already there is replaced.
set -euo pipefail

if [ "$#" -eq 0 ]; then echo "No files to add to $TAG" >&2; exit 1; fi

if ! gh release view "$TAG" >/dev/null 2>&1; then
  # another build may have made it in between: only then may this fail
  printf '%s' "$NOTES" | gh release create "$TAG" --target "$GITHUB_SHA" --title "$TAG" --notes-file - \
    || gh release view "$TAG" >/dev/null
fi

# a release holds the builds of one commit: a push with the same version while the first still builds adds nothing
made_from=$(gh api "repos/$GITHUB_REPOSITORY/commits/$TAG" --jq .sha)
if [ "$made_from" != "$GITHUB_SHA" ]; then
  echo "$TAG was made from $made_from, these files from $GITHUB_SHA: not added" >&2
  exit 1
fi

gh release upload "$TAG" "$@" --clobber
