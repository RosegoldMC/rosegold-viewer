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

    def client(version = "26.3", protocol = 777, extra = {} of String => Bytes) : String
      files = {
        "version.json"                            => {id: version, protocol_version: protocol}.to_json.to_slice,
        ASSETS + "blockstates/stone.json"         => %({"variants":{}}).to_slice,
        ASSETS + "blockstates/iron_ore.json"      => %({"variants":{"":{"model":"block/fixture_cube","y":90}}}).to_slice,
        ASSETS + "models/block/fixture_cube.json" => %({"parent":"block/fixture_parent","textures":{"side":"block/diamond_block","accent":"block/fixture_face"}}).to_slice,
        ASSETS + "items/apple.json"               => %({"model":{"type":"minecraft:model","model":"item/apple"}}).to_slice,
        ASSETS + "models/item/apple.json"         => %({"parent":"item/generated","textures":{"layer0":"item/apple"}}).to_slice,
        ASSETS + "items/torch.json"               => %({"model":{"type":"minecraft:model","model":"item/torch"}}).to_slice,
        ASSETS + "models/item/torch.json"         => %({"parent":"item/generated","textures":{"layer0":"block/torch"}}).to_slice,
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
      files[ASSETS + "blockstates/brick_slab.json"] = files[ASSETS + "blockstates/spruce_slab.json"]
      files[ASSETS + "items/brick_slab.json"] = %({"model":{"type":"minecraft:model","model":"block/fixture_slab"}}).to_slice
      files[ASSETS + "blockstates/brick_stairs.json"] = %({"variants":{"":{"model":"block/fixture_stairs"}}}).to_slice
      files[ASSETS + "models/block/fixture_stairs.json"] = %({"textures":{"side":{"sprite":"block/fixture_slab"}},"elements":[
        {"from":[0,0,0],"to":[8,16,16],"faces":{"east":{"texture":"#side","cullface":"up"}}}]}).to_slice
      files[ASSETS + "models/block/fixture_slab.json"] = %({"textures":{"surface":"block/fixture_slab"},"elements":[
        {"from":[0,0,0],"to":[16,6,16],"faces":{"up":{"texture":"#surface"}}}]}).to_slice
      files[ASSETS + "blockstates/oak_stairs.json"] = %({"variants":{"facing=north,shape=inner_left":{"model":"block/fixture_stairs","y":90}}}).to_slice
      art(files, "block/oak_planks", 16, 16, GAMMA)
      files[ASSETS + "blockstates/prismarine.json"] = %({"variants":{"": [{"model":"block/fixture_cube"},{"model":"block/fixture_cube_alt"}]}}).to_slice
      files[ASSETS + "models/block/fixture_cube_alt.json"] = %({"parent":"block/fixture_cube","textures":{"side":"block/fixture_face"}}).to_slice
      files[ASSETS + "blockstates/pitcher_crop.json"] = %({"variants":{"":{"model":"block/fixture_slab"}}}).to_slice
      files[ASSETS + "blockstates/vine.json"] = %({"variants":{"":{"model":"block/fixture_vine"}}}).to_slice
      files[ASSETS + "models/block/fixture_vine.json"] = %({"textures":{"surface":"block/fixture_vine"},"elements":[
        {"from":[0,0,0],"to":[16,16,16],"faces":{"north":{"texture":"#surface","tintindex":0},"south":{"texture":"#surface"}}}]}).to_slice
      art(files, "block/fixture_vine", 16, 16, {255_u8, 255_u8, 255_u8, 255_u8})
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
      zip("client.jar", files.merge(extra))
    end

    def native_special : Hash(String, Bytes)
      files = {} of String => Bytes
      %w(red_bed oak_sign oak_wall_sign oak_hanging_sign oak_wall_hanging_sign).each do |name|
        texture = "block/" + (name == "red_bed" ? "red_bed_head_up" : name.sub("wall_", ""))
        files[ASSETS + "blockstates/#{name}.json"] = {variants: {"" => {model: "block/#{name}"}}}.to_json.to_slice
        files[ASSETS + "models/block/#{name}.json"] = {elements: [
          {from: [0, 0, 0], to: [16, 8, 16], faces: {up: {texture: texture}}},
        ]}.to_json.to_slice
        art(files, texture, 32, 32, BETA)
      end
      files
    end

    def legacy_special : Hash(String, Bytes)
      files = {} of String => Bytes
      art(files, "entity/bed/red", 64, 64, ALPHA)
      art(files, "entity/signs/oak", 64, 32, ALPHA)
      art(files, "entity/signs/hanging/oak", 64, 32, ALPHA)
      files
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
        elements = [{from: [0.0, 0.0, i / 100.0], to: [1.0, 1.0, i / 100.0 + 1], faces: {up: {texture: "block/fixture_wall"}}}]
        files[ASSETS + "models/#{name}.json"] = {elements: elements}.to_json.to_slice
      end
      files[ASSETS + "blockstates/stone_brick_wall.json"] = {variants: variants}.to_json.to_slice
      vine_variants = {} of String => NamedTuple(model: String)
      32.times do |i|
        name = "block/fixture_vine_#{i}"
        key = %w(east north south up west).map_with_index { |field, bit| "#{field}=#{i.bit(bit) == 0}" }.join(',')
        vine_variants[key] = {model: name}
        elements = 64.times.map do |face|
          {from: [0.0, 0.0, 0.0], to: [16.0, face / 4.0 + i / 1000.0, 16.0], faces: {up: {texture: "block/fixture_vine"}}}
        end.to_a
        files[ASSETS + "models/#{name}.json"] = {elements: elements}.to_json.to_slice
      end
      files[ASSETS + "blockstates/vine.json"] = {variants: vine_variants}.to_json.to_slice
      zip("over-budget.zip", files)
    end

    def image(name : String) : Image
      PackBuilder.png(File.read(path(name)).to_slice).not_nil!
    end

    def manifest(name : String) : JSON::Any
      JSON.parse(File.read(path("pack/#{name}.json")))
    end

    def state(atlas : JSON::Any, name : String, offset : Int32 = 0) : JSON::Any
      id = atlas["registry"]["blocks"].as_a.find! { |row| row[1].as_s == name }[0].as_i + offset
      atlas["blocks"].as_a.each do |row|
        min, size = row[0].as_i, row[1].as_i
        repeat = row[5]?.try(&.as_i) || 1
        next unless min <= id < min + size * repeat
        block = {"faces" => atlas["faces"][row[2].as_i]} of String => JSON::Any
        block["model"] = row[3] if row[3]?
        block["variant"] = JSON::Any.new(row[4].as_i64 + (id - min) // size) if row[4]?
        block["opaque"] = row[6] if row[6]?
        return JSON::Any.new(block)
      end
      raise "state #{id} is not mapped"
    end

    def sample(atlas : JSON::Any, sheet : Image, tile : JSON::Any, x : Int32, y : Int32)
      n, columns = tile.as_i, atlas["columns"].as_i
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
  it "writes terrain ranges as compact rows over a shared face table" do
    pane = [0, 0, 1, 1, 0, 0]
    range = ->(min : Int32, max : Int32, faces : Array(Int32), model : String?, variant : Int32?, opaque : Bool) do
      PackBuilder::Terrain::TileRange.new(min, max, faces, model, variant, opaque)
    end
    faces, rows = PackBuilder::Terrain.block_rows([
      range.call(1, 2, pane, "pane", 3, false), range.call(3, 4, pane, "pane", 4, false), range.call(5, 6, pane, "pane", 5, false),
      range.call(7, 7, pane, "pane", 6, false), range.call(8, 8, pane, "pane", 7, false),
      range.call(9, 9, [5] * 6, "mesh", 0, true), range.call(10, 10, [5] * 6, "mesh", 1, true),
      range.call(12, 12, [5] * 6, "mesh", 2, true), range.call(13, 15, pane, nil, nil, false),
    ])
    faces.should eq [pane, [5] * 6]
    rows.to_json.should eq "[[1,2,0,\"pane\",3,3],[7,1,0,\"pane\",6,2],[9,1,1,\"mesh\",0,2,true],[12,1,1,\"mesh\",2,1,true],[13,3,0]]"
  end

  it "rejects compact rows with missing fields before later positional values" do
    [
      {nil, 0, false},
      {nil, nil, true},
      {"mesh", nil, true},
      {nil, 0, true},
    ].each do |model, variant, opaque|
      range = PackBuilder::Terrain::TileRange.new(1, 1, [0] * 6, model, variant, opaque)
      expect_raises(PackBuilder::Error, "missing model or variant") do
        PackBuilder::Terrain.block_rows([range])
      end
    end
    expect_raises(PackBuilder::Error, "missing model or variant") do
      PackBuilder::Terrain.block_rows([
        PackBuilder::Terrain::TileRange.new(1, 1, [0] * 6, nil, 0, false),
        PackBuilder::Terrain::TileRange.new(2, 2, [0] * 6, nil, 1, false),
      ])
    end
  end

  RosegoldViewer::MINECRAFT_VERSIONS.each do |protocol, version|
    max = JSON.parse(File.read(File.join(__DIR__, "../states-#{version}.json")))["max"].as_i
    it "generates the viewer contract for #{version} with exact cube orientation, animation, crops, and composited entity textures" do
      PackFixture.with do |f|
        PackBuilder.build(f.client(version, protocol), f.path("pack"))
        atlas = f.manifest("atlas")
        atlas["protocol"].as_i.should eq protocol
        atlas["tileSize"].as_i.should eq 16
        atlas["registry"]["max"].as_i.should eq max
        f.state(atlas, "water", 15)["variant"].as_i.should eq 15
        atlas["animations"]["waterFlow"].as_a.map { |entry| entry[1].as_i }.should eq [1, 3]
        atlas["breakStages"].as_a.size.should eq 10
        sheet = f.image("pack/atlas.png")
        {sheet.width, sheet.height}.should eq({atlas["columns"].as_i * 16, atlas["rows"].as_i * 16})
        torch = f.state(atlas, "torch")
        torch["model"].as_s.should eq "torch"
        torch["faces"].as_a.uniq.should eq [atlas["itemIcons"]["torch"]]
        f.sample(atlas, sheet, torch["faces"][0], 0, 0).should eq PackFixture::ALPHA
        f.sample(atlas, sheet, torch["faces"][0], 1, 1).should eq({0_u8, 0_u8, 0_u8, 0_u8})
        ore = f.state(atlas, "iron_ore")["faces"]
        f.sample(atlas, sheet, ore[0], 1, 1).should eq PackFixture::BETA
        f.sample(atlas, sheet, ore[0], 0, 0).should eq PackFixture::ALPHA
        f.sample(atlas, sheet, ore[1], 1, 1).should eq PackFixture::GAMMA
        f.sample(atlas, sheet, atlas["itemIcons"]["apple"], 1, 1).should eq PackFixture::GAMMA
        slab = f.state(atlas, "brick_slab", 2)
        slab["model"].as_s.should eq "mesh"
        f.sample(atlas, sheet, slab["faces"][0], 1, 1).should eq PackFixture::BETA
        atlas["itemIcons"]["brick_slab"].should eq slab["faces"][0]
        stairs = f.state(atlas, "brick_stairs")
        stairs["model"].as_s.should eq "mesh"
        f.sample(atlas, sheet, stairs["faces"][0], 1, 1).should eq PackFixture::BETA
        stair_quad = atlas["models"]["variants"][stairs["variant"].as_i][1][0].as_i
        atlas["models"]["quads"][stair_quad][3].raw.should be_nil
        stairs["opaque"]?.should be_nil
        oak_corner = f.state(atlas, "oak_stairs", 2)
        oak_corner["model"].as_s.should eq "mesh"
        oak_quad = atlas["models"]["quads"][atlas["models"]["variants"][oak_corner["variant"].as_i][1][0].as_i]
        oak_quad[0].as_a.each_slice(3).all? { |point| point[2].as_f == 0.5 }.should be_true
        f.state(atlas, "oak_stairs")["model"]?.should be_nil
        f.state(atlas, "prismarine")["opaque"].as_bool.should be_true
        vine = f.state(atlas, "vine")
        vine["faces"][0].should_not eq vine["faces"][1]
        f.sample(atlas, sheet, vine["faces"][0], 1, 1).should eq({145_u8, 189_u8, 89_u8, 255_u8})
        f.sample(atlas, sheet, vine["faces"][1], 1, 1).should eq({255_u8, 255_u8, 255_u8, 255_u8})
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
      jar = f.client
      PackBuilder.build(jar, f.path("pack"), f.layered)
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      wall = f.state(atlas, "stone_brick_wall", 36)
      wall["model"].as_s.should eq "mesh"
      model = atlas["models"]
      variant = model["variants"][wall["variant"].as_i]
      variant[0].as_bool.should be_false
      quads = variant[1].as_a.map { |index| model["quads"][index.as_i] }
      quads.size.should eq 3
      post, panel, cap = quads
      post[0].as_a.map(&.as_f).should eq [0, 0.75, 0, 0, 0, 0, 0, 0, 1, 0, 0.75, 1]
      post[1].as_a.map(&.as_f).should eq [0, 1, 1, 1, 1, 0.25, 0, 0.25]
      post[3].as_i.should eq 1
      panel[3].as_i.should eq 5
      panel[0].as_a.map(&.as_f).should eq [1, 0.5, 0, 1, 0, 0, 0, 0, 0, 0, 0.5, 0]
      cap[1].as_a.map(&.as_f).should eq [0.75, 0.125, 0.5, 0.125, 0.5, 0.375, 0.75, 0.375]
      f.sample(atlas, sheet, wall["faces"][post[2].as_i], 1, 1).should eq PackFixture::ALPHA
      f.sample(atlas, sheet, wall["faces"][panel[2].as_i], 1, 1).should eq PackFixture::GAMMA
      equivalent = f.state(atlas, "stone_brick_wall", 39)
      equivalent["variant"].should eq wall["variant"]
      absent = f.state(atlas, "stone_brick_wall", 6)
      model["variants"][absent["variant"].as_i][1].as_a.should be_empty
    end
  end

  it "keeps complete vanilla models when the overlay reaches the mesh budget or a face texture is missing" do
    PackFixture.with do |f|
      PackBuilder.build(f.client, f.path("pack"), f.over_budget)
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      table = atlas["models"]
      variants = table["variants"].as_a
      variants.size.should be <= PackBuilder::SceneModels::MAX_VARIANTS
      324.times { |offset| f.state(atlas, "stone_brick_wall", offset)["model"].as_s.should eq "mesh" }
      early_wall = f.state(atlas, "stone_brick_wall", 0)
      late_wall = f.state(atlas, "stone_brick_wall", 312)
      early_wall["variant"].as_i.should be > late_wall["variant"].as_i
      late_wall["model"].as_s.should eq "mesh"
      late_quad = table["quads"][variants[late_wall["variant"].as_i][1][0].as_i]
      late_quad[0].as_a.map(&.as_f).max.should eq 1.0
      late_quad[3].as_i.should eq 1
      f.sample(atlas, sheet, late_wall["faces"][late_quad[2].as_i], 1, 1).should eq PackFixture::BETA
      slab = f.state(atlas, "spruce_slab", 2)
      slab["model"].as_s.should eq "mesh"
      slab_quad = table["quads"][variants[slab["variant"].as_i][1][0].as_i]
      slab_quad[0].as_a[1].as_f.should eq 0.375
      f.sample(atlas, sheet, slab["faces"][slab_quad[2].as_i], 1, 1).should eq PackFixture::BETA
      f.state(atlas, "spruce_slab", 4)["model"]?.should be_nil
      early_vine = f.state(atlas, "vine")
      late_vine = f.state(atlas, "vine", 31)
      variants[early_vine["variant"].as_i][1].as_a.size.should eq 64
      variants[late_vine["variant"].as_i][1].as_a.size.should eq 2
    end
  end

  it "falls back to vanilla when overlay models reference missing textures" do
    PackFixture.with do |f|
      overlay = f.zip("missing-textures.zip", {
        PackBuilder::ASSETS + "models/block/fixture_cube.json" => %({"parent":"block/fixture_parent","textures":{"side":"block/unavailable","accent":"block/unavailable"}}).to_slice,
        PackBuilder::ASSETS + "models/item/apple.json"         => %({"parent":"item/generated","textures":{"layer0":"item/unavailable"}}).to_slice,
      })
      PackBuilder.build(f.client, f.path("pack"), overlay)
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      ore = f.state(atlas, "iron_ore")["faces"]
      f.sample(atlas, sheet, ore[0], 1, 1).should eq PackFixture::BETA
      f.sample(atlas, sheet, atlas["itemIcons"]["apple"], 1, 1).should eq PackFixture::GAMMA
    end
  end

  it "builds with vanilla fallbacks for malformed optional overlay models and blockstates" do
    PackFixture.with do |f|
      overlay = f.zip("malformed-models.zip", {
        PackBuilder::ASSETS + "models/block/fixture_cube.json" => "{".to_slice,
        PackBuilder::ASSETS + "blockstates/brick_stairs.json"  => "[]".to_slice,
        PackBuilder::ASSETS + "models/item/apple.json"         => "{".to_slice,
        PackBuilder::ASSETS + "items/torch.json"               => "null".to_slice,
      })
      PackBuilder.build(f.client, f.path("pack"), overlay)
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      f.sample(atlas, sheet, f.state(atlas, "iron_ore")["faces"][0], 1, 1).should eq PackFixture::BETA
      f.state(atlas, "brick_stairs")["model"].as_s.should eq "mesh"
      f.sample(atlas, sheet, atlas["itemIcons"]["apple"], 1, 1).should eq PackFixture::GAMMA
      atlas["itemIcons"]["torch"].as_i.should be >= 0
    end
  end

  it "uses layered generic blockstates and models with distinct overlay-only textures" do
    PackFixture.with do |f|
      files = {
        PackBuilder::ASSETS + "blockstates/pitcher_crop.json"     => %({"variants":{"":{"model":"block/overlay_pitcher"}}}).to_slice,
        PackBuilder::ASSETS + "models/block/overlay_pitcher.json" => %({"textures":{"surface":"block/overlay_stage_0"},"elements":[
          {"from":[0,0,0],"to":[16,4,16],"faces":{"up":{"texture":"#surface"}}}]}).to_slice,
        PackBuilder::ASSETS + "models/block/fixture_vine.json" => %({"textures":{"surface":"block/missing"},"elements":[
          {"from":[0,0,0],"to":[16,16,16],"faces":{"north":{"texture":"#surface"}}}]}).to_slice,
      }
      f.art(files, "block/overlay_stage_0", 16, 16, PackFixture::ALPHA)
      PackBuilder.build(f.client, f.path("pack"), f.zip("generic-overlay.zip", files))
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      crop = f.state(atlas, "pitcher_crop", 1)
      f.sample(atlas, sheet, crop["faces"][0], 1, 1).should eq PackFixture::ALPHA
      variant = atlas["models"]["variants"][crop["variant"].as_i]
      atlas["models"]["quads"][variant[1][0].as_i][0][1].as_f.should eq 0.25
      vine = f.state(atlas, "vine")
      atlas["models"]["variants"][vine["variant"].as_i][1].as_a.size.should eq 2
      f.sample(atlas, sheet, vine["faces"][0], 1, 1).should eq({145_u8, 189_u8, 89_u8, 255_u8})
    end
  end

  (RosegoldViewer::MINECRAFT_VERSIONS.to_a + [{775, "26.1.2"}]).each do |protocol, version|
    it "resolves competing modern and legacy bed and sign sources for #{version}" do
      PackFixture.with do |f|
        client = f.client(version, protocol, f.native_special)
        %w(vanilla legacy modern_mesh modern_art missing_model missing_texture malformed_model malformed_blockstate bad_art bad_legacy).each do |scenario|
          files = scenario.in?("vanilla", "bad_legacy") ? {} of String => Bytes : f.legacy_special
          %w(red_bed oak_sign oak_wall_sign oak_hanging_sign oak_wall_hanging_sign).each do |name|
            model = PackBuilder::ASSETS + "models/block/#{name}.json"
            case scenario
            when "modern_mesh", "missing_texture"
              texture = scenario == "missing_texture" ? "block/unavailable" : "block/modern_special"
              files[model] = {elements: [{from: [0, 0, 0], to: [16, 4, 16], faces: {up: {texture: texture}}}]}.to_json.to_slice
              f.art(files, "block/modern_special", 16, 16, PackFixture::GAMMA)
            when "missing_model"
              files[PackBuilder::ASSETS + "blockstates/#{name}.json"] = %({"variants":{"":{"model":"block/unavailable"}}}).to_slice
            when "malformed_model"
              files[model] = "{".to_slice
            when "malformed_blockstate"
              files[PackBuilder::ASSETS + "blockstates/#{name}.json"] = "{".to_slice
            when "modern_art", "bad_art"
              texture = "block/" + (name == "red_bed" ? "red_bed_head_up" : name.sub("wall_", ""))
              f.art(files, texture, 32, scenario == "bad_art" ? 16 : 32, PackFixture::GAMMA)
            end
          end
          if scenario == "bad_legacy"
            f.art(files, "entity/bed/red", 64, 16, PackFixture::ALPHA)
            f.art(files, "entity/signs/oak", 64, 16, PackFixture::ALPHA)
            f.art(files, "entity/signs/hanging/oak", 64, 16, PackFixture::ALPHA)
          end
          overlay = files.empty? ? nil : f.zip("special-#{scenario}.zip", files)
          PackBuilder.build(client, f.path("pack"), overlay)
          atlas = f.manifest("atlas")
          sheet = f.image("pack/atlas.png")
          native = scenario.in?("vanilla", "bad_legacy", "modern_mesh", "modern_art")
          color = scenario.in?("modern_mesh", "modern_art") ? PackFixture::GAMMA : native ? PackFixture::BETA : PackFixture::ALPHA
          %w(red_bed oak_sign oak_wall_sign oak_hanging_sign oak_wall_hanging_sign).each do |name|
            material = f.state(atlas, name)
            f.sample(atlas, sheet, material["faces"][0], 1, 1).should eq(color), "#{scenario}: #{name} artwork"
            ids = atlas["models"]["variants"][material["variant"].as_i][1].as_a
            ids.size.should eq(native ? 1 : name == "red_bed" || name == "oak_hanging_sign" ? 18 : name == "oak_sign" ? 12 : 6), "#{scenario}: #{name} geometry"
            if native
              atlas["models"]["quads"][ids.first.as_i][0][1].as_f.should eq(scenario == "modern_mesh" ? 0.25 : 0.5)
            end
          end
          FileUtils.rm_r(f.path("pack"))
        end
      end
    end
  end

  it "keeps registry-opaque full meshes solid at the renderer alpha threshold" do
    PackFixture.with do |f|
      client = f.client
      {128_u8 => true, 157_u8 => true, 127_u8 => false}.each do |alpha, solid|
        files = {} of String => Bytes
        f.art(files, "block/diamond_block", 16, 16, {30_u8, 60_u8, 90_u8, alpha})
        f.art(files, "block/fixture_face", 16, 16, {90_u8, 60_u8, 30_u8, 255_u8}, {90_u8, 60_u8, 30_u8, alpha})
        f.art(files, "block/fixture_slab", 16, 16, {30_u8, 60_u8, 90_u8, alpha})
        PackBuilder.build(client, f.path("pack"), f.zip("alpha-#{alpha}.zip", files))
        atlas = f.manifest("atlas")
        full = f.state(atlas, "prismarine")
        full["model"].as_s.should eq "mesh"
        (full["opaque"]?.try(&.as_bool) || false).should eq solid
        variant = atlas["models"]["variants"][full["variant"].as_i]
        variant[0].as_bool.should eq !solid
        if solid
          variant[1].as_a.map { |id| atlas["models"]["quads"][id.as_i][3].as_i }.sort.should eq [0, 1, 2, 3, 4, 5]
        end
        f.state(atlas, "brick_stairs")["opaque"]?.should be_nil
        FileUtils.rm_r(f.path("pack"))
      end
    end
  end

  it "uses dry foliage tint only for tinted leaf litter without sharing other foliage cache entries" do
    PackFixture.with do |f|
      files = {
        PackBuilder::ASSETS + "blockstates/leaf_litter.json"     => %({"variants":{"":{"model":"block/fixture_litter"}}}).to_slice,
        PackBuilder::ASSETS + "models/block/fixture_litter.json" => %({"elements":[
          {"from":[0,0,0],"to":[16,0,16],"faces":{
            "up":{"texture":"block/fixture_vine","tintindex":0},
            "down":{"texture":"block/fixture_vine"}}}]}).to_slice,
        PackBuilder::ASSETS + "blockstates/lily_pad.json" => %({"variants":{"":{"model":"block/fixture_litter"}}}).to_slice,
      }
      client = f.client(extra: files)
      {false, true}.each do |overlaid|
        overlay = nil
        if overlaid
          art = {} of String => Bytes
          f.art(art, "block/fixture_vine", 16, 16, {255_u8, 255_u8, 255_u8, 160_u8})
          overlay = f.zip("dry-foliage.zip", art)
        end
        PackBuilder.build(client, f.path("pack"), overlay)
        atlas = f.manifest("atlas")
        sheet = f.image("pack/atlas.png")
        alpha = overlaid ? 160_u8 : 255_u8
        16.times do |offset|
          litter = f.state(atlas, "leaf_litter", offset)
          litter["model"].as_s.should eq "mesh"
          f.sample(atlas, sheet, litter["faces"][0], 1, 1).should eq({163_u8, 114_u8, 67_u8, alpha})
          f.sample(atlas, sheet, litter["faces"][1], 1, 1).should eq({255_u8, 255_u8, 255_u8, alpha})
        end
        vine = f.state(atlas, "vine")["faces"]
        f.sample(atlas, sheet, vine[0], 1, 1).should eq({145_u8, 189_u8, 89_u8, alpha})
        f.sample(atlas, sheet, vine[1], 1, 1).should eq({255_u8, 255_u8, 255_u8, alpha})
        lily = f.state(atlas, "lily_pad")["faces"]
        2.times { |face| f.sample(atlas, sheet, lily[face], 1, 1).should eq({32_u8, 128_u8, 48_u8, alpha}) }
        FileUtils.rm_r(f.path("pack"))
      end
    end
  end

  it "uses blue water tint only for tinted native cauldron content" do
    PackFixture.with do |f|
      files = {
        PackBuilder::ASSETS + "blockstates/water_cauldron.json"    => %({"variants":{"":{"model":"block/fixture_cauldron"}}}).to_slice,
        PackBuilder::ASSETS + "models/block/fixture_cauldron.json" => %({"elements":[
          {"from":[0,0,0],"to":[16,8,16],"faces":{
            "up":{"texture":"block/water_still","tintindex":0},
            "north":{"texture":"block/water_still"},
            "south":{"texture":"block/fixture_vine","tintindex":0}}}]}).to_slice,
      }
      f.art(files, "block/water_still", 16, 16, {255_u8, 255_u8, 255_u8, 160_u8})
      client = f.client(extra: files)
      {false, true}.each do |overlaid|
        overlay = nil
        if overlaid
          art = {} of String => Bytes
          f.art(art, "block/water_still", 16, 16, {200_u8, 200_u8, 200_u8, 180_u8})
          overlay = f.zip("cauldron.zip", art)
        end
        PackBuilder.build(client, f.path("pack"), overlay)
        atlas = f.manifest("atlas")
        sheet = f.image("pack/atlas.png")
        faces = f.state(atlas, "water_cauldron")["faces"]
        f.sample(atlas, sheet, faces[0], 1, 1).should eq(overlaid ? {49_u8, 92_u8, 178_u8, 180_u8} : {62_u8, 118_u8, 227_u8, 160_u8})
        f.sample(atlas, sheet, faces[1], 1, 1).should eq(overlaid ? {200_u8, 200_u8, 200_u8, 180_u8} : {255_u8, 255_u8, 255_u8, 160_u8})
        f.sample(atlas, sheet, faces[2], 1, 1).should eq({145_u8, 189_u8, 89_u8, 255_u8})
        vine = f.state(atlas, "vine")["faces"]
        f.sample(atlas, sheet, vine[0], 1, 1).should eq({145_u8, 189_u8, 89_u8, 255_u8})
        f.sample(atlas, sheet, vine[1], 1, 1).should eq({255_u8, 255_u8, 255_u8, 255_u8})
        FileUtils.rm_r(f.path("pack"))
      end
    end
  end

  it "keeps uniformly low-alpha slabs and generic meshes out of the cutout pass" do
    PackFixture.with do |f|
      files = {} of String => Bytes
      f.art(files, "block/fixture_slab", 16, 16, {30_u8, 60_u8, 90_u8, 64_u8})
      PackBuilder.build(f.client, f.path("pack"), f.zip("low-alpha.zip", files))
      atlas = f.manifest("atlas")
      { {"spruce_slab", 2}, {"brick_stairs", 0} }.each do |name, offset|
        material = f.state(atlas, name, offset)
        atlas["models"]["variants"][material["variant"].as_i][0].as_bool.should be_false
        material["opaque"]?.should be_nil
      end
    end
  end

  it "scales a higher-resolution still and a flow quadrant while using vanilla for incompatible entity overrides" do
    PackFixture.with do |f|
      PackBuilder.build(f.client, f.path("pack"), f.layered)
      atlas = f.manifest("atlas")
      sheet = f.image("pack/atlas.png")
      f.sample(atlas, sheet, f.state(atlas, "stone")["faces"][0], 0, 0).should eq PackFixture::BETA
      f.sample(atlas, sheet, f.state(atlas, "iron_ore")["faces"][0], 1, 1).should eq PackFixture::BETA
      f.sample(atlas, sheet, atlas["itemIcons"]["apple"], 1, 1).should eq PackFixture::GAMMA
      water = f.state(atlas, "water")["faces"]
      f.sample(atlas, sheet, water[2], 3, 3).should eq PackFixture::WATER_A
      f.sample(atlas, sheet, water[2], 14, 14).should eq PackFixture::WATER_B
      f.sample(atlas, sheet, water[0], 3, 3).should eq PackFixture::WATER_A
      f.sample(atlas, sheet, water[0], 14, 14).should eq PackFixture::WATER_B
      cow = f.manifest("entities")["textures"]["cow"]
      f.image("pack/entities.png").pixel(cow[0].as_i, cow[1].as_i).should eq PackFixture::ALPHA
    end
  end

  it "rejects an atlas containing only empty meshes before calculating its dimensions" do
    PackFixture.with do |f|
      jar = f.zip("empty-terrain.jar", {
        "version.json"                                 => %({"id":"26.3","protocol_version":777}).to_slice,
        PackBuilder::ASSETS + "blockstates/stone.json" => %({"multipart":[]}).to_slice,
      })
      expect_raises(PackBuilder::Error, "did not yield supported terrain textures") do
        PackBuilder.build(jar, f.path("pack"))
      end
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
