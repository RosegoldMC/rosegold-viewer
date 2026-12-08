require "./minecraft_versions"

module RosegoldViewer
  def self.supports_protocol?(protocol : UInt32) : Bool
    MINECRAFT_VERSIONS.keys.any? { |supported| supported.to_u32 == protocol } && Rosegold::Client::SUPPORTED_PROTOCOLS.includes?(protocol)
  end

  def self.pack_matches?(protocol : UInt32, pack_protocol : Float64?) : Bool
    pack_protocol.nil? || pack_protocol == protocol
  end
end
