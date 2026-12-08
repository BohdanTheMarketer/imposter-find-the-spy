#!/usr/bin/env bash
# Copies seasonal art into ImposterGame/Resources/Assets.xcassets/Seasonal as image sets the app
# picks up while the event is active (`SeasonalEvent.seasonalImage`, `CategoryIconLoader`).
#
#   scripts/import_seasonal_assets.sh <skin-dir> <suffix> <pack-icon-name>
#   scripts/import_seasonal_assets.sh ~/Imposter/christmas-2026-skin xmas category_christmas
#
# Expected files (missing ones are skipped, the app then shows the regular art):
#   01_pack_icon/output/<pack-icon-name>.png        -> <pack-icon-name>
#   02_logo/output/logo@3x.png (+ @2x, @1x optional) -> BrandLogo_<suffix>
#   03_corner_decor/output/corner_garland@3x.png     -> corner_garland_<suffix>
#   04_avatars/output/player_N.png, small_player_N.png -> player_N_<suffix>, small_player_N_<suffix>
# Re-running replaces the image sets. Remove the Seasonal folder's sets when the event ends.
set -euo pipefail

SKIN="${1:?skin dir}"
SUFFIX="${2:?suffix, e.g. xmas}"
PACK_ICON="${3:?pack icon asset name, e.g. category_christmas}"

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CATALOG="${ROOT}/ImposterGame/Resources/Assets.xcassets/Seasonal"
mkdir -p "$CATALOG"
cat > "${CATALOG}/Contents.json" <<'JSON'
{
  "info" : {
    "author" : "xcode",
    "version" : 1
  }
}
JSON

imported=0

# make_set <set-name> <scale>=<file> ...  (scale is 1x, 2x or 3x)
make_set() {
  local name="$1"; shift
  local dir="${CATALOG}/${name}.imageset"
  rm -rf "$dir"; mkdir -p "$dir"
  local entries=()
  for pair in "$@"; do
    local scale="${pair%%=*}" src="${pair#*=}"
    local file="${name}@${scale}.png"
    cp "$src" "${dir}/${file}"
    entries+=("{\"filename\":\"${file}\",\"idiom\":\"universal\",\"scale\":\"${scale}\"}")
  done
  local joined; joined="$(IFS=,; echo "${entries[*]}")"
  python3 -c "import json,sys; print(json.dumps({'images':json.loads(sys.argv[1]),'info':{'author':'xcode','version':1}},indent=2))" "[${joined}]" > "${dir}/Contents.json"
  echo "  + ${name}"
  imported=$((imported + 1))
}

# resized <src> <width-px> <out>: proportional downscale with sips.
resized() {
  sips -Z "$2" "$1" --out "$3" >/dev/null
  echo "$3"
}

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Importing from ${SKIN} (suffix: ${SUFFIX})"

icon="${SKIN}/01_pack_icon/output/${PACK_ICON}.png"
if [[ -f "$icon" ]]; then make_set "$PACK_ICON" "3x=${icon}"; else echo "  - skip pack icon (${icon})"; fi

logo3="${SKIN}/02_logo/output/logo@3x.png"
if [[ -f "$logo3" ]]; then
  logo2="${SKIN}/02_logo/output/logo@2x.png"; [[ -f "$logo2" ]] || logo2="$(resized "$logo3" 512 "${TMP}/logo2.png")"
  logo1="${SKIN}/02_logo/output/logo@1x.png"; [[ -f "$logo1" ]] || logo1="$(resized "$logo3" 256 "${TMP}/logo1.png")"
  make_set "BrandLogo_${SUFFIX}" "1x=${logo1}" "2x=${logo2}" "3x=${logo3}"
else
  echo "  - skip logo (${logo3})"
fi

garland="${SKIN}/03_corner_decor/output/corner_garland@3x.png"
if [[ -f "$garland" ]]; then
  garland2="$(resized "$garland" 240 "${TMP}/garland2.png")"
  make_set "corner_garland_${SUFFIX}" "2x=${garland2}" "3x=${garland}"
else
  echo "  - skip corner decor (${garland})"
fi

for n in $(seq 1 12); do
  for base in "player_${n}" "small_player_${n}"; do
    src="${SKIN}/04_avatars/output/${base}.png"
    # Same scale as the bundled originals (loaded at 1x from PlayerAvatars).
    if [[ -f "$src" ]]; then make_set "${base}_${SUFFIX}" "1x=${src}"; fi
  done
done

echo "Done: ${imported} image sets in ${CATALOG}"
