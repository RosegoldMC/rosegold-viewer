require "./pack_assets_spec"
require "../item_models"

private def item_sources(dir : String, files : Hash(String, String))
  entries = files.map { |path, text| {PackBuilder::ASSETS + path + ".json", text.to_slice} }
  PackBuilder::ItemModels::Sources.new(PackBuilder::Layers.new(PackBuilder::Archive.new(jar(dir, entries))))
end

describe PackBuilder::ItemModels::Sources do
  it "finds a representative dynamic branch through select, range, condition and composite nodes" do
    scratch do |dir|
      sources = item_sources(dir, {
        "items/clock"          => %({"model":{"type":"minecraft:select","cases":[{"model":{"type":"minecraft:range_dispatch","entries":[{"model":{"type":"minecraft:condition","on_false":{"type":"minecraft:composite","models":[{"type":"minecraft:empty"},{"type":"minecraft:model","model":"minecraft:item/clock_00"}]}}}]}}]}}),
        "models/item/clock_00" => %({"parent":"minecraft:item/generated","textures":{"layer0":"minecraft:item/clock_00"}}),
      })
      sources.textures("clock").should eq ["item/clock_00"]
    end
  end

  it "prefers fallback and false branches before dynamic alternatives" do
    scratch do |dir|
      sources = item_sources(dir, {
        "items/compass"          => %({"model":{"type":"select","fallback":{"type":"condition","on_false":{"type":"model","model":"item/compass_00"},"on_true":{"type":"model","model":"item/missing"}},"cases":[{"model":{"type":"model","model":"item/missing"}}]}}),
        "models/item/compass_00" => %({"parent":"item/generated","textures":{"layer0":"item/compass_00"}}),
      })
      sources.textures("compass").should eq ["item/compass_00"]
    end
  end

  it "inherits block textures and resolves aliases with child overrides" do
    scratch do |dir|
      sources = item_sources(dir, {
        "items/stone_brick_wall"                  => %({"model":{"type":"model","model":"block/stone_brick_wall_inventory"}}),
        "models/block/stone_brick_wall_inventory" => %({"parent":"block/wall_inventory","textures":{"wall":"block/stone_bricks"}}),
        "models/block/wall_inventory"             => %({"textures":{"particle":"#wall","wall":"block/cobblestone"},"elements":[]}),
      })
      sources.textures("stone_brick_wall").should eq ["block/stone_bricks"]
    end
  end

  it "keeps ordered generated layers and resolves texture aliases" do
    scratch do |dir|
      sources = item_sources(dir, {
        "items/leather_helmet"       => %({"model":{"type":"model","model":"item/leather_helmet"}}),
        "models/item/leather_helmet" => %({"parent":"item/handheld","textures":{"layer0":"#base","base":"item/leather_helmet","layer1":"item/leather_helmet_overlay"}}),
      })
      sources.textures("leather_helmet").should eq ["item/leather_helmet", "item/leather_helmet_overlay"]
    end
  end

  it "rejects cyclic inheritance, cyclic aliases and unsafe references" do
    scratch do |dir|
      sources = item_sources(dir, {
        "items/cycle"         => %({"model":{"type":"model","model":"item/cycle"}}),
        "models/item/cycle"   => %({"parent":"item/cycle","textures":{"layer0":"item/cycle"}}),
        "items/aliases"       => %({"model":{"type":"model","model":"item/aliases"}}),
        "models/item/aliases" => %({"parent":"item/generated","textures":{"layer0":"#a","a":"#layer0"}}),
        "items/unsafe"        => %({"model":{"type":"model","model":"item/../unsafe"}}),
      })
      sources.textures("cycle").should be_nil
      sources.textures("aliases").should be_nil
      sources.textures("unsafe").should be_nil
      sources.textures("../unsafe").should be_nil
    end
  end

  it "uses overlay models before vanilla while leaving fallback available to the caller" do
    scratch do |dir|
      files = {
        "items/clock"       => %({"model":{"type":"model","model":"item/clock"}}),
        "models/item/clock" => %({"parent":"item/generated","textures":{"layer0":"item/clock_00"}}),
      }
      entries = files.map { |path, text| {PackBuilder::ASSETS + path + ".json", text.to_slice} }
      client = PackBuilder::Archive.new(jar(dir, entries))
      path = File.join(dir, "overlay.zip")
      write_zip(path, [{PackBuilder::ASSETS + "models/item/clock.json", %({"parent":"item/generated","textures":{"layer0":"item/ocd_clock"}}).to_slice}])
      overlay = PackBuilder::Archive.new(path, overlay: true)
      PackBuilder::ItemModels::Sources.new(PackBuilder::Layers.new(client, overlay)).textures("clock").should eq ["item/ocd_clock"]
      PackBuilder::ItemModels::Sources.new(PackBuilder::Layers.new(client)).textures("clock").should eq ["item/clock_00"]
    end
  end
end
