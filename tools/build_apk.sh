#!/usr/bin/env bash
# Rebuild every asset and export the Android APK locally.
#
# Requirements: python3 (numpy, pillow, scipy, fonttools), ffmpeg, Godot 4.7.2 on PATH as `godot`,
# Godot Android export templates, JDK 17 and an Android SDK with build-tools (apksigner)
# configured in Godot's editor settings.  Optional: `pip install bpy` to re-render the Blender props.
#
# Signing: export GODOT_ANDROID_KEYSTORE_RELEASE_PATH / _USER / _PASSWORD before running.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${RENDER_BLENDER:-0}" == "1" ]]; then
  python3 tools/blender/render_props.py tools/blender/renders tools/blender/blend
fi
python3 tools/art/ui.py
python3 tools/art/world.py
(cd tools/art && python3 overworld_tiles.py && python3 overworld_icons.py)   # global map data + art
python3 tools/gen_scenes.py
if [[ "${REBUILD_AUDIO:-0}" == "1" ]]; then
  python3 tools/audio/compose.py game
fi

godot --headless --path game --import || true
godot --headless --path game res://tools/build_overworld.tscn   # TileSet + scenes/world_map.tscn
godot --headless --path game --import || true
mkdir -p build
godot --headless --path game --export-release "Android" ../build/LanternaShinobi.apk
ls -la build/LanternaShinobi.apk
