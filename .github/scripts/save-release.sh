#!/usr/bin/env bash
# Saves folders on a GitHub release, as a new dated set of files. Restored by restore-release.sh.
# Usage: save-release.sh TAG FILE DIR paths inside DIR...
# FILE is NAME.tar.gz. Each path becomes its own archive, cut into parts because GitHub refuses a release file of 2 GB
# or more:  NAME.<UTC time>.<path, / as ->.part-000, part-001, ...
# Each part is downloaded again and checked. Then NAME.<UTC time>.done goes up last, with the checksum of every part. A
# set without it is unfinished and is never read, so an upload that stops halfway changes nothing.
# The set before this one is kept and older files are deleted. KEEP=1 keeps only the new set.
set -euo pipefail
tag=$1 name=${2%.tar.gz} dir=$3
shift 3
[ $# -gt 0 ] || { echo "::error::save-release.sh: no folders named"; exit 1; }
part_bytes=${PART_BYTES:-1000000000}

set_name="$name.$(date -u +%Y%m%dT%H%M%SZ)"
work=$(mktemp -d "$RUNNER_TEMP/save-XXXXXX")
trap 'rm -rf "$work"' EXIT
for path in "$@"; do
  tar -czf - -C "$dir" "$path" | split -b "$part_bytes" -d -a 3 - "$work/$set_name.${path//\//-}.part-"
done
(cd "$work" && sha256sum -- *.part-* > "$set_name.done")

upload() {
  local try
  for try in 1 2 3; do
    gh release upload "$tag" "$1" --clobber && return 0
    [ "$try" = 3 ] || sleep "${RETRY_WAIT:-20}"
  done
  return 1
}
for part in "$work"/*.part-*; do upload "$part"; done
# One part at a time, so the machine never holds a second copy of the whole set
mkdir "$work/back"
whole() {
  gh release download "$tag" --pattern "$1" --dir "$work/back" --clobber < /dev/null && cmp "$work/$1" "$work/back/$1"
}
for part in "$work"/*.part-*; do
  part=$(basename "$part")
  whole "$part" || { sleep "${RETRY_WAIT:-20}"; upload "$work/$part" && whole "$part"; } \
    || { echo "::error::$part did not arrive whole, so this set is not used"; exit 1; }
  rm "$work/back/$part"
done
upload "$work/$set_name.done"
echo "Saved $set_name: $(du -ch "$work"/*.part-* | tail -1 | cut -f1) in $(ls "$work"/*.part-* | wc -l) files"

# Tidy up. The new set is safe by now, so a problem here is only a warning
assets=$(gh release view "$tag" --json assets --jq '.assets[].name' | tr -d '\r') \
  || { echo "::warning::Could not list $tag, so its older files stay until the next save"; exit 0; }
previous=$(grep -E "^$name\.[0-9]{8}T[0-9]{6}Z\.done$" <<<"$assets" | sort -r | sed -n 2p) || true
[ "${KEEP:-2}" != 1 ] || previous=none
while read -r asset; do
  case "$asset" in
    "$set_name".*) continue ;;
    # The single archive used before December 2026 is the older copy until there are two dated sets
    "$name.tar.gz" | "spare-$name.tar.gz") [ -n "$previous" ] || continue ;;
    "$name".*) [ -z "$previous" ] || [[ "$asset" != "${previous%.done}".* ]] || continue ;;
    *) continue ;;
  esac
  gh release delete-asset "$tag" "$asset" --yes < /dev/null || echo "::warning::Could not delete the old $asset"
done <<<"$assets"
