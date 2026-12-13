---
title: Watching and taking control
---

# Watching and taking control

Pairing is read-only. You can watch with the URL and secret your bot prints, and the script keeps running as if nobody were there. Taking control is a separate step that the script has to allow, and it only applies to the current session.

Open **View** to hide the HUD, recent chat, or tips while watching. This browser remembers those choices. The HUD comes back when you take control.

## Allow control

Set `permitted` when you bind the bot session. Leave it out and the viewer stays watch-only. In the [mounting example](getting-started.html#3-mount-it-on-your-bot), replace the `Rosegold::Bot.run` call and its block with:

```crystal
session = ->(bot : Rosegold::Bot) do
  viewer.bind(bot)
  bot.client.intervention.permitted = true
end
Rosegold::Bot.run("localhost", on_session: session) do |bot|
  bot.wait_ticks 1_200
end
```

## Take control

1. Pair, then choose **Intervene**.
2. On desktop, allow the browser to capture the mouse. If capture fails, choose **Play without mouse capture** and use the keyboard to look.
3. Wait for **Manual**. The script parks at its next `wait_tick` or `wait_ticks`. A long-running loop needs to reach one of those calls to hand off cleanly.

![Manual play with the movement stick at lower left, the hotbar in the middle, action buttons at lower right, and the pause and inventory icons at upper right.](media/lighthouse-touch.png)

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | W, A, S, D | Left stick |
| Look | Mouse, or H/L for yaw and J/K for pitch | Swipe the look area |
| Jump | Space | Jump |
| Sprint | Left Ctrl, R, or Q | Sprint |
| Sneak | Shift | Sneak |
| Hotbar | Number keys 1-9, or the mouse wheel while the pointer is captured | Tap a hotbar slot |
| Attack | U, or left click | Attack |
| Use | I, or right click | Use |
| Inventory | E | Inventory |
| Chat | T (or the Chat button) | Chat |
| Command | Open chat, then type `/` | `/` |
| Pause | Esc | Pause |

A few extras on the keyboard:

- Hold C while using H, J, K, or L for slow, precise turns.
- Left Shift with H or L rounds your heading to the nearest cardinal direction, then turns 90° left or right.
- Backspace toggles the ice road; an "Ice road active" note shows while it's on.

The mouse wheel selects the previous or next hotbar slot and wraps around, as in Minecraft. It only acts in play with the pointer captured, and not with Ctrl held or while in inventory, chat, or menus.

Touch controls appear during manual play. Chat opens a log and an input line, and the `/` button starts it with a slash for commands.

## Use the inventory

Press **E** or tap **Inventory**. On touch, tap a stack to pick it up and tap a slot to place it. Hold to pick up half or place one item.

![After holding the third hotbar slot, 8 red blocks remain there. The other 8 appear under Carried at the lower right.](media/lighthouse-inventory.png)

Tap the empty slot at the end of the hotbar to put the 8 carried blocks there.

On desktop:

- Click to pick up or place.
- Right-click to split or place one.
- Shift-click to quick move.
- Hover over a slot and press 1 through 9 to swap it with that hotbar slot.

The inventory dims while the viewer dispatches a click. When it brightens again, that doesn't mean the server confirmed the click: Minecraft can accept a prediction without sending a reply. Check the cursor and inventory before you hand back. A container that hasn't finished loading has its clicks turned off, so close it and open it again. You can't close the inventory while your last click is still being sent; wait a moment and try again.

## Hand control back

At a checkpoint, close the inventory, then open the pause menu with **Esc** (or **Pause** on touch) and choose **Resume script at checkpoint**.

- **Resume play** keeps you in control.
- **Resume script at checkpoint** hands the same bot connection back to the parked script, which continues where it stopped.
- **Hand back control** appears in the pause menu and inventory panel only when no checkpoint is pending or parked. It releases your controls and leaves what happens next to the script.
- **Restart script from the top** only appears for a `Bot.run` script. It asks you to confirm, discards the script's progress, and starts another run on a fresh connection. This is different from resuming.

If control ends with an unresolved inventory action (a click that was never confirmed, or an item still on the cursor), the parked script can receive `Rosegold::ManualControl::Cancelled`. Check `unresolved_inventory?` and reconcile the inventory rather than repeating the click blindly.
