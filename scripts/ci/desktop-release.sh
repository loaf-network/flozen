#!/usr/bin/env bash
set -euo pipefail

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

tag=${RELEASE_TAG:-${GITHUB_REF_NAME:?}}
releases="repos/${GH_REPO:?}/releases"
run_url="${GITHUB_SERVER_URL:?}/$GH_REPO/actions/runs/${GITHUB_RUN_ID:?}"
marker="<!-- flozen:desktop-release:$(git rev-parse HEAD) -->"
version=$(node -p "require('./package.json').version")
[[ "$tag" == "v$version" ]] || fail "Tag $tag does not match package version $version"

changelog=$(awk -v heading="## [$version]" '
  index($0, heading) == 1 { found = 1; next }
  found && /^## / { exit }
  found { print; if (/[^[:space:]]/) content = 1 }
  END { if (!content) exit 1 }
' CHANGELOG.md) || fail "No changelog entry with content for $version"

notes() {
  local warning
  case "$1" in
    pending) warning='该版本尚未完成安装包构建与校验，暂不可用。' ;;
    failed) warning='该版本未成功构建或未通过安装包校验，无法正常使用。' ;;
    incomplete) warning='该版本未完成安装包校验或上传，无法正常使用。' ;;
    passed) warning='' ;;
    *) fail "Unknown release status: $1" ;;
  esac
  if [[ -n "$warning" ]]; then
    printf '> [!WARNING]\n> %s\n> [查看发布检查](%s)\n\n' "$warning" "$run_url"
  fi
  printf '## Changelog\n%s\n\n%s\n' "$changelog" "$marker"
}

prerelease_id() {
  local candidate id
  candidate=$(gh release view "$tag" --json body,databaseId,isDraft,isPrerelease \
    --jq 'select(.isDraft == false and .isPrerelease == true) | "\(.databaseId)\n\(.body)"')
  id=${candidate%%$'\n'*}
  if [[ ! "$id" =~ ^[0-9]+$ ]] || ! grep -Fxq -- "$marker" <<< "$candidate"; then
    fail "Refusing to change an existing release or draft for $tag"
  fi
  printf '%s\n' "$id"
}

prepare() {
  local existing
  # A write token sees drafts in this paginated list as well as public releases.
  existing=$(gh api --paginate "$releases?per_page=100" --jq '.[].tag_name')
  if grep -Fxq -- "$tag" <<< "$existing"; then
    prerelease_id >/dev/null
    return
  fi
  notes pending | gh release create "$tag" --verify-tag --title "$tag" --prerelease --notes-file -
}

release_assets() {
  gh api --paginate "$releases/$1/assets?per_page=100" \
    --jq '.[] | [.name, .size, .digest, .state] | @tsv' | LC_ALL=C sort
}

update_release() {
  local id=$1 status=$2 prerelease=true
  local -a latest=()
  # Do not mark beta/rc builds stable or force an older retried tag to be latest.
  if [[ "$status" == passed && "${version%%+*}" != *-* ]]; then
    prerelease=false
    latest=(-f make_latest=legacy)
  fi
  gh api --method PATCH "$releases/$id" -F "prerelease=$prerelease" \
    -f "body=$(notes "$status")" "${latest[@]}" --jq '.html_url'
}

publish() {
  local paths id actual expected installer size hash row
  local -a installers upload=() manifest=()
  id=$(prerelease_id)
  # Assign first so a failed inventory check is not hidden by mapfile.
  paths=$(bash scripts/ci/desktop-bundles.sh list "$1")
  mapfile -t installers <<< "$paths"

  actual=$(release_assets "$id")
  for installer in "${installers[@]}"; do
    size=$(stat -c %s -- "$installer")
    hash=$(sha256sum -- "$installer")
    printf -v row '%s\t%s\tsha256:%s\tuploaded' "${installer##*/}" "$size" "${hash%% *}"
    manifest+=("$row")
    # Reuse intact uploads when a previous attempt only uploaded some assets.
    if ! grep -Fxq -- "$row" <<< "$actual"; then upload+=("$installer"); fi
  done
  if (( ${#upload[@]} )); then
    gh release upload "$tag" "${upload[@]}" --clobber
    actual=$(release_assets "$id")
  fi
  expected=$(printf '%s\n' "${manifest[@]}" | LC_ALL=C sort)
  [[ "$actual" == "$expected" ]] || fail "Uploaded assets do not match the six checked installers"
  [[ $(prerelease_id) == "$id" ]] || fail "Prerelease changed during upload for $tag"
  update_release "$id" passed
}

case "${1:-}" in
  prepare) prepare ;;
  publish) publish "$2" ;;
  warn)
    id=$(prerelease_id)
    status=failed
    if [[ "$2" == success ]]; then status=incomplete; fi
    update_release "$id" "$status"
    ;;
  *) fail "Usage: $0 prepare | publish DOWNLOADED_ARTIFACT_DIRECTORY | warn BUILD_RESULT" ;;
esac
