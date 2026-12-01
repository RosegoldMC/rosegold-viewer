require "spec"
require "compress/zip"
require "../terrain"

include PackBuilder

private def any(json : String) : JSON::Any
  JSON.parse(json)
end

private def close?(a : BlockModels::Vec, b : BlockModels::Vec) : Bool
  {0, 1, 2}.all? { |i| (a[i] - b[i]).abs < 1e-9 }
end

private def with_assets(files : Hash(String, String), &)
  path = File.tempname("block-models-spec-", ".zip")
  File.open(path, "w") do |io|
    Compress::Zip::Writer.open(io) do |zip|
      zip.add("version.json", {id: "26.3", protocol_version: 777}.to_json)
      zip.add("#{ASSETS}blockstates/stone.json", %({"variants":{}}))
      files.each { |name, data| zip.add(name, data) }
    end
  end
  archive = Archive.new(path)
  begin
    yield Layers.new(archive)
  ensure
    archive.close
    File.delete(path)
  end
end

private def cube_quads : Array(BlockModels::Quad)
  (0...6).map do |side|
    corners = BlockModels.corners(side, {0.0, 0.0, 0.0}, {16.0, 16.0, 16.0}).flat_map(&.to_a)
    BlockModels::Quad.new(corners, [0.0, 0.0, 0.0, 16.0, 16.0, 16.0, 16.0, 0.0], side, side, -1, -1)
  end
end

describe PackBuilder::BlockModels do
  it "applies 26.3 XYZ element rotations, which can reduce to a single axis" do
    euler = BlockModels.element_rotation(any(%({"x":180,"y":-67.5,"z":-180,"origin":[8,0,8]})))
    single = BlockModels.element_rotation(any(%({"axis":"y","angle":-112.5,"origin":[8,0,8]})))
    point = {2.96447, 11.0, 11.53553}
    close?(BlockModels.rotate(point, euler), BlockModels.rotate(point, single)).should be_true
    rescaled = BlockModels.element_rotation(any(%({"axis":"z","angle":45,"origin":[8,8,8],"rescale":true})))
    close?(BlockModels.rotate({16.0, 8.0, 3.0}, rescaled), {16.0, 16.0, 3.0}).should be_true
    sixty = BlockModels.element_rotation(any(%({"axis":"y","angle":60,"origin":[0,0,0],"rescale":true})))
    factor = 1 / Math.sin(Math::PI / 3)
    close?(BlockModels.rotate({1.0, 1.0, 0.0}, sixty), {0.5 * factor, 1.0, -Math.sin(Math::PI / 3) * factor}).should be_true
    turns = BlockModels.element_rotation(any(%({"x":90,"y":90,"origin":[8,8,8]})))
    close?(BlockModels.rotate({8.0, 9.0, 8.0}, turns), {9.0, 8.0, 8.0}).should be_true
  end

  it "rotates cullfaces and directions with the blockstate, independently of the face" do
    BlockModels.turn_direction(0, 0, 1).should eq 4
    BlockModels.turn_direction(5, 0, 2).should eq 4
    BlockModels.turn_direction(2, 1, 0).should eq 5
    BlockModels.turn_direction(3, 2, 3).should eq 2
  end

  it "resolves face textures as slots, with aliases, bare names and sprite objects" do
    textures = any(%({"all":"#side","side":"minecraft:block/stone","pane":{"sprite":"minecraft:block/red_stained_glass","force_translucent":true}})).as_h
    BlockModels.texture(textures, any(%("all"))).should eq BlockModels::Texture.new("block/stone", false)
    BlockModels.texture(textures, any(%("#all"))).should eq BlockModels::Texture.new("block/stone", false)
    BlockModels.texture(textures, any(%("#pane"))).should eq BlockModels::Texture.new("block/red_stained_glass", true)
    expect_raises(BlockModels::Unsupported, "unresolved") { BlockModels.texture(textures, any(%("block/stone"))) }
    expect_raises(BlockModels::Unsupported, "unresolved") { BlockModels.texture({"a" => any(%("#b")), "b" => any(%("#a"))}, any(%("a"))) }
  end

  it "derives default UVs from the element bounds and shifts corners for face rotation" do
    BlockModels.face_uv(nil, 3, {2.0, 0.0, 4.0}, {10.0, 6.0, 12.0}, 0).should eq [2, 4, 2, 12, 10, 12, 10, 4]
    BlockModels.face_uv(nil, 5, {2.0, 0.0, 4.0}, {10.0, 6.0, 12.0}, 0).should eq [6, 10, 6, 16, 14, 16, 14, 10]
    BlockModels.face_uv(any("[0,0,4,8]"), 0, {0.0, 0.0, 0.0}, {16.0, 16.0, 16.0}, 1).should eq [0, 8, 4, 8, 4, 0, 0, 0]
  end

  it "bakes cullfaces, UV lock, tint and shade overrides through blockstate rotation" do
    files = {
      "#{ASSETS}blockstates/oak_stairs.json"   => %({"variants":{"facing=east":{"model":"block/step","y":90,"uvlock":true},"facing=north":{"model":"block/step"}}}),
      "#{ASSETS}models/block/step.json"        => %({"parent":"block/step_parent","textures":{"top":"block/oak_planks"}}),
      "#{ASSETS}models/block/step_parent.json" => %({"elements":[{"from":[0,0,0],"to":[16,8,8],"shade_direction_override":"north",) +
                                                  %("faces":{"north":{"texture":"#top","cullface":"north","tintindex":0},"up":{"texture":"#top"}}}]}),
    }
    with_assets(files) do |assets|
      sources = BlockModels::Sources.new(assets)
      selectors = sources.selectors("oak_stairs", {"facing" => %w(north south west east)})
      north = sources.bake(selectors.select({"facing" => "north"}))
      north.quads.map(&.cull).should eq [5, -1]
      north.quads.map(&.tint).should eq [0, -1]
      north.quads.map(&.shade).should eq [5, 5]
      north.textures.should eq [BlockModels::Texture.new("block/oak_planks", false)]
      east = sources.bake(selectors.select({"facing" => "east"}))
      east.quads.map(&.cull).should eq [0, -1]
      east.quads.map(&.shade).should eq [0, 0]
      east.quads[1].corners.each_slice(3).map(&.[0]).to_a.minmax.should eq({8.0, 16.0})
      east.quads[1].uv.should eq [16, 0, 8, 0, 8, 16, 16, 16]
      expect_raises(BlockModels::Unsupported, "ambiguous or absent") { selectors.select({"facing" => "south"}) }
    end
  end

  it "selects every matching multipart part, including nested OR/AND and pipe alternatives" do
    files = {
      "#{ASSETS}blockstates/oak_fence.json" => %({"multipart":[{"apply":{"model":"block/a"}},) +
                                               %({"when":{"OR":[{"north":"true"},{"AND":[{"east":"true"},{"west":"true|false"}]}]},"apply":[{"model":"block/b"},{"model":"block/c"}]}]}),
    }
    with_assets(files) do |assets|
      selectors = BlockModels::Sources.new(assets).selectors("oak_fence", %w(north east west).to_h { |side| {side, %w(true false)} })
      selectors.select({"north" => "false", "east" => "false", "west" => "true"}).map(&.model).should eq ["block/a"]
      selectors.select({"north" => "false", "east" => "true", "west" => "false"}).map(&.model).should eq ["block/a", "block/b"]
      selectors.select({"north" => "true", "east" => "false", "west" => "false"}).map(&.model).should eq ["block/a", "block/b"]
    end
  end

  it "negates each multipart alternative on its own, as the client's condition terms do" do
    domain = {"facing" => %w(north south west east), "half" => %w(top bottom)}
    condition = BlockModels.condition(any(%({"facing":"!north","half":"top|!bottom"})), domain)
    condition.call({"facing" => "east", "half" => "bottom"}).should be_false
    condition.call({"facing" => "east", "half" => "top"}).should be_true
    condition.call({"facing" => "north", "half" => "top"}).should be_false
    either = BlockModels.condition(any(%({"half":"!top|!bottom"})), domain)
    either.call({"half" => "top"}).should be_true
    expect_raises(BlockModels::Unsupported, "invalid multipart value") { BlockModels.condition(any(%({"half":"top|!"})), domain) }
    expect_raises(BlockModels::Unsupported, "invalid multipart value") { BlockModels.condition(any(%({"half":"top||bottom"})), domain) }
    expect_raises(BlockModels::Unsupported, "unknown multipart value facing=nroth") { BlockModels.condition(any(%({"facing":"!nroth"})), domain) }
    expect_raises(BlockModels::Unsupported, "unknown multipart property shape") { BlockModels.condition(any(%({"shape":"!straight"})), domain) }
    expect_raises(BlockModels::Unsupported, "unknown multipart property") { BlockModels.condition(any(%({"OR":[{"half":"top"},{"axis":"x"}]})), domain) }
  end
end

describe PackBuilder::Terrain do
  it "marks a face occluding only when opaque cullface quads cover all of it" do
    bottom = BlockModels::Quad.new([0.0, 0.0, 16.0, 0.0, 0.0, 0.0, 16.0, 0.0, 0.0, 16.0, 0.0, 16.0], [0.0] * 8, 0, 3, -1, -1)
    left = BlockModels::Quad.new([0.0, 0.0, 16.0, 0.0, 0.0, 0.0, 8.0, 0.0, 0.0, 8.0, 0.0, 16.0], [0.0] * 8, 0, 3, -1, -1)
    right = BlockModels::Quad.new([8.0, 0.0, 16.0, 8.0, 0.0, 0.0, 16.0, 0.0, 0.0, 16.0, 0.0, 16.0], [0.0] * 8, 0, 3, -1, -1)
    inward = bottom.copy_with(corners: bottom.corners.each_slice(3).to_a.reverse.flatten)
    Terrain.opaque_faces([inward], [Terrain::OPAQUE]).should eq 0
    triangle = bottom.copy_with(corners: bottom.corners[0, 9] + bottom.corners[6, 3])
    Terrain.opaque_faces([triangle], [Terrain::OPAQUE]).should eq 0
    crossed = bottom.copy_with(corners: bottom.corners[0, 6] + bottom.corners[9, 3] + bottom.corners[6, 3])
    Terrain.opaque_faces([crossed], [Terrain::OPAQUE]).should eq 0
    Terrain.opaque_faces([bottom], [Terrain::OPAQUE]).should eq 1 << 3
    Terrain.opaque_faces([bottom], [Terrain::CUTOUT]).should eq 0
    Terrain.opaque_faces([left], [Terrain::OPAQUE]).should eq 0
    Terrain.opaque_faces([left, right], [Terrain::OPAQUE]).should eq 1 << 3
    Terrain.opaque_faces([bottom.copy_with(cull: -1)], [Terrain::OPAQUE]).should eq 0
    Terrain.opaque_faces(cube_quads, Array.new(6, Terrain::OPAQUE)).should eq 63
  end

  it "enforces the viewer's atlas table limits, which match web/src/atlas.ts" do
    source = File.read(File.join(__DIR__, "../../web/src/atlas.ts"))
    viewer = source.scan(/^export const (MAX_[A-Z_]+) = ([\d\s*]+);/m).to_h do |match|
      {match[1], match[2].split('*').product(1_i64) { |factor| factor.strip.to_i64 }}
    end
    {states: "MAX_STATES", bindings: "MAX_BINDINGS", geometries: "MAX_GEOMETRIES", palettes: "MAX_PALETTES",
     quads: "MAX_QUADS", references: "MAX_REFERENCES"}.each { |key, name| viewer[name].should eq Terrain::VIEWER_LIMITS[key] }
    {"MAX_FACES" => BlockModels::MAX_FACES, "MAX_SLOTS" => BlockModels::MAX_SLOTS, "MAX_COLUMNS" => Terrain::MAX_SIDE,
     "MAX_ROWS" => Terrain::MAX_SIDE, "MAX_ITEM_ICONS" => Terrain::MAX_ITEMS, "MAX_ITEM_BLOCKS" => Terrain::MAX_ITEMS,
     "MAX_JSON_BYTES" => Terrain::MAX_JSON, "MAX_PNG_BYTES" => Terrain::MAX_PNG}.each { |name, limit| viewer[name].should eq limit }

    tables = Terrain::Tables.new(1)
    tables.check_limits
    quad = cube_quads[0]
    (Terrain::VIEWER_LIMITS[:quads] + 1).times { |i| tables.quads.id(quad.copy_with(slot: i)) }
    expect_raises(PackBuilder::Error, "32769 quads, over the viewer's limit of 32768") { tables.check_limits }
    expect_raises(PackBuilder::Error, "65537 states") { Terrain::Tables.new(65537).check_limits }
  end

  it "uses an animation's first frame and ignores a texture whose first frame index is invalid" do
    strip = Image.new(16, 32, {1_u8, 2_u8, 3_u8, 255_u8})
    strip.paste(Image.new(16, 16, {4_u8, 5_u8, 6_u8, 255_u8}), 0, 16)
    path = File.tempname("frames-", ".png")
    strip.write_png(path)
    png = File.read(path)
    File.delete(path)
    texture = Terrain.texture_path("block/frames")
    {"[1]" => {4_u8, 5_u8, 6_u8, 255_u8}, %([{"index":1,"time":2}]) => {4_u8, 5_u8, 6_u8, 255_u8}, "[]" => {1_u8, 2_u8, 3_u8, 255_u8},
     "[4294967296]" => nil, "[-1]" => nil, "[2]" => nil, "[1.5]" => nil, %(["1"]) => nil, %([{"time":2}]) => nil}.each do |frames, expected|
      with_assets({texture => png, texture + ".mcmeta" => %({"animation":{"frames":#{frames}}})}) do |assets|
        Terrain.sprite(assets, "block/frames").try(&.pixel(0, 0)).should eq expected
      end
    end
  end

  it "classifies each face's layer from the texels its UVs sample" do
    image = Image.new(16, 16, {9_u8, 9_u8, 9_u8, 255_u8})
    image.set_pixel(0, 0, {0_u8, 0_u8, 0_u8, 0_u8})
    image.set_pixel(15, 15, {9_u8, 9_u8, 9_u8, 128_u8})
    Terrain.layer(image, [4.0, 4.0, 4.0, 8.0, 8.0, 8.0, 8.0, 4.0]).should eq Terrain::OPAQUE
    Terrain.layer(image, [0.0, 0.0, 0.0, 8.0, 8.0, 8.0, 8.0, 0.0]).should eq Terrain::CUTOUT
    Terrain.layer(image, [0.0, 0.0, 0.0, 16.0, 16.0, 16.0, 16.0, 0.0]).should eq Terrain::TRANSLUCENT
    Terrain.layer(image, [15.0, 15.0, 15.0, 15.0, 15.0, 15.0, 15.0, 15.0]).should eq Terrain::TRANSLUCENT
  end

  it "self-culls glass-like blocks fully and panes only through connected sides" do
    {"glass", "red_stained_glass", "tinted_glass", "ice", "slime_block", "waxed_exposed_copper_grate"}.each do |name|
      Terrain.self_cull(name, {} of String => String).should eq 63
    end
    {"oak_leaves", "glass_pane_wall"}.each { |name| Terrain.self_cull(name, {} of String => String).should eq 0 }
    Terrain.self_cull("red_stained_glass_pane", {"east" => "true", "north" => "true", "west" => "false"}).should eq 0b101101
    Terrain.self_cull("iron_bars", {"south" => "true"}).should eq 0b011100
  end

  it "tints redstone by power and stems by age with fixed reference colours" do
    with_assets({} of String => String) do |assets|
      tints = Terrain::Tints.new(assets)
      tints.for("redstone_wire", {"power" => "15"}).should eq 0xff3200
      tints.for("redstone_wire", {"power" => "0"}).should eq 0x4c0000
      tints.for("pumpkin_stem", {"age" => "7"}).should eq 0xe0c71c
      tints.for("grass_block", {} of String => String).should eq 0x91bd59
      tints.for("spruce_leaves", {} of String => String).should eq 0x619961
      tints.for("cherry_leaves", {} of String => String).should eq -1
      tints.for("pink_petals", {} of String => String, 0).should eq -1
      tints.for("pink_petals", {} of String => String, 1).should eq 0x91bd59
      tints.for("grass_block", {} of String => String, 1).should eq -1
    end
  end

  it "draws inventory icons in the vanilla GUI view: top, north on the left, west on the right" do
    colors = [{200_u8, 0_u8, 0_u8, 255_u8}, {0_u8, 200_u8, 0_u8, 255_u8}, {0_u8, 0_u8, 200_u8, 255_u8},
              {90_u8, 90_u8, 90_u8, 255_u8}, {200_u8, 200_u8, 0_u8, 255_u8}, {0_u8, 200_u8, 200_u8, 255_u8}]
    images = colors.map { |color| Image.new(16, 16, color) }
    icon = Terrain.model_icon(cube_quads, images, -1).not_nil!
    icon.pixel(8, 3).should eq colors[2]
    left, right = icon.pixel(4, 9), icon.pixel(12, 9)
    {left[0], left[1], left[2]}.should eq({0_u8, 160_u8, 160_u8})
    {right[0], right[1], right[2]}.should eq({0_u8, 120_u8, 0_u8})
    icon.pixel(0, 0)[3].should eq 0
  end
end
