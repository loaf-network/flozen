#!/usr/bin/env bash
set -euo pipefail
shopt -s nullglob dotglob

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

require_installer() {
  [[ -f "$1" && ! -L "$1" && -s "$1" ]] || fail "Missing, empty or non-regular installer: $1"
}

product=$(node -p "require('./src-tauri/tauri.conf.json').productName")
version=$(node -p "require('./package.json').version")
prefix="${product}_${version}"
targets=(x86_64-pc-windows-msvc x86_64-apple-darwin aarch64-apple-darwin x86_64-unknown-linux-gnu)

# The same inventory is used for both Tauri's build output and release assets.
# Explicit filenames ensure the installers match the version and architecture.
select_installers() {
  case "$1" in
    x86_64-pc-windows-msvc)
      bundles=("msi/${prefix}_x64_en-US.msi" "nsis/${prefix}_x64-setup.exe")
      ;;
    x86_64-apple-darwin)
      bundles=("dmg/${prefix}_x64.dmg")
      ;;
    aarch64-apple-darwin)
      bundles=("dmg/${prefix}_aarch64.dmg")
      ;;
    x86_64-unknown-linux-gnu)
      bundles=("deb/${prefix}_amd64.deb" "appimage/${prefix}_amd64.AppImage")
      ;;
    *) fail "Unexpected desktop target: $1" ;;
  esac
}

check_worker() {
  node scripts/ci/check-plugin-host.cjs "$@"
}

# Exercise the installer payloads rather than the preparer's source staging
# directory, using the installed application layout for each platform.
verify_payload() (
  local target=$1 profile=$2
  local scratch arch app usr appimage host node
  case "$target" in
    x86_64-pc-windows-msvc)
      # Tauri does not retain a usable target/release resource tree after
      # bundling; verify the generated runtime and sidecar that the Windows
      # installer consumes directly.
      host="src-tauri/plugin-host-runtime/plugin-host.cjs"
      node="src-tauri/binaries/plugin-runtime-$target.exe"
      [[ -f "$host" && -f "$node" ]] || fail "Missing Windows plugin-host runtime or sidecar"
      check_worker "$node" "$host" x64
      ;;
    *-apple-darwin)
      arch=x64
      if [[ "$target" == aarch64-apple-darwin ]]; then arch=arm64; fi
      scratch=$(mktemp -d)
      trap 'rmdir -- "$scratch"' EXIT
      hdiutil attach -readonly -nobrowse -mountpoint "$scratch" "$profile/bundle/${bundles[0]}" >&2
      trap 'hdiutil detach "$scratch" >&2 && rmdir -- "$scratch"' EXIT
      app="$scratch/$product.app/Contents"
      check_worker "$app/MacOS/plugin-runtime" "$app/Resources/plugin-host/plugin-host.cjs" "$arch"
      ;;
    x86_64-unknown-linux-gnu)
      scratch=$(mktemp -d)
      trap 'rm -rf -- "$scratch"' EXIT

      dpkg-deb --extract "$profile/bundle/${bundles[0]}" "$scratch/deb"
      usr="$scratch/deb/usr"
      check_worker "$usr/bin/plugin-runtime" "$usr/lib/$product/plugin-host/plugin-host.cjs" x64

      # Extract without FUSE, or starting the GUI/AppRun.
      appimage="$PWD/$profile/bundle/${bundles[1]}"
      (cd -- "$scratch" && "$appimage" --appimage-extract >/dev/null)
      usr="$scratch/squashfs-root/usr"
      check_worker "$usr/bin/plugin-runtime" "$usr/lib/$product/plugin-host/plugin-host.cjs" x64
      ;;
  esac
)

stage() {
  local target=$1 destination=$2 profile="src-tauri/target/$1/release" bundle
  select_installers "$target"
  for bundle in "${bundles[@]}"; do
    require_installer "$profile/bundle/$bundle"
  done

  verify_payload "$target" "$profile"
  mkdir -- "$destination"
  for bundle in "${bundles[@]}"; do
    cp -- "$profile/bundle/$bundle" "$destination/"
  done
}

list_for_release() {
  local root=$1 target directory bundle path
  local directories=("$root"/*) installers=() entries
  [[ ${#directories[@]} == ${#targets[@]} ]] || fail "Expected one downloaded artifact directory for each desktop target"
  for target in "${targets[@]}"; do
    select_installers "$target"
    directory="$root/desktop-$target"
    [[ -d "$directory" && ! -L "$directory" ]] || fail "Missing artifact directory: $directory"
    entries=("$directory"/*)
    [[ ${#entries[@]} == ${#bundles[@]} ]] || fail "Wrong number of installers in $directory"
    for bundle in "${bundles[@]}"; do
      path="$directory/${bundle##*/}"
      require_installer "$path"
      installers+=("$path")
    done
  done
  printf '%s\n' "${installers[@]}"
}

case "${1:-}" in
  stage) stage "$2" "$3" ;;
  list) list_for_release "$2" ;;
  *) fail "Usage: $0 stage TARGET DESTINATION | list DOWNLOADED_ARTIFACT_DIRECTORY" ;;
esac
