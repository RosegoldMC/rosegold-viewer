require "./rosegold_viewer/minecraft_versions"

{% unless @top_level.has_constant?("Rosegold") %}
  {% raise "Require #{RosegoldViewer::MINECRAFT_VERSIONS.values.map { |release| "\"rosegold/#{release.id}\"" }.join(", ").id}, or \"rosegold\" before \"rosegold-viewer\"" %}
{% end %}

require "./rosegold_viewer/loopback_host"
require "./rosegold_viewer/feed"
require "./rosegold_viewer/pack"
require "./rosegold_viewer/host"

module RosegoldViewer
  # Binds a viewer to *bot* and returns it disabled; call `Host#enable` to start serving and hand
  # the returned pairing to the person who should open it. Call `Host#bind` again after each
  # reconnect that yields a new bot. *textures* is `:vanilla` or `:ocd`, downloaded by the browser
  # from cdn.jsdelivr.net; *pack_directory* serves a locally built pack instead.
  def self.mount(bot : Rosegold::Bot, *, textures : Textures = :vanilla, pack_directory : String? = nil, https : HTTPS? = nil,
                 lease_timeout : Time::Span = 15.seconds, port : Int32? = nil, secret : String? = nil, bind_address : String? = nil) : Host
    Host.new(lease_timeout, https: https, textures: textures, pack_directory: pack_directory, port: port, secret: secret,
      bind_address: bind_address).tap(&.bind(bot))
  end
end
