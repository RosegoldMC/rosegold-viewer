# Rosegold Viewer

**Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.**

Mount a textured web viewer on a running [Rosegold](https://github.com/RosegoldMC/rosegold.cr) bot. The bot can start headless. Open a browser later to see the terrain it loaded, its hotbar, and nearby entities. If the script permits it, take control from a keyboard or touchscreen and hand the same connection back to the script.

The viewer supports Minecraft Java 26.1 (protocol 775), 26.2 (protocol 776), 26.3 (protocol 777), and 26.4 (protocol 778).

## See it run

A script walks to a placement surface, places a cyan wool block, and hands control to an operator and back. The clip was recorded on a local vanilla server, in a desktop browser emulating a phone. It does not show a physical device or any public or shared control.

[![Poster for the demo: a phone-sized browser view with touch controls over a sand path, a cow and a cyan wool block, with a hotbar at the bottom.](docs/media/mobile-demo-poster.png)](docs/media/mobile-demo.mp4)

[Watch the video (MP4, 12 s)](docs/media/mobile-demo.mp4) · [Download the English captions (VTT)](docs/media/mobile-demo.vtt)

Captioned in English: the script walks up to the placement surface and places a cyan wool block. Intervene becomes available at the checkpoint, the script pauses and touch controls appear. The touch stick moves the bot and a swipe turns the camera. 11 cyan wool blocks remain. Pause shows Resume script, manual control ends and the script keeps walking. One cut skips the inventory loading screen.

![Desktop browser view of a flat world at night looking down a sand path toward a target block between two cyan blocks, with an Intervene button at the top and health, hunger and a hotbar at the bottom.](docs/media/desktop-observer.png)

The demo shows the previous interface. Open **View** while watching to hide the HUD, recent chat, or tips. The browser remembers your choices. The HUD comes back when you take control.

In the inventory, tap a stack and then tap where you want it. Hold a stack to pick up half, or hold a slot while carrying a stack to put down 1 item. On desktop, click to pick up or place, right-click to split or place 1, and Shift-click to quick move. Hover over a slot and press 1 through 9 to swap it with a hotbar slot.

## Not affiliated with Minecraft

**Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.**

The code and documentation here are MIT licensed. The gameplay imagery above and the textures the viewer downloads are Minecraft content that belongs to its owners and is not covered by that license. Minecraft textures © Mojang. The oCd option uses "re-OCD pack v1.21.7" by disco and Sanhoshi. See the [official Minecraft usage guidelines](https://www.minecraft.net/en-us/usage-guidelines).

## Mount it on a bot

Add the shard to your bot's `shard.yml`:

```yaml
dependencies:
  rosegold-viewer:
    github: RosegoldMC/rosegold-viewer
    version: ~> 0.9.0
```

After `shards install`, require Rosegold first (`rosegold/26.1`, `rosegold/26.2`, `rosegold/26.3`, `rosegold/26.4`, or `rosegold`). If you already have a `bot`, call `viewer = RosegoldViewer.mount(bot)` and then `viewer.enable` when you want to attach. For a reconnecting script, keep one host outside `Bot.run` and bind each new session to it:

```crystal
require "rosegold/26.4"
require "rosegold-viewer"

viewer = RosegoldViewer::Host.new
begin
  if STDOUT.tty? && (pairing = viewer.enable)
    puts "Viewer: #{pairing.url}"
    puts "Pairing secret: #{pairing.secret}"
  end

  Rosegold::Bot.run("localhost", on_session: ->(bot : Rosegold::Bot) { viewer.bind(bot) }) do |bot|
    # Your normal bot script goes here.
    bot.wait_ticks 1_200
  end
ensure
  viewer.disable
end
```

Open the URL and enter the separate secret. The host listens on loopback by default. The example skips the listener when stdout is redirected so the secret won't end up in a log. You can also call `viewer.enable` later in the script. A read-only browser can come and go without interrupting the bot.

For a URL that stays the same across restarts, pass a fixed `port:` to `Host.new` or `RosegoldViewer.mount`. If the port is taken, `enable` returns `nil`. With HTTPS, leave `port:` unset and configure the port in the origin. Pass `secret:` with the same 64-character lowercase hex value each time to keep the pairing secret; store it somewhere private. Without these options, the host picks a new loopback port and secret each time it starts.

To watch from another device on your network, pass `bind_address: "0.0.0.0"` (or one interface's IPv4 address) with a fixed `port:`. Open `http://<bot-machine-ip>:<port>`; the host also answers to `localhost` and `.local` names, but not other DNS names. This is plain HTTP, so the pairing secret and the game view cross the network unencrypted, and anyone with the secret can control the bot when the script allows it. Use it only on a network you trust, or use HTTPS.

Check **Remember this pairing** when pairing to save the secret in this browser and pair automatically the next time you open the same URL. To forget the secret, close the viewer tab and clear the viewer URL's site data in your browser settings. Opening or reloading a remembered tab takes over the viewer from any other tab and ends manual control there. Only use it on a browser you trust, and don't serve other local web apps on the viewer's port.

### Using rosegold-civmc

Scripts on the [rosegold-civmc](https://github.com/RosegoldMC/civmc.cr) facade don't mount the viewer themselves. Use `require "rosegold-civmc/viewer"` and call `bot.start_viewer(port: nil, textures: :vanilla)`; both arguments are optional. It returns the URL, or `nil` if the listener didn't start. After a successful start, starting again raises until you call `bot.stop_viewer`. It prints the URL and a generated pairing secret only when `ROSEGOLD_VIEWER_SECRET` is unset and stdout is a terminal. Otherwise nothing is printed: the operator, not the script, sets `ROSEGOLD_VIEWER_SECRET` to 64 lowercase hex characters beforehand and pairs with it at the returned URL. See the facade's [browser viewer](https://github.com/RosegoldMC/civmc.cr#browser-viewer) section. The viewer there is loopback-only and read-only, so mounting, `Host#bind`, `pack_directory`, manual controls and the HTTPS setup don't apply.

## Where the textures come from

The viewer is textured out of the box. The browser downloads the pack for the bot's Minecraft version from [rosegold-viewer-packs](https://github.com/RosegoldMC/rosegold-viewer-packs) on jsDelivr, checks every file against a SHA-256 hash pinned in this shard, and keeps it in its cache for later visits. Nothing is downloaded by the bot, and nothing is embedded in the binary.

Pick the art with `textures:`. `:vanilla` (the default) is Minecraft's own textures; `:ocd` is the "re-OCD pack v1.21.7" by disco and Sanhoshi layered over them:

```crystal
viewer = RosegoldViewer::Host.new(textures: :ocd)
```

Texture loading failures appear at the top of the game view. If the renderer can't use the terrain atlas, blocks draw in flat colors. Missing entity or GUI textures only affect their own art.

### Offline: a local pack

To skip the CDN, build a pack from your own Minecraft Java client JAR and point `pack_directory` at it. The host then serves that pack itself and the browser makes no CDN requests. You can layer a resource-pack ZIP over the client textures. After `shards install` and [installing the pack builder prerequisites](tools/README.md#build-a-local-viewer-pack), run this from your bot project:

```sh
crystal run lib/rosegold-viewer/tools/build-pack.cr -- /path/to/26.4.jar ./viewer-pack \
  --resource-pack /path/to/resource-pack.zip
export VIEWER_PACK="$PWD/viewer-pack"
```

Then pass `pack_directory: ENV["VIEWER_PACK"]?` to `Host.new` or `RosegoldViewer.mount`. `pack_directory` points to the **prepared textures**, not a ZIP file. Leave off `--resource-pack` to use textures from the client JAR alone. Choose a new output directory; the importer won't overwrite an existing pack. A local pack must match the bot's Minecraft version.

Node isn't needed on the bot: the browser app is compiled into the Crystal binary.

## Archived captures

You could watch the bot in a textured world before you could take control of it. The [solid-color handoff captures](docs/history/early-prototype/index.md) show a separate build used to test desktop and touch controls.
