# Rosegold Viewer

**Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.**

Watch your [Rosegold](https://github.com/RosegoldMC/rosegold.cr) bot from a browser. If your script allows it, take over from your phone or keyboard, then let the script pick up where it left off on the same connection.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/lighthouse.png">
  <img src="docs/media/lighthouse.gif" width="854" height="480" alt="The bot looks across a pier toward a lighthouse. The operator taps Intervene, splits 16 red blocks into two stacks of 8, and resumes the script. The bot starts looking around again.">
</picture>

[Watch with captions (13 seconds)](https://rosegoldmc.github.io/rosegold-viewer/#demo) · [Get started](https://rosegoldmc.github.io/rosegold-viewer/getting-started.html) · [Phone access](https://rosegoldmc.github.io/rosegold-viewer/private-access.html) · [Controls](https://rosegoldmc.github.io/rosegold-viewer/controls.html)

The viewer compiles into your bot. Start it headless and open the browser whenever you want. Pairing starts read-only. In the demo, **Intervene** pauses the script at a checkpoint. Hold a stack to pick up half, tap the last hotbar slot, then choose **Pause** and **Resume script at checkpoint**.

Recorded with Rosegold Viewer 0.9.0 on a local Survival server using an original texture pack and emulated touch input. The circles mark taps and holds. The clip is edited for timing.

Supports Minecraft Java 26.1 (protocol 775), 26.2 (776), 26.3 (777), and 26.4 (778).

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

The viewer is textured out of the box. The browser downloads the pack for the bot's Minecraft version from [rosegold-viewer-packs](https://github.com/RosegoldMC/rosegold-viewer-packs) on jsDelivr, checks every file against a SHA-256 hash pinned in this shard, and keeps it in its cache for later visits. The browser app is embedded in the bot binary, but the textures aren't. You don't need Node to run the bot.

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

## Credits

The MIT license covers the code and documentation, not third-party game content or downloaded textures. Minecraft textures © Mojang. The oCd option uses "re-OCD pack v1.21.7" by disco and Sanhoshi. See the [official Minecraft usage guidelines](https://www.minecraft.net/en-us/usage-guidelines).

## Archived captures

You could watch the bot in a textured world before you could take control of it. The [solid-color handoff captures](docs/history/early-prototype/index.md) show a separate build used to test desktop and touch controls.
