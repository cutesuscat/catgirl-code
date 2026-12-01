#!/usr/bin/env bash
# The top of a Catgirl Code release's notes, in T3 Code's layout: a line with the version and the
# number of changes since the last release, the headline features from docs/releases/<letters>.md,
# "Plus N more", and the full changelog folded away. The install notes go under it.
#
#   scripts/catgirl-release-highlights.sh <owner/repo> <commit> <letter version> <upstream version>
set -euo pipefail
repo="$1" commit="$2" letters="$3" upstream="$4"
highlights="docs/releases/$letters.md"

# The last published release: the changes are counted from it.
previous_tag="$(gh release view -R "$repo" --json tagName --jq .tagName 2>/dev/null || true)"
previous_name="$(gh release view -R "$repo" --json name --jq '.name | sub("^Catgirl Code "; "")' 2>/dev/null || true)"

changelog="" changes=0
if [[ -n "$previous_tag" ]]; then
  # Merge commits are left out. GitHub lists at most 250 commits; the count is the full one.
  compare="$(gh api "repos/$repo/compare/$previous_tag...$commit")"
  changes="$(jq '[.commits[] | select((.parents | length) == 1)] | length' <<<"$compare")"
  total="$(jq '.total_commits' <<<"$compare")"
  listed="$(jq '.commits | length' <<<"$compare")"
  if ((total > listed)); then changes=$((changes + total - listed)); fi
  changelog="$(jq -r --arg url "$GITHUB_SERVER_URL/$repo/commit/" '
    [.commits[] | select((.parents | length) == 1)] | .[]
    | "* \(.commit.message | split("\n")[0]) ([`\(.sha[0:10])`](\($url)\(.sha)))"' <<<"$compare")"
fi

line="**Catgirl Code $letters**"
if [[ -n "$previous_name" ]] && ((changes > 0)); then
  word="changes"
  ((changes == 1)) && word="change"
  line="$line · $changes $word since $previous_name"
fi
echo "$line · based on T3 Code $upstream"
echo

bullets=0
if [[ -f "$highlights" ]]; then
  cat "$highlights"
  echo
  bullets="$(grep -c '^- ' "$highlights" || true)"
fi

more=$((changes - bullets))
if ((more > 0)); then
  word="changes"
  ((more == 1)) && word="change"
  echo "### Plus $more more $word: fixes, polish and performance."
  echo
fi

if [[ -n "$changelog" ]]; then
  echo "<details>"
  echo "<summary>Full changelog</summary>"
  echo
  echo "$changelog"
  echo
  echo "</details>"
  echo
fi
