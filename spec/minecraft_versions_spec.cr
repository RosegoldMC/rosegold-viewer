require "./spec_helper"

describe "RosegoldViewer::MINECRAFT_VERSIONS" do
  it "rejects protocols outside the signed integer range" do
    RosegoldViewer.supports_protocol?(UInt32::MAX).should be_false
  end

  it "matches the browser's protocol list" do
    source = File.read(File.join(__DIR__, "../web/src/protocol.ts"))
    literal = source.match!(/minecraftVersions = \{([^}]*)\} as const/)[1]
    browser = literal.scan(/(\d+): "([^"]+)"/).to_h { |match| {match[1].to_i, match[2]} }
    browser.should eq RosegoldViewer::MINECRAFT_VERSIONS
  end

  it "has a state table and pinned packs for every protocol" do
    RosegoldViewer::MINECRAFT_VERSIONS.each do |protocol, release|
      table = JSON.parse(File.read(File.join(__DIR__, "../tools/states-#{release}.json")))
      table["protocol"].should eq protocol
      RosegoldViewer::Textures.each do |textures|
        RosegoldViewer::PackIndex.covers?(protocol.to_u32, textures).should be_true
      end
    end
  end
end
