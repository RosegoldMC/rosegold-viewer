---
title: Getting started
description: Add Rosegold Viewer 0.9.0 to a Crystal bot, pick its textures, and open the viewer in a browser.
---

# Getting started

You need Crystal 1.17 or newer and a Rosegold bot for Minecraft Java 26.1, 26.2, 26.3, or 26.4. The viewer runs inside the bot process, so there's nothing else to deploy.

## 1. Add the shard

In your bot's `shard.yml`:

```yaml
dependencies:
  rosegold-viewer:
    github: RosegoldMC/rosegold-viewer
    version: ~> 0.9.0
```

Run `shards install`, then recompile your bot after adding the viewer. The browser app is embedded in the executable, so you'll need to recompile after an upgrade, too. You don't need Node on the bot machine.

## 2. Pick the textures

By default the browser downloads vanilla Minecraft textures for the bot's version from cdn.jsdelivr.net and checks each file against a hash pinned in the shard. Pass `textures: :ocd` to `Host.new` or `RosegoldViewer.mount` for the "re-OCD pack v1.21.7" by disco and Sanhoshi instead. Minecraft textures © Mojang.

If the browser can't reach the CDN, build a local pack from your own client JAR. Use a Minecraft Java 26.1.x (26.1 through 26.1.2), 26.2, 26.3, or 26.4 JAR from the launcher's `versions` folder, such as `versions/26.4/26.4.jar`. It has to match the bot's connection version.

```sh
crystal run lib/rosegold-viewer/tools/build-pack.cr -- /path/to/26.4.jar ./viewer-pack
export VIEWER_PACK="$PWD/viewer-pack"
```

- To override textures with a resource pack, add `--resource-pack /path/to/resource-pack.zip`.
- Choose a new output directory, because the builder won't overwrite an existing pack.
- `VIEWER_PACK` must point at that directory, not at a ZIP file.
- The builder needs `pkg-config` and libpng development files (`libpng-dev` on Debian or Ubuntu, `libpng` with Homebrew). See the [pack builder notes](https://github.com/RosegoldMC/rosegold-viewer/blob/main/tools/README.md#build-a-local-viewer-pack) for what it converts and what falls back.

Pass `pack_directory: ENV["VIEWER_PACK"]?` to serve the local pack from the host; the browser then makes no CDN requests. If no textures load, the viewer still runs in flat colors and a status message over the game view says why.

## 3. Mount it on your bot

Require Rosegold first, then the shard. Use `require "rosegold/26.4"` (or 26.1, 26.2, 26.3) for one version, or `require "rosegold"` for every version Rosegold supports.

```crystal
require "rosegold/26.4"
require "rosegold-viewer"

viewer = RosegoldViewer::Host.new(pack_directory: ENV["VIEWER_PACK"]?)
begin
  if STDOUT.tty? && (pairing = viewer.enable)
    puts "Viewer: #{pairing.url}"
    puts "Pairing secret: #{pairing.secret}"
  end

  Rosegold::Bot.run("localhost", on_session: ->(bot : Rosegold::Bot) { viewer.bind(bot) }) do |bot|
    bot.wait_ticks 1_200
  end
ensure
  viewer.disable
end
```

Keep one host outside `Bot.run` and bind each new session to it, so the viewer survives reconnects. If you already have a single `bot`, `RosegoldViewer.mount(bot)` returns a bound host that you start with `viewer.enable`.

The example prints the pairing details only on an interactive terminal, so the secret doesn't end up in a log. `enable` returns `nil` if the listener can't start, and you can call it later in the script instead. The host listens on loopback by default; see [Connecting from a phone](private-access.html) for trusted LAN and HTTPS options.

`examples/minimal_bot.cr` in the repository is a runnable version of this page (pass `-- --intervene` to allow takeover).

## 4. Open it

Open the printed URL and enter the separate pairing secret. Pairing starts read-only, and a browser can come and go without interrupting the bot.

To try the [lighthouse demo](index.html#demo) controls on your own bot, [allow intervention](controls.html#allow-control) when you bind each session. Choose **Intervene** to take over. When you're done, choose **Pause** and **Resume script at checkpoint** to keep the same connection.

## Using rosegold-civmc

On the [rosegold-civmc](https://github.com/RosegoldMC/civmc.cr) facade, skip step 3. Use `require "rosegold-civmc/viewer"` and call `bot.start_viewer(port: nil, textures: :vanilla)` (both arguments are optional), which returns the URL or `nil` if the listener didn't start. After a successful start, starting again raises until you call `bot.stop_viewer`.

It prints the URL and a generated pairing secret only when `ROSEGOLD_VIEWER_SECRET` is unset and stdout is a terminal. Otherwise nothing is printed: the operator, not the script, sets `ROSEGOLD_VIEWER_SECRET` to 64 lowercase hex characters beforehand and pairs with it at the returned URL. See the facade's [browser viewer](https://github.com/RosegoldMC/civmc.cr#browser-viewer) section. That viewer is loopback-only and read-only: mounting, `Host#bind`, `pack_directory`, manual controls and private HTTPS don't apply.
