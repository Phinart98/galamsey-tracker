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
mkdir "$work/back"
whole() {
  gh release download "$tag" --pattern "$1" --dir "$work/back" --clobber < /dev/null && cmp "$work/$1" "$work/back/$1"
}
# send FILE: upload it and read it back, twice at most. One file at a time, so no second copy of the whole set on disk
send() {
  local try
  for try in 1 2; do
    if upload "$work/$1" && whole "$1"; then rm "$work/back/$1"; return 0; fi
    [ "$try" = 2 ] || sleep "${RETRY_WAIT:-20}"
  done
  echo "::error::$1 did not arrive whole on $tag, so this set is not used"
  return 1
}
remove() {
  local try
  for try in 1 2 3; do
    gh release delete-asset "$tag" "$1" --yes < /dev/null && return 0
    [ "$try" = 3 ] || sleep "${RETRY_WAIT:-20}"
  done
  return 1
}
for part in "$work"/*.part-*; do send "$(basename "$part")"; done
# A broken .done must not stay: it would make this set look finished
send "$set_name.done" || { remove "$set_name.done" || true; exit 1; }
echo "Saved $set_name: $(du -ch "$work"/*.part-* | tail -1 | cut -f1) in $(ls "$work"/*.part-* | wc -l) files"

# Tidy up. The new set is safe by now, so a problem here is only a warning, except with KEEP=1: there the older files
# must be gone
left() {
  if [ "${KEEP:-2}" = 1 ]; then echo "::error::$1"; exit 1; fi
  echo "::warning::$1"
}
# Every file, to delete from, and the finished ones: an empty .done from a broken upload must not pass for the set before
list() {
  assets=$(gh release view "$tag" --json assets --jq '.assets[].name' < /dev/null | tr -d '\r') \
    && finished=$(gh release view "$tag" --json assets --jq '.assets[] | select(.state == "uploaded" and .size > 0) | .name' < /dev/null | tr -d '\r')
}
list || { sleep "${RETRY_WAIT:-20}"; list; } || { left "Could not list $tag, so its older files are still there"; exit 0; }
previous=$(grep -E "^$name\.[0-9]{8}T[0-9]{6}Z\.done$" <<<"$finished" | sort -r | sed -n 2p) || true
[ "${KEEP:-2}" != 1 ] || previous=none
kept=""
while read -r asset; do
  case "$asset" in
    "$set_name".*) continue ;;
    # The single archive used before December 2026 is the older copy until there are two dated sets
    "$name.tar.gz" | "spare-$name.tar.gz") [ -n "$previous" ] || continue ;;
    "$name".*) [ -z "$previous" ] || [[ "$asset" != "${previous%.done}".* ]] || continue ;;
    *) continue ;;
  esac
  remove "$asset" || kept="$kept $asset"
done <<<"$assets"
[ -z "$kept" ] || left "Could not delete the older files$kept"
