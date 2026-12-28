#!/usr/bin/env bash
# Tests save-release.sh and restore-release.sh with a folder standing in for the GitHub release. Run: bash test-release.sh
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
mkdir -p "$t/bin" "$t/release" "$t/tmp" "$t/out/places" "$t/out/chips/a" "$t/out/cache/places"
export RELEASE="$t/release" RUNNER_TEMP="$t/tmp" RETRY_WAIT=0 PART_BYTES=20000 PATH="$t/bin:$PATH"

# The few gh commands the scripts use. FAIL_UPLOAD and FAIL_DOWNLOAD: files whose name matches are refused
cat > "$t/bin/gh" <<'GH'
#!/usr/bin/env bash
what=$2; shift 3
case "$what" in
  view)
    [ -z "${FAIL_VIEW:-}" ] || exit 1
    # restore-release.sh asks for finished files only
    if [[ "$*" == *uploaded* ]]; then find "$RELEASE" -type f -size +0 -printf '%f\n'; else ls "$RELEASE"; fi ;;
  upload)
    [[ -n "${FAIL_UPLOAD:-}" && "$1" == *$FAIL_UPLOAD* ]] && exit 1
    cp "$1" "$RELEASE/"
    [[ -n "${SPOIL_UPLOAD:-}" && "$1" == *$SPOIL_UPLOAD* ]] && echo x >> "$RELEASE/$(basename "$1")"
    exit 0 ;;
  delete-asset) [ -z "${FAIL_DELETE:-}" ] && rm "$RELEASE/$1" ;;
  download)
    files=(); while [ $# -gt 0 ]; do
      case "$1" in --pattern) files+=("$2"); shift 2 ;; --dir) dir=$2; shift 2 ;; *) shift ;; esac
    done
    for f in "${files[@]}"; do
      [[ -n "${FAIL_DOWNLOAD:-}" && "$f" == *$FAIL_DOWNLOAD* ]] && exit 1
      echo "$f" >> "$RELEASE/../downloads"; cp "$RELEASE/$f" "$dir/" || exit 1
    done ;;
esac
GH
chmod +x "$t/bin/gh"

failed=0 n=0
check() { n=$((n + 1)); if eval "$2"; then echo "ok $n $1"; else echo "NOT OK $n $1"; failed=1; fi; }
save() { bash "$here/save-release.sh" tag state.tar.gz "$t/out" places chips cache/places > "$t/log" 2>&1; code=$?; }
restore() { rm -rf "$t/got"; : > "$t/downloads"; bash "$here/restore-release.sh" tag state.tar.gz "$t/got" "$@" > "$t/log" 2>&1; code=$?; }
same() { diff -r "$t/out" "$t/got" > /dev/null; }
sets() { ls "$RELEASE" | grep -c '\.done$'; }

echo one > "$t/out/places/index.json"
echo towns > "$t/out/cache/places/towns.json"
head -c 90000 /dev/urandom > "$t/out/chips/a/after.webp"

restore; check "an empty release exits 2" '[ "$code" = 2 ]'
FAIL_VIEW=1 restore; check "a release that cannot be read exits 1, not 2" '[ "$code" = 1 ]'

# The single archive used before
tar -czf "$RELEASE/state.tar.gz" -C "$t/out" places chips cache/places
cp "$RELEASE/state.tar.gz" "$RELEASE/spare-state.tar.gz"
echo x > "$RELEASE/state-other.tar.gz"
restore; check "the single archive still restores" '[ "$code" = 0 ] && same'
restore cache/places; check "one folder out of the single archive" '[ "$code" = 0 ] && [ "$(ls "$t/got")" = cache ]'
FAIL_DOWNLOAD=state.tar.gz restore; check "nothing downloads: exits 1" '[ "$code" = 1 ] && [ ! -e "$t/got" ]'

echo two > "$t/out/places/index.json"
save; check "first dated save" '[ "$code" = 0 ] && [ "$(sets)" = 1 ]'
check "the pictures are cut into parts" '[ "$(ls "$RELEASE" | grep -c "chips.part-")" -ge 5 ]'
check "the single archive stays as the older copy" '[ -e "$RELEASE/state.tar.gz" ]'
restore; check "the dated set restores exactly" '[ "$code" = 0 ] && same'
restore places; check "only the named folder is downloaded" '[ "$code" = 0 ] && [ "$(ls "$t/got")" = places ] && ! grep -q chips "$t/downloads"'
restore places cache/places; check "two named folders" '[ "$code" = 0 ] && [ -e "$t/got/cache/places/towns.json" ] && [ ! -e "$t/got/chips" ]'
restore nothing; check "an unknown folder exits 1" '[ "$code" = 1 ]'

sleep 1; cp -r "$t/out" "$t/two"; echo three > "$t/out/places/index.json"
FAIL_UPLOAD=chips.part-001 save; check "a save that stops halfway fails" '[ "$code" != 0 ] && [ "$(sets)" = 1 ]'
restore; check "and the last good set is still the one restored" '[ "$code" = 0 ] && diff -r "$t/two" "$t/got"'

sleep 1; SPOIL_UPLOAD=chips.part-001 save; check "a part that arrives damaged fails the save" '[ "$code" != 0 ] && [ "$(sets)" = 1 ]'
sleep 1; SPOIL_UPLOAD=.done save; check "a damaged .done fails the save and is removed" '[ "$code" != 0 ] && [ "$(sets)" = 1 ]'
: > "$RELEASE/state.20990101T000000Z.done"
restore; check "an empty .done left by a broken upload is passed over" '[ "$code" = 0 ] && diff -r "$t/two" "$t/got"'
rm "$RELEASE/state.20990101T000000Z.done"
FAIL_DOWNLOAD=.places.part restore; check "the older single archive is not used unasked" '[ "$code" = 1 ] && [ ! -e "$t/got" ]'

sleep 1; save; check "second dated save" '[ "$code" = 0 ] && [ "$(sets)" = 2 ]'
check "the single archives and the unfinished set are gone, other files stay" \
  '[ ! -e "$RELEASE/state.tar.gz" ] && [ ! -e "$RELEASE/spare-state.tar.gz" ] && [ -e "$RELEASE/state-other.tar.gz" ] && [ "$(ls "$RELEASE" | grep "part-" | cut -d. -f2 | sort -u | wc -l)" = 2 ]'
sleep 1; echo four > "$t/out/places/index.json"; save; check "a third save keeps two sets" '[ "$code" = 0 ] && [ "$(sets)" = 2 ]'
restore; check "the newest set is restored" '[ "$code" = 0 ] && same'

sleep 1; good=$(ls "$RELEASE" | grep '\.done$' | sort | tail -1); sleep 1
empty="state.$(date -u +%Y%m%dT%H%M%SZ).done"; : > "$RELEASE/$empty"; sleep 1
save; check "an empty .done does not pass for the set before" '[ "$code" = 0 ] && [ -e "$RELEASE/$good" ] && [ ! -e "$RELEASE/$empty" ] && [ "$(sets)" = 2 ]'

newest=$(ls "$RELEASE" | grep 'chips.part-002' | sort | tail -1)
printf 'broken' | dd of="$RELEASE/$newest" bs=1 seek=50 conv=notrunc 2> /dev/null
restore; check "a damaged part: stops, and unpacks nothing" '[ "$code" = 1 ] && [ ! -e "$t/got" ] && grep -q "::error::" "$t/log"'
ALLOW_OLDER=1 restore; check "ALLOW_OLDER=1: the set before it, with a warning" \
  '[ "$code" = 0 ] && [ "$(cat "$t/got/places/index.json")" = four ] && grep -q "::warning::" "$t/log"'
rm "$RELEASE"/state.*chips.part-000
ALLOW_OLDER=1 restore; check "both sets broken: exits 1 and unpacks nothing" '[ "$code" = 1 ] && [ ! -e "$t/got" ]'
sleep 1; FAIL_DELETE=1 save; check "older files that cannot be deleted are only a warning" '[ "$code" = 0 ] && grep -q "::warning::" "$t/log"'
sleep 1; FAIL_DELETE=1 KEEP=1 save; check "but an error with KEEP=1" '[ "$code" != 0 ] && grep -q "::error::" "$t/log"'
sleep 1; cp "$t/log" "$RELEASE/state.tar.gz"; KEEP=1 save; check "KEEP=1 leaves only the new set" \
  '[ "$code" = 0 ] && [ "$(sets)" = 1 ] && [ ! -e "$RELEASE/state.tar.gz" ] && [ "$(ls "$RELEASE" | grep "part-" | cut -d. -f2 | sort -u | wc -l)" = 1 ]'
restore; check "and it restores" '[ "$code" = 0 ] && same'
check "no working files left behind" '[ -z "$(ls "$t/tmp")" ]'
exit $failed
