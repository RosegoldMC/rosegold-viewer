---
title: Rosegold Viewer
video: /media/lighthouse.mp4
---

# Rosegold Viewer

Watch your [Rosegold bot](https://github.com/RosegoldMC/rosegold.cr) from a browser. The viewer runs inside the bot, so you can close the tab and come back later without disconnecting it from Minecraft.

<figure id="demo">
  <video controls muted playsinline preload="metadata" width="854" height="480" poster="media/lighthouse.png" aria-label="Taking control and resuming a Rosegold script" aria-describedby="demo-caption">
    <source src="media/lighthouse.mp4" type="video/mp4">
    <track kind="captions" src="media/lighthouse.vtt" srclang="en" label="English" default>
  </video>
  <figcaption id="demo-caption">The script builds the first lamp. The operator takes over with touch controls to build the second, then hands the bot back. The script walks to the last post and finishes the job.</figcaption>
</figure>

[Download the video (20 seconds)](media/lighthouse.mp4) · [English captions](media/lighthouse.vtt) · [Looping GIF](media/lighthouse.gif)

## Try it with your bot

[Add the shard and start the viewer](getting-started.html). Open the URL your bot prints and enter the separate pairing secret. By default that URL works only on the bot's machine. To watch from another device, [set up phone access](private-access.html).

Pairing starts read-only. Open **View** to hide the HUD, recent chat, or tips. Your browser remembers those choices.

## Build a lamp with touch controls

1. If your script [allows control](controls.html#allow-control), tap **Intervene** and wait for **Manual**.
2. Push the left stick forward to walk to the next post. Let go to stop.
3. Swipe on the right side of the screen until the crosshair rests on top of the post. Tap the gold block in the hotbar, then tap **Use** to place it.
4. To split a stack, open **Inventory**. Hold the 16 red blocks to pick up 8, then tap the empty slot at the end of the hotbar.
5. Close the inventory and open **Pause**. Choose **Resume script at checkpoint**. **Resume play** would keep you in control instead.

See [all controls](controls.html) for keyboard shortcuts and what to do if a container hasn't finished loading.

## About the recording

The demo uses Rosegold Viewer 0.9.0 in a separate bot on a local Minecraft Java 26.3 Survival server. The lighthouse scene and its pixel art were made for this recording. We used a desktop browser with touch emulation. We added the **BOT** and **TOUCH** labels and gesture trails in the recording and edited the timing. The viewer normally loads vanilla textures. [How the viewer works](architecture.html) explains where they come from.

<p class="media-note">The MIT license covers the code and documentation, not third-party game content or textures. See the <a href="https://www.minecraft.net/en-us/usage-guidelines">Minecraft usage guidelines</a>.</p>
