---
title: How the viewer works
---

# How the viewer works

The browser doesn't log into Minecraft. Your Crystal bot holds the game connection, and the viewer mounts on that bot. You can run the script without a browser, or enable the host later when something is worth watching.

## From a server update to a frame

Rosegold receives the server's packets and updates the bot's world. The shard's feed reads that state and sends terrain, entity and HUD updates to a paired browser. The TypeScript frontend uses bounded HTTP polling: `/session` pairs the browser and `/next` requests the next batch. No relay service or WebSocket server is required.

The browser builds geometry and draws it directly with WebGL 2. The terrain atlas supplies block faces and item icons. Separate entity textures and GUI sprites supply the animals and inventory UI. The browser fetches them from one pack source and no client JAR or resource-pack ZIP needs to be uploaded. The renderer supports selected block and entity models, not every feature of a vanilla client or every custom resource pack.

## Where packs come from

Once the feed reports the bot's protocol, the browser asks the host for `/pack.json?protocol=<n>`. Without a `pack_directory`, the answer names the chosen pack (`vanilla` or `ocd`) in [rosegold-viewer-packs](https://github.com/RosegoldMC/rosegold-viewer-packs) at the tag pinned in `PackIndex::BASE` on jsDelivr, with the SHA-256 of every file. The browser fetches each file with subresource integrity, no credentials, no referrer, and no redirects, so a changed byte is rejected before it's decoded. The tag is immutable, so jsDelivr serves the files with long-lived cache headers and a reload comes from the browser cache. GUI sprites become blob URLs only after they pass that check.

With a `pack_directory`, `/pack.json` points at `/local-pack/` and the host serves that directory instead. The page's content security policy allows connections to cdn.jsdelivr.net and images from blob URLs; player skins are always served by the host.

`src/rosegold_viewer/pack_index.cr` holds the pinned hashes. It's generated from the packs repo's `manifest.json`:

```sh
crystal run tools/pack-index.cr -- /path/to/rosegold-viewer-packs/manifest.json v4
```

Add `--check` to fail instead of writing when the file is stale. A rebuilt pack gets a new tag in the packs repo, then a regenerated index here.

Minecraft textures © Mojang. The oCd packs overlay "re-OCD pack v1.21.7" by disco and Sanhoshi on the vanilla textures.

## Showing what the script intends to do

`viewer.draw_path("route", points)` draws the route supplied by your script. Reuse the name to replace it, pass one point for a marker, or call `viewer.clear_path("route")` to remove it. Drawing a route doesn't move the bot. The host accepts up to eight named paths and 128 points total.

`viewer.draw_ghosts(blocks)` shows a build plan as translucent ghost blocks. Pass pairs of a block position and a block state, such as `{Rosegold::Vec3i.new(0, 64, 0), "oak_stairs[facing=north,half=bottom]"}`, or a hash of them. To place a plan elsewhere, pass `origin:` with pairs whose state is any value whose `to_s` is a block state, or with a schematic-like object whose `each_block` yields `|position, state|`. The `minecraft:` prefix is optional. Give every property for an exact match: an omitted one is `false` for a boolean and the first listed value otherwise. Air removes a cell. Each call replaces the earlier ghosts, and `viewer.clear_ghosts` removes them. The call returns how many entries it skipped for an unknown block state, or `nil`, changing nothing, when the bot isn't in a world yet or the plan covers more than 32,768 blocks or 512 chunk sections. Ghosts are cleared on respawn, reconnect, and world change, like paths.

The browser draws real block models for ghosts with a pale blue tint. A ghost disappears once its cell holds exactly that block state. While a different block occupies the cell, that block is tinted red instead. Outside the loaded terrain around the bot, every ghost is drawn as unbuilt. Ghosts are display-only: nothing about them reaches the server or the bot script. The host sends them only when they change: removed chunk sections first, then changed ones ordered by distance from the bot when the plan changes, sharing updates with terrain so neither stalls the other.

For a known player, `viewer.set_player_skin(uuid, path, slim: true)` registers a local skin PNG. The host does not fetch a skin URL or look up a player account. Use a local file you're allowed to share with the people who can pair with your viewer.

## From a touch to a bot action

Pairing gives the browser a view, not permission to move. When the script permits intervention and the operator takes control, keyboard or touch input goes back through the host to Rosegold's native controls. The bot remains the player on the server. **Resume script** hands control back at the script's checkpoint; it doesn't log in a replacement bot.

## Build and runtime

Crystal and Shards build the host into the bot. Node and npm are frontend contributor tools: they compile TypeScript and rebuild the HTML, CSS, and JavaScript in `web/dist/`. The Crystal compiler embeds those three files, so changing frontend source requires rebuilding the bundle and then the bot. Building a local texture pack is a separate step; changing packs does not require rebuilding the JavaScript.
