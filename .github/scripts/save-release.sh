#!/usr/bin/env bash
# Saves folders as one archive on a GitHub release, replacing the last one.
# Usage: save-release.sh TAG FILE DIR [paths inside DIR...]
# --clobber deletes the old file before uploading the new one, so an upload that fails halfway would leave nothing.
# The spare copy goes up first: at any moment one complete archive is on the release (restore-release.sh uses either).
set -euo pipefail
tag=$1 file=$2 dir=$3
shift 3
tar -czf "$RUNNER_TEMP/$file" -C "$dir" "$@"
# GitHub refuses a release file of 2 GB or more: say so on the run page well before that
size=$(stat -c %s "$RUNNER_TEMP/$file")
if [ "$size" -gt 1500000000 ]; then echo "::warning::$file is $((size / 1000000)) MB. GitHub takes files up to 2 GB: split this archive soon"; fi
cp "$RUNNER_TEMP/$file" "$RUNNER_TEMP/spare-$file"
gh release upload "$tag" "$RUNNER_TEMP/spare-$file" --clobber
gh release upload "$tag" "$RUNNER_TEMP/$file" --clobber
