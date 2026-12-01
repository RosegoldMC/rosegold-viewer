require "spec"
require "../pack_builder"

module PackFixture
  include PackBuilder

  ALPHA   = {225_u8, 54_u8, 117_u8, 255_u8}
  BETA    = {66_u8, 204_u8, 90_u8, 255_u8}
  GAMMA   = {50_u8, 94_u8, 240_u8, 255_u8}
  WATER_A = {225_u8, 54_u8, 117_u8, 160_u8}
  WATER_B = {66_u8, 204_u8, 90_u8, 160_u8}
  WATER_C = {50_u8, 94_u8, 240_u8, 160_u8}

  class Fixture
    getter dir : String
    @sequence = 0

    def initialize
      @dir = File.tempname("native-pack-spec-", nil)
      Dir.mkdir(@dir, 0o700)
    end

    def path(name : String) : String
      File.join(@dir, name)
    end

    def png(image : Image) : Bytes
      name = path("art-#{@sequence += 1}.png")
      image.write_png(name)
      File.read(name).to_slice
    end

    def zip(name : String, files : Hash(String, Bytes)) : String
      filename = path(name)
      File.open(filename, "w") do |io|
        Compress::Zip::Writer.open(io) do |writer|
          files.each do |member, data|
            writer.add(member) { |destination| destination.write(data) }
          end
        end
      end
      filename
    end

    def art(files : Hash(String, Bytes), name : String, w : Int32, h : Int32, color : Color = ALPHA, pixel : Color? = nil)
      image = Image.new(w, h, color)
      image.set_pixel(0, 0, pixel) if pixel
      files[Terrain.texture_path(name)] = png(image)
    end

    def client(version = "26.3", protocol = 777, & : Hash(String, Bytes) ->) : String
      files = {
        "version.json"                             => {id: version, protocol_version: protocol}.to_json.to_slice,
        ASSETS + "blockstates/stone.json"          => %({"variants":{"":{"model":"block/fixture_stone"}}}).to_slice,
        ASSETS + "models/block/fixture_stone.json" => %({"parent":"block/fixture_parent","textures":{"side":"block/stone","accent":"block/stone"}}).to_slice,
        ASSETS + "blockstates/iron_ore.json"       => %({"variants":{"":{"model":"block/fixture_cube","y":90}}}).to_slice,
        ASSETS + "models/block/fixture_cube.json"  => %({"parent":"block/fixture_parent","textures":{"side":"block/diamond_block","accent":"block/fixture_face"}}).to_slice,
        ASSETS + "items/apple.json"                => %({"model":{"type":"minecraft:model","model":"item/apple"}}).to_slice,
        ASSETS + "models/item/apple.json"          => %({"parent":"item/generated","textures":{"layer0":"item/apple"}}).to_slice,
        ASSETS + "items/torch.json"                => %({"model":{"type":"minecraft:model","model":"item/torch"}}).to_slice,
        ASSETS + "models/item/torch.json"          => %({"parent":"item/generated","textures":{"layer0":"block/torch"}}).to_slice,
      }
      cube = %w(east west up down south north).to_h do |face|
        {face, {cullface: face, texture: face.in?("north", "up") ? "#top" : "#side"}}
      end
      parent = {elements: [{from: [0, 0, 0], to: [16, 16, 16], faces: cube}], textures: {top: "#accent"}}
      files[ASSETS + "models/block/fixture_parent.json"] = parent.to_json.to_slice
      files[ASSETS + "blockstates/stone_brick_wall.json"] = %({"multipart":[
        {"when":{"up":"true"},"apply":{"model":"block/fixture_post"}},
        {"when":{"AND":[{"up":"true"},{"OR":[{"north":"low"},{"east":"low"}]}]},
          "apply":[{"model":"block/fixture_panel","y":90,"uvlock":true},{"model":"block/unused"}]}]}).to_slice
      files[ASSETS + "models/block/fixture_post.json"] = %({"parent":"block/fixture_panel","textures":{"surface":"block/fixture_wall"}}).to_slice
      files[ASSETS + "models/block/fixture_panel.json"] = %({"textures":{"surface":"block/fixture_panel"},"elements":[
        {"from":[0,0,0],"to":[4,8,16],"faces":{"west":{"texture":"#surface","rotation":90},"up":{"texture":"#surface","uv":[2,4,6,8]}}}]}).to_slice
      files[ASSETS + "blockstates/spruce_slab.json"] = %({"variants":{
        "type=top":{"model":"block/fixture_slab","x":180},
        "type=bottom":{"model":"block/fixture_slab"},
        "type=double":{"model":"block/fixture_cube"}}}).to_slice
      files[ASSETS + "models/block/fixture_slab.json"] = %({"textures":{"surface":"block/fixture_slab"},"elements":[
        {"from":[0,0,0],"to":[16,6,16],"faces":{"up":{"texture":"#surface"}}}]}).to_slice
      art(files, "block/fixture_slab", 16, 16, BETA)
      art(files, "block/fixture_wall", 16, 16, BETA)
      art(files, "block/fixture_panel", 16, 16, GAMMA)
      art(files, "block/stone", 16, 16)
      art(files, "block/torch", 16, 16, {0_u8, 0_u8, 0_u8, 0_u8}, ALPHA)
      art(files, "block/stone_bricks", 16, 16, GAMMA)
      art(files, "block/diamond_block", 16, 16, GAMMA)
      art(files, "block/fixture_face", 16, 16, BETA, ALPHA)
      art(files, "item/apple", 16, 16, GAMMA)
      {"water", "lava"}.each do |kind|
        {"still", "flow"}.each do |type|
          name = "block/#{kind}_#{type}"
          art(files, name, 16, 32, kind == "water" ? WATER_A : BETA, kind == "water" ? WATER_B : GAMMA)
          files[Terrain.texture_path(name) + ".mcmeta"] = %({"animation":{"frames":[1,{"index":0,"time":3}]}}).to_slice
        end
      end
      10.times { |i| art(files, "block/destroy_stage_#{i}", 16, 16, {0_u8, 0_u8, 0_u8, 0_u8}, BETA) }
      GuiEntities::HUD.each { |_, source, (w, h)| art(files, "gui/sprites/hud/" + source, w, h) }
      (GuiEntities::MENUS + ["generic_54"]).each do |name|
        art(files, "gui/container/" + name, name == "villager" ? 512 : 256, 256, ALPHA, GAMMA)
      end
      art(files, "gui/sprites/container/anvil/text_field_disabled", 110, 16, BETA)
      GuiEntities::ENTITIES.each { |_, source, (w, h)| art(files, "entity/" + source, w, h) }
      art(files, "entity/villager/villager", 64, 64)
      art(files, "entity/villager/type/plains", 64, 64, {0_u8, 0_u8, 0_u8, 0_u8}, BETA)
      yield files
      zip("client.jar", files)
    end

    def client(version = "26.3", protocol = 777) : String
      client(version, protocol) { }
    end

    def layered : String
      files = {} of String => Bytes
      art(files, "block/stone", 32, 32, BETA)
      files[ASSETS + "models/block/fixture_post.json"] = %({"parent":"block/fixture_panel","textures":{"surface":"block/overlay_surface"},"elements":[
        {"from":[0,0,0],"to":[4,12,16],"faces":{"west":{"texture":"#surface","rotation":90}}}]}).to_slice
      art(files, "block/overlay_surface", 16, 16, ALPHA)
      art(files, "entity/cow/cow_temperate", 24, 24, BETA)
      files[Terrain.texture_path("block/fixture_face") + ".mcmeta"] = %({"animation":{}}).to_slice
      files[Terrain.texture_path("item/apple") + ".mcmeta"] = %({"animation":{}}).to_slice
      still = Image.new(32, 32, WATER_A)
      still.paste(Image.new(16, 16, WATER_B), 16, 16)
      files[Terrain.texture_path("block/water_still")] = png(still)
      flow = Image.new(64, 64, WATER_C)
      flow.paste(Image.new(32, 32, WATER_A))
      flow.paste(Image.new(16, 16, WATER_B), 16, 16)
      files[Terrain.texture_path("block/water_flow")] = png(flow)
      zip("overlay.zip", files)
    end

    def over_budget : String
      files = {
        ASSETS + "models/block/fixture_slab.json" => %({"textures":{"surface":"block/unavailable"},"elements":[
          {"from":[0,0,0],"to":[16,7,16],"faces":{"up":{"texture":"#surface"}}}]}).to_slice,
      }
      fields = %w(east north south up waterlogged west)
      sides = %w(none low tall)
      flags = %w(true false)
      variants = {} of String => NamedTuple(model: String)
      combinations = [sides, sides, sides, flags, flags, sides]
      combinations[0].cartesian_product(combinations[1], combinations[2], combinations[3], combinations[4], combinations[5]).each_with_index do |values, i|
        name = "block/fixture_wall_#{i}"
        key = fields.zip(values.to_a).map { |field, value| "#{field}=#{value}" }.join(',')
        variants[key] = {model: name}
        elements = [{from: [0.0, 0.0, i / 100.0], to: [1.0, 1.0, i / 100.0 + 1], faces: {up: {texture: "#wall"}}}]
        files[ASSETS + "models/#{name}.json"] = {textures: {wall: "block/fixture_wall"}, elements: elements}.to_json.to_slice
      end
      files[ASSETS + "blockstates/stone_brick_wall.json"] = {variants: variants}.to_json.to_slice
      zip("over-budget.zip", files)
    end

    def image(name : String) : Image
      PackBuilder.png(File.read(path(name)).to_slice).not_nil!
    end

    def manifest(name : String) : JSON::Any
      JSON.parse(File.read(path("pack/#{name}.json")))
    end

    def state_id(atlas : JSON::Any, name : String, props = {} of String => String) : Int32
      version = atlas["protocol"].as_i == 775 ? "26.1" : "26.3"
      registry = JSON.parse(File.read(File.join(__DIR__, "..", "states-#{version}.json")))
      row = registry["blocks"].as_a.find! { |entry| entry[0].as_s == name }
      offset = 0
      row[2].as_h.each do |key, values|
        options = values.as_a.map(&.as_s)
        wanted = props[key]? || (options.includes?("false") ? "false" : options[0])
        offset = offset * options.size + options.index!(wanted)
      end
      row[1].as_i + offset
    end

    # {quad tuples, tiles, layers, tint, opaque, self} for a state, or nil when unmapped.
    def binding(atlas : JSON::Any, name : String, props = {} of String => String)
      id = atlas["states"][state_id(atlas, name, props)].as_i
      return if id < 0
      geometry, palette, tint, opaque, self_cull = atlas["bindings"][id].as_a.map(&.as_i)
      quads = atlas["geometries"][geometry].as_a.map { |quad| atlas["quads"][quad.as_i].as_a.map(&.as_f) }
      entries = atlas["palettes"][palette].as_a.map(&.as_i)
      {quads, entries.each_slice(2).map(&.[0]).to_a, entries.each_slice(2).map(&.[1]).to_a, tint, opaque, self_cull}
    end

    def sample(atlas : JSON::Any, sheet : Image, tile : Int32 | JSON::Any, x : Int32, y : Int32)
      n, columns = tile.is_a?(JSON::Any) ? tile.as_i : tile, atlas["columns"].as_i
      sheet.pixel(n % columns * 16 + x, n // columns * 16 + y)
    end

    def close
      FileUtils.rm_r(@dir)
    end
  end

  def self.with(&)
    fixture = Fixture.new
    begin
      yield fixture
    ensure
      fixture.close
    end
  end
end

describe PackBuilder do
  { {"26.1", 775, 29872}, {"26.3", 777, 35722} }.each do |version, protocol, max|
    it "generates the viewer contract for #{version} with rotated cube faces, liquids, item icons, and composited entity textures" do
      PackFixture.with do |f|
        PackBuilder.build(f.client(version, protocol), f.path("pack"))
        atlas = f.manifest("atlas")
        atlas["schema"].as_i.should eq 2
        atlas["protocol"].as_i.should eq protocol
        atlas["tileSize"].as_i.should eq 16
        atlas["registry"]["max"].as_i.should eq max
        atlas["states"].as_a.size.should eq max + 1
        water = atlas["liquids"]["water"].as_a.map(&.as_i)
        water[1].should eq water[0] + 15
        atlas["animations"]["waterFlow"].as_a.map { |entry| entry[1].as_i }.should eq [1, 3]
        atlas["breakStages"].as_a.size.should eq 10
        sheet = f.image("pack/atlas.png")
        {sheet.width, sheet.height}.should eq({atlas["columns"].as_i * 16, atlas["rows"].as_i * 16})
        f.binding(atlas, "granite").should be_nil
        f.sample(atlas, sheet, f.binding(atlas, "stone").not_nil![1][0], 1, 1).should eq PackFixture::ALPHA
        quads, tiles, layers, tint, opaque, self_cull = f.binding(atlas, "iron_ore").not_nil!
        quads.size.should eq 6
        {tint, opaque, self_cull}.should eq({-1, 63, 0})
        layers.uniq.should eq [0]
        by_cull = quads.to_h { |quad| {quad[21].to_i, tiles[quad[20].to_i]} }
        by_cull.keys.sort.should eq [0, 1, 2, 3, 4, 5]
        f.sample(atlas, sheet, by_cull[0], 1, 1).should eq PackFixture::BETA
        f.sample(atlas, sheet, by_cull[0], 0, 0).should eq PackFixture::ALPHA
        f.sample(atlas, sheet, by_cull[2], 1, 1).should eq PackFixture::BETA
        f.sample(atlas, sheet, by_cull[5], 1, 1).should eq PackFixture::GAMMA
        f.sample(atlas, sheet, atlas["itemIcons"]["apple"], 1, 1).should eq PackFixture::GAMMA
        torch = atlas["itemIcons"]["torch"]
        f.sample(atlas, sheet, torch, 0, 0).should eq PackFixture::ALPHA
        f.sample(atlas, sheet, torch, 1, 1).should eq({0_u8, 0_u8, 0_u8, 0_u8})
        chest = f.image("pack/gui/chest_6.png")
        {chest.width, chest.height}.should eq({176, 222})
        chest.pixel(0, 0).should eq PackFixture::GAMMA
        chest.pixel(1, 200).should eq PackFixture::ALPHA
        f.image("pack/gui/anvil.png").pixel(59, 20).should eq PackFixture::BETA
        Dir.children(f.path("pack/gui")).size.should eq 25
        entities = f.manifest("entities")
        entities["textures"].as_h.size.should eq 25
        person = entities["textures"]["villager"]
        x, y = person[0].as_i, person[1].as_i
        f.image("pack/entities.png").pixel(x, y).should eq PackFixture::BETA
        f.image("pack/entities.png").pixel(x + 1, y).should eq PackFixture::ALPHA
        expect_raises(PackBuilder::Error, "output already exists") do
          PackBuilder.build(f.path("client.jar"), f.path("pack"))
        end
        f.manifest("atlas").should eq atlas
      end
    end
  end

  it "bakes multipart models and inherited face bindings from local archives" do
    PackFixture.with do |f|
      PackBuilder.build(f.client, f.path("pack"), f.layered)
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      wall = {"north" => "low", "up" => "true", "waterlogged" => "true"}
      quads, tiles, _, _, opaque, _ = f.binding(atlas, "stone_brick_wall", wall).not_nil!
      opaque.should eq 0
      quads.size.should eq 3
      post, panel, cap = quads
      post[0, 12].should eq [0, 12, 0, 0, 0, 0, 0, 0, 16, 0, 12, 16]
      post[12, 8].should eq [0, 16, 16, 16, 16, 4, 0, 4]
      post[21].should eq -1
      panel[0, 12].should eq [16, 8, 0, 16, 0, 0, 0, 0, 0, 0, 8, 0]
      cap[12, 8].should eq [12, 2, 8, 2, 8, 6, 12, 6]
      f.sample(atlas, sheet, tiles[post[20].to_i], 1, 1).should eq PackFixture::ALPHA
      f.sample(atlas, sheet, tiles[panel[20].to_i], 1, 1).should eq PackFixture::GAMMA
      id = ->(props : Hash(String, String)) { atlas["states"][f.state_id(atlas, "stone_brick_wall", props)] }
      id.call(wall.merge({"waterlogged" => "false"})).should eq id.call(wall)
      absent = f.binding(atlas, "stone_brick_wall", {"waterlogged" => "true"}).not_nil!
      absent[0].should be_empty
    end
  end

  it "uses every overlay model and keeps the client model where an overlay texture is missing" do
    PackFixture.with do |f|
      PackBuilder.build(f.client, f.path("pack"), f.over_budget)
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      geometries = Set(JSON::Any).new
      %w(none low tall).each do |east|
        %w(none low tall).each do |west|
          quads = f.binding(atlas, "stone_brick_wall", {"east" => east, "west" => west}).not_nil![0]
          quads.size.should eq 1
          geometries << atlas["states"][f.state_id(atlas, "stone_brick_wall", {"east" => east, "west" => west})]
        end
      end
      geometries.size.should eq 9
      quads, tiles, _, _, opaque, _ = f.binding(atlas, "spruce_slab", {"type" => "bottom"}).not_nil!
      quads[0][1].should eq 6
      opaque.should eq 0
      f.sample(atlas, sheet, tiles[0], 1, 1).should eq PackFixture::BETA
      f.binding(atlas, "spruce_slab", {"type" => "double"}).not_nil![4].should eq 63
    end
  end

  it "scales a higher-resolution still and a flow quadrant while using vanilla for incompatible entity overrides" do
    PackFixture.with do |f|
      PackBuilder.build(f.client, f.path("pack"), f.layered)
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      f.sample(atlas, sheet, f.binding(atlas, "stone").not_nil![1][0], 0, 0).should eq PackFixture::BETA
      f.sample(atlas, sheet, atlas["itemIcons"]["apple"], 1, 1).should eq PackFixture::GAMMA
      _, _, still, flow = atlas["liquids"]["water"].as_a.map(&.as_i)
      f.sample(atlas, sheet, still, 3, 3).should eq PackFixture::WATER_A
      f.sample(atlas, sheet, still, 14, 14).should eq PackFixture::WATER_B
      f.sample(atlas, sheet, flow, 3, 3).should eq PackFixture::WATER_A
      f.sample(atlas, sheet, flow, 14, 14).should eq PackFixture::WATER_B
      cow = f.manifest("entities")["textures"]["cow"]
      f.image("pack/entities.png").pixel(cow[0].as_i, cow[1].as_i).should eq PackFixture::ALPHA
    end
  end

  it "keeps baked chests, leaves translucent cubes to icons, and uses overlay sprites for special item models" do
    PackFixture.with do |f|
      client = f.client do |files|
        files[PackBuilder::ASSETS + "blockstates/chest.json"] = %({"variants":{"":{"model":"block/fixture_chest"}}}).to_slice
        files[PackBuilder::ASSETS + "models/block/fixture_chest.json"] = %({"textures":{"particle":"block/stone"}}).to_slice
        files[PackBuilder::ASSETS + "blockstates/trapped_chest.json"] = %({"variants":{"":{"model":"block/fixture_cube"}}}).to_slice
        f.art(files, "entity/chest/normal", 64, 64, PackFixture::BETA)
        f.art(files, "entity/chest/trapped", 64, 64, PackFixture::BETA)
        files[PackBuilder::ASSETS + "blockstates/red_stained_glass.json"] = %({"variants":{"":{"model":"block/fixture_glass"}}}).to_slice
        files[PackBuilder::ASSETS + "models/block/fixture_glass.json"] = %({"parent":"block/fixture_parent","textures":{"side":"block/fixture_glass","accent":"block/fixture_glass"}}).to_slice
        f.art(files, "block/fixture_glass", 16, 16, {200_u8, 30_u8, 30_u8, 102_u8})
        files[PackBuilder::ASSETS + "items/red_stained_glass.json"] = %({"model":{"type":"minecraft:model","model":"block/fixture_glass"}}).to_slice
        files[PackBuilder::ASSETS + "items/iron_ore.json"] = %({"model":{"type":"minecraft:model","model":"block/fixture_cube"}}).to_slice
        files[PackBuilder::ASSETS + "items/shield.json"] = %({"model":{"type":"minecraft:special","base":"item/shield","model":{"type":"minecraft:shield"}}}).to_slice
      end
      overlay = {} of String => Bytes
      f.art(overlay, "item/shield", 16, 16, PackFixture::GAMMA)
      f.art(overlay, "item/red_stained_glass", 16, 16, PackFixture::BETA)
      PackBuilder.build(client, f.path("pack"), f.zip("shield.zip", overlay))
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      chest = f.binding(atlas, "chest", {"facing" => "north", "type" => "single"}).not_nil!
      {chest[0].size, chest[2].uniq}.should eq({6, [PackBuilder::Terrain::CUTOUT]})
      trapped = f.binding(atlas, "trapped_chest", {"facing" => "north", "type" => "single"}).not_nil!
      {trapped[0].size, trapped[2].uniq, trapped[4]}.should eq({6, [PackBuilder::Terrain::OPAQUE], 63})
      atlas["itemBlocks"].as_h.keys.sort.should eq ["iron_ore"]
      f.sample(atlas, sheet, atlas["itemIcons"]["red_stained_glass"], 8, 8)[3].should be < 255
      f.sample(atlas, sheet, atlas["itemIcons"]["shield"], 1, 1).should eq PackFixture::GAMMA
    end
  end

  it "cleans up its own links after cancellation without deleting an unrelated output file" do
    PackFixture.with do |f|
      Dir.mkdir(f.path("stage"))
      Dir.mkdir(f.path("stage/gui"))
      File.write(f.path("stage/atlas.json"), "generated")
      File.write(f.path("stage/atlas.png"), "generated")
      expect_raises(PackBuilder::Interrupted) do
        PackBuilder.publish(f.path("stage"), f.path("pack")) do
          if File.exists?(f.path("pack/atlas.json"))
            File.write(f.path("pack/keep.txt"), "not generated")
            raise PackBuilder::Interrupted.new
          end
        end
      end
      Dir.children(f.path("pack")).should eq ["keep.txt"]
      File.read(f.path("pack/keep.txt")).should eq "not generated"
      File.read(f.path("stage/atlas.json")).should eq "generated"
    end
  end
end
