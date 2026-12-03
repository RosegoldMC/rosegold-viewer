# Build a local viewer pack

The viewer downloads vanilla or oCd textures from jsDelivr by default. Build a local pack when the browser can't reach the CDN, or to use your own resource pack.

You'll need Crystal, libpng development files, and a Minecraft Java 26.1, 26.1.1 or 26.1.2 (protocol 775) or 26.3 (protocol 777) client JAR. Use the version your bot connects with. Look for `versions/26.1.2/26.1.2.jar` (or the 26.1 or 26.1.1 equivalent) or `versions/26.3/26.3.jar` in your launcher's game folder. The server JAR doesn't have the textures. The builder reads the JAR as a ZIP and doesn't run Java or contact any servers.

Install `pkg-config` and `libpng-dev` on Debian or Ubuntu, or `pkg-config` and `libpng` with Homebrew on macOS. These are for the pack builder, not the viewer host. From a bot project that has this shard installed, run:

```sh
crystal run lib/rosegold-viewer/tools/build-pack.cr -- /path/to/versions/26.3/26.3.jar /path/to/new-pack
```

From this shard's own checkout, use `tools/build-pack.cr` instead.

To layer a resource pack over the vanilla art, add `--resource-pack /path/to/pack.zip`. The ZIP should contain `assets/minecraft/` at its root. Some older packs work; if `pack.mcmeta` declares a different resource format, expect a warning and check the result. Pack overlays and filters aren't supported. Missing or incompatible sprites can fall back to vanilla. Unsafe archive paths, oversized members, and malformed pack metadata stop the build.

Point the viewer's `pack_directory` at the output directory. It contains `atlas.json`, `atlas.png`, `entities.json`, `entities.png`, and `gui/*.png`. Choose a new directory whose parent exists and is on a local filesystem that supports hard links. Keep it out of git, just like the input JAR and ZIP. Regenerate older packs to restore the scene shapes; unrelated textures still work.

## What gets built

- Terrain: the builder uses resource-pack textures when they fit the model, then tries vanilla. For blocks the viewer can't render with its built-in shapes or cube resolver, it uses meshes from blockstate and model files. Compatible resource-pack meshes replace vanilla baselines within the overlay mesh budget; otherwise the vanilla mesh stays. Weighted models use a representative alternative. Blocks with their own renderer (like chests and banners) get static shapes and cropped textures.
- Items: flat sprites from item models or previews from terrain textures. The builder tries the client JAR model when an overlay item model can't be used. An item gets one representative icon, so a compass won't point anywhere and a shield won't show its banner pattern. The builder prints block-state and item coverage and reports when icons don't fit.
- Entities: temperate cow, pig and chicken, sheep and its wool layers, plains villager without profession layers, and the default wide and slim player skins. These use the original UV layout and image sizes. Custom player skins aren't read from a resource pack.
- GUI: HUD icons and backgrounds for the supported inventories. Container textures are cropped to the menu size and stitched for different chest sizes.

This doesn't implement the full Minecraft renderer. Static previews don't include sign text, banner patterns, chest opening, or other block-entity data. Most non-liquid animations use one frame. Modded namespaces and arbitrary entity models aren't converted. If a custom pack still leaves a block without a usable model, the viewer uses its untextured fallback. Input archives are bounded and never extracted. Images are checked before decoding and re-encoded without input metadata.

## Tests

```sh
crystal spec tools/spec
```

The tests generate their own images and ZIPs. They don't need a Minecraft installation or a resource pack.

`states-26.1.json` and `states-26.3.json` record protocol state IDs, property order, and opaque/invisible flags. They contain no model selections or texture bindings. The builder writes those to your local `atlas.json` with the geometry it reads from your JAR and optional ZIP. The shard does not embed models or artwork. By default, the browser downloads them from the packs repository through jsDelivr. Only serve a generated pack where you have permission to share its contents.

## Pack index

`pack-index.cr` regenerates `src/rosegold_viewer/pack_index.cr`, the CDN hashes the viewer pins, from the `manifest.json` of [rosegold-viewer-packs](https://github.com/RosegoldMC/rosegold-viewer-packs):

```sh
crystal run tools/pack-index.cr -- /path/to/rosegold-viewer-packs/manifest.json v1
crystal run tools/pack-index.cr -- /path/to/rosegold-viewer-packs/manifest.json v1 --check
ROSEGOLD_VIEWER_PACKS_MANIFEST=/path/to/rosegold-viewer-packs/manifest.json crystal spec spec/pack_index_spec.cr
```

Use the manifest from the tag you're pinning. The numeric version in the manifest must match the tag (`1` for `v1`). The first command writes the index, `--check` fails if the pinned tag or hashes differ, and the spec compares the pinned hashes with the manifest.
