#!/usr/bin/env bash
# Restores folders kept on a GitHub release by save-release.sh (the workflows keep their state there, not in the code
# history).
# Usage: restore-release.sh TAG FILE DEST [paths, as named to save-release.sh]
# Downloads the newest finished set, only the paths named when there are any, checks it and unpacks it into DEST.
# When that set cannot be had whole it stops: a run that saves its work must not carry on from older data (places found
# since would get new ids, and their links would break). ALLOW_OLDER=1, for runs that only read, uses the set before it.
# Exits 1 when the set cannot be had, and 2 when the release holds no saved set at all: each workflow decides what that means.
set -uo pipefail
tag=$1 name=${2%.tar.gz} dest=$3
shift 3
work=$(mktemp -d "$RUNNER_TEMP/restore-XXXXXX") || exit 1
trap 'rm -rf "$work"' EXIT

retry() {
  local try
  for try in 1 2 3; do
    "$@" && return 0
    [ "$try" = 3 ] || sleep "${RETRY_WAIT:-10}"
  done
  return 1
}
# An upload that broke can leave an empty or unfinished file under its name: those do not count
list() { assets=$(gh release view "$tag" --json assets --jq '.assets[] | select(.state == "uploaded" and .size > 0) | .name'); }
# download NAME...: these files into $work
download() {
  local patterns=() file
  for file in "$@"; do patterns+=(--pattern "$file"); done
  gh release download "$tag" "${patterns[@]}" --dir "$work" --clobber < /dev/null
}

# from_set SET [paths...]
from_set() {
  local set_name=$1 path archive
  shift
  retry download "$set_name.done" || return 1
  if [ $# -gt 0 ]; then
    for path in "$@"; do
      grep -F "$set_name.${path//\//-}.part-" "$work/$set_name.done" || { echo "$set_name has no $path" >&2; return 1; }
    done > "$work/wanted"
  else
    cp "$work/$set_name.done" "$work/wanted"
  fi
  local parts
  mapfile -t parts < <(sed -E 's/^[0-9a-f]+ [ *]//' "$work/wanted")
  [ "${#parts[@]}" -gt 0 ] || return 1
  fetch() { download "${parts[@]}" && (cd "$work" && sha256sum --check --quiet wanted); }
  retry fetch || return 1
  # Everything is here and whole, so unpack. The parts of one archive sort in the order they were cut
  mkdir -p "$dest" || return 1
  while read -r archive; do
    cat "$work/$archive".part-* | tar -xzf - -C "$dest" || return 1
  done < <(printf '%s\n' "${parts[@]}" | sed -E 's/\.part-[0-9]+$//' | sort -u)
}

# from_single FILE [paths...]: the one archive used before December 2026
from_single() {
  local file=$1
  shift
  retry download "$file" && mkdir -p "$dest" && tar -xzf "$work/$file" -C "$dest" "$@"
}

retry list || exit 1
assets=$(tr -d '\r' <<<"$assets")
found=""
while read -r candidate; do
  [ -n "$candidate" ] || continue
  if [ -n "$found" ]; then
    # The spare single archive is the same save as the single archive, not an older one
    [ "$found" = "$name.tar.gz" ] || [ "${ALLOW_OLDER:-}" = 1 ] || break
    echo "::warning::$found could not be restored, so $candidate is tried"
  fi
  found=$candidate
  case "$candidate" in
    *.tar.gz) from_single "$candidate" "$@" && exit 0 ;;
    *) from_set "$candidate" "$@" && { echo "Restored $candidate"; exit 0; } ;;
  esac
  rm -rf "${work:?}"/*
done < <(
  grep -E "^$name\.[0-9]{8}T[0-9]{6}Z\.done$" <<<"$assets" | sort -r | sed 's/\.done$//'
  grep -Fx -e "$name.tar.gz" <<<"$assets"
  grep -Fx -e "spare-$name.tar.gz" <<<"$assets"
)
[ -n "$found" ] || { echo "$tag holds no saved $name"; exit 2; }
echo "::error::$found on the $tag release could not be downloaded whole"
exit 1
