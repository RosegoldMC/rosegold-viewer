require "./spec_helper"

describe RosegoldViewer::PackIndex do
  it "pins every viewer protocol and texture choice to the same files as a local pack" do
    files = ["atlas.json", "atlas.png", "entities.json", "entities.png"] + RosegoldViewer::Pack::GUI_NAMES.map { |name| "gui/#{name}.png" }
    RosegoldViewer::MINECRAFT_VERSIONS.each_key.map(&.to_u32).each do |protocol|
      RosegoldViewer.supports_protocol?(protocol).should be_true
      RosegoldViewer::Textures.each do |textures|
        RosegoldViewer::PackIndex.covers?(protocol, textures).should be_true
        hashes = RosegoldViewer::PackIndex::FILES[{protocol, textures.key}]
        hashes.keys.sort.should eq files.sort
        hashes.values.each(&.should(match(/\A[0-9a-f]{64}\z/)))
      end
    end
    RosegoldViewer::PackIndex::FILES.size.should eq RosegoldViewer::MINECRAFT_VERSIONS.size * RosegoldViewer::Textures.values.size
    RosegoldViewer::PackIndex::BASE.should eq "https://cdn.jsdelivr.net/gh/RosegoldMC/rosegold-viewer-packs@v4"
  end

  it "describes a CDN source with subresource integrity values" do
    json = JSON.parse(RosegoldViewer::PackIndex.source_json(777_u32, :ocd).not_nil!)
    json["source"].should eq "ocd"
    json["protocol"].should eq 777
    json["base"].should eq "https://cdn.jsdelivr.net/gh/RosegoldMC/rosegold-viewer-packs@v4/777/ocd/"
    hex = RosegoldViewer::PackIndex::FILES[{777_u32, "ocd"}]["atlas.png"]
    json["files"]["atlas.png"].should eq "sha256-#{Base64.strict_encode(hex.hexbytes)}"
    RosegoldViewer::PackIndex.source_json(776_u32, :vanilla).should be_nil
  end

  if manifest = ENV["ROSEGOLD_VIEWER_PACKS_MANIFEST"]?
    it "matches the packs repository manifest" do
      packs = JSON.parse(File.read(manifest))["packs"].as_h
      packs.size.should eq RosegoldViewer::PackIndex::FILES.size
      RosegoldViewer::PackIndex::FILES.each do |(protocol, pack), hashes|
        packs["#{protocol}/#{pack}"].as_h.transform_values(&.as_s).should eq hashes
      end
    end
  end
end
