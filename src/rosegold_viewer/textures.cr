require "base64"
require "json"
require "./pack_index"

module RosegoldViewer
  # Texture packs the browser downloads from jsDelivr when no `pack_directory` is set.
  # `Vanilla` is Minecraft's own art; `Ocd` overlays the "re-OCD pack v1.21.7" by disco and Sanhoshi.
  enum Textures
    Vanilla
    Ocd

    def key : String
      to_s.downcase
    end
  end

  module PackIndex
    def self.covers?(protocol : UInt32, textures : Textures) : Bool
      FILES.has_key?({protocol, textures.key})
    end

    def self.source_json(protocol : UInt32, textures : Textures) : String?
      return unless files = FILES[{protocol, textures.key}]?
      {
        source:   textures.key,
        protocol: protocol,
        base:     "#{BASE}/#{protocol}/#{textures.key}/",
        files:    files.transform_values { |hex| "sha256-#{Base64.strict_encode(hex.hexbytes)}" },
      }.to_json
    end
  end
end
