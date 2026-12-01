# Build a local viewer pack

The viewer downloads vanilla or oCd textures from jsDelivr by default. Build a local pack when the browser can't reach the CDN, or to use your own resource pack.

You'll need Crystal, libpng development files, and a Minecraft Java 26.1, 26.1.1 or 26.1.2 (protocol 775) or 26.3 (protocol 777) client JAR. Use the version your bot connects with. Look for `versions/26.1.2/26.1.2.jar` (or the 26.1 or 26.1.1 equivalent) or `versions/26.3/26.3.jar` in your launcher's game folder. The server JAR doesn't have the textures. The builder reads the JAR as a ZIP and doesn't run Java or contact any servers.

Install `pkg-config` and `libpng-dev` on Debian or Ubuntu, or `pkg-config` and `libpng` with Homebrew on macOS. These are for the pack builder, not the viewer host. From a bot project that has this shard installed, run:

```sh
crystal run lib/rosegold-viewer/tools/build-pack.cr -- /path/to/versions/26.3/26.3.jar /path/to/new-pack
```

From this shard's own checkout, use `tools/build-pack.cr` instead.

To layer a resource pack over the vanilla art, add `--resource-pack /path/to/pack.zip`. The ZIP should contain `assets/minecraft/` at its root. Some older packs work; if `pack.mcmeta` declares a different resource format, expect a warning and check the result. Pack overlays and filters aren't supported. Missing or incompatible sprites can fall back to vanilla. Unsafe archive paths, oversized members, and malformed pack metadata stop the build.

Point the viewer's `pack_directory` at the output directory. It contains `atlas.json`, `atlas.png`, `entities.json`, `entities.png`, and `gui/*.png`. Choose a new directory whose parent exists and is on a local filesystem that supports hard links. Keep it out of git, just like the input JAR and ZIP. Packs built before the baked block format are rejected by the viewer with a rebuild message; run the builder again.

## What gets built

- Terrain: every block state, baked from its blockstate (variants or multipart, first weighted alternative) and model files: element rotation, UVs, face rotation, UV lock, cullfaces, tint and shade. Each face keeps its own opaque, cutout or translucent layer. Tints use a fixed plains biome, plus redstone power and stem age. Water and lava, breaking overlays and single chests (an approximation from the chest sprite) are handled separately. If an overlay model or its textures don't resolve, that state keeps its client JAR model. Block entities without model geometry (banners, shulker boxes, skulls, double chests, and signs and beds on 26.1) still draw as flat colored cubes. The builder prints how many states it baked and why the rest fell back.
- Items: flat sprites from item models, and inventory views rendered from block models (a fence's inventory model, for example). Item conditions and composite models use their fallback or first model. The atlas holds up to 64x64 tiles; the builder prints coverage and omission counts.
- Entities: temperate cow, pig and chicken, sheep and its wool layers, plains villager without profession layers, and the default wide and slim player skins. These use the original UV layout and image sizes. Custom player skins aren't read from a resource pack.
- GUI: HUD icons and backgrounds for the supported inventories. Container textures are cropped to the menu size and stitched for different chest sizes.

This doesn't implement the full Minecraft resource-pack renderer. There's no biome blending, ambient occlusion, block light or waterlogged water, and modded namespaces and arbitrary entity models aren't converted. Animated block textures use their first frame. Translucent faces are sorted by section only, so overlapping glass inside one section can blend in the wrong order. The breaking crack only draws on whole opaque cubes. Input archives are bounded and never extracted. Images are checked before decoding and re-encoded without input metadata.

## Tests

```sh
crystal spec tools/spec
```

The tests generate their own images and ZIPs. They don't need a Minecraft installation or a resource pack.

`states-26.1.json` and `states-26.3.json` record protocol state IDs, property order, and opaque/invisible flags. They contain no model selections or texture bindings. The builder writes those to your local `atlas.json` with the geometry it reads from your JAR and optional ZIP. The shard does not embed models or artwork. By default, the browser downloads them from the packs repository through jsDelivr. Only serve a generated pack where you have permission to share its contents.

## Pack index

`pack-index.cr` regenerates `src/rosegold_viewer/pack_index.cr`, the CDN hashes the viewer pins, from the `manifest.json` of [rosegold-viewer-packs](https://github.com/RosegoldMC/rosegold-viewer-packs):

```sh
crystal run tools/pack-index.cr -- /path/to/rosegold-viewer-packs/manifest.json v3
crystal run tools/pack-index.cr -- /path/to/rosegold-viewer-packs/manifest.json v3 --check
ROSEGOLD_VIEWER_PACKS_MANIFEST=/path/to/rosegold-viewer-packs/manifest.json crystal spec spec/pack_index_spec.cr
```

Use the manifest from the tag you're pinning. The numeric version in the manifest must match the tag (`3` for `v3`). The first command writes the index, `--check` fails if the pinned tag or hashes differ, and the spec compares the pinned hashes with the manifest.
