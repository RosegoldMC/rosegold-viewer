---
title: Connecting from a phone
---

# Connecting from a phone

The bot hosts the viewer. A desktop browser doesn't have to stay open. The default URL uses loopback, so it works on the bot's machine only. Opening that same loopback address on a phone points the phone back at itself.

On a network you trust, the simplest option is plain HTTP on every interface. Pass `bind_address: "0.0.0.0"` (or one interface's IPv4 address) with a fixed `port:`, then open `http://<bot address>:<port>` on the phone. The host answers to IPv4 addresses, `localhost`, and `.local` names, not other DNS names. The pairing secret, lease, and game view cross the network unencrypted, and **Remember me** saves the secret for that address, so a different machine at the same address on another network could read it.

```crystal
viewer = RosegoldViewer::Host.new(bind_address: "0.0.0.0", port: 25580)
```

For an encrypted connection, configure HTTPS on the bot. Use a specific private bind address, a hostname the phone can resolve to the bot, and a certificate the phone already trusts for that hostname. Pass the same origin you will open in the browser, including the port if it isn't 443. The certificate chain and private key are PEM file paths.

```crystal
tls = RosegoldViewer::HTTPS.new(
  bind_address: ENV["VIEWER_BIND_ADDRESS"],
  origin: ENV["VIEWER_ORIGIN"],
  certificate_chain: ENV["VIEWER_CERTIFICATE_CHAIN"],
  private_key: ENV["VIEWER_PRIVATE_KEY"],
)
viewer = RosegoldViewer::Host.new(https: tls)
```

Bind the host to the bot and enable it as in the [mounting example](getting-started.html#3-mount-it-on-your-bot). Open the HTTPS URL on the phone and enter the separate pairing secret. Keep the private key on the host and keep pairing secrets out of URLs, logs, and recordings.

The phone's browser downloads textures from cdn.jsdelivr.net, so it needs internet access as well as a route to the bot. To keep it off the internet, pass a local `pack_directory`. Pack files under `/local-pack/` are served without the pairing secret to anyone who can reach the host, so only use a pack you're comfortable showing to everyone on that network.

If the page doesn't load, check the phone's network route, DNS, and certificate before debugging pairing. If it loads but offers no manual controls, check whether the script gave intervention permission. You don't need a public port forward or a hosted demo for either step.
