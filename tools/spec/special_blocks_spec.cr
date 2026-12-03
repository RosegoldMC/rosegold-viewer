require "spec"
require "file_utils"
require "../special_blocks"

private def special_fixture(version : String, textures : Hash(String, PackBuilder::Image), overlay = {} of String => PackBuilder::Image, &)
  dir = File.tempname("special-block-spec")
  Dir.mkdir(dir)
  archives = [] of PackBuilder::Archive
  begin
    [textures, overlay].each_with_index do |entries, layer|
      next if layer == 1 && entries.empty?
      path = File.join(dir, "#{layer}.zip")
      File.open(path, "w") do |io|
        Compress::Zip::Writer.open(io) do |zip|
          if layer == 0
            zip.add("version.json") { |destination| destination << {id: version, protocol_version: version == "26.3" ? 777 : 775}.to_json }
            zip.add(PackBuilder::ASSETS + "blockstates/stone.json") { |destination| destination << "{}" }
          end
          entries.each_with_index do |(name, image), i|
            png = File.join(dir, "#{layer}-#{i}.png")
            image.write_png(png)
            zip.add(PackBuilder::ASSETS + "textures/#{name}.png") { |destination| destination.write(File.read(png).to_slice) }
          end
        end
      end
      archives << PackBuilder::Archive.new(path, overlay: layer == 1)
    end
    yield PackBuilder::SpecialBlocks.new(PackBuilder::Layers.new(archives[0], archives[1]?))
  ensure
    archives.each(&.close)
    FileUtils.rm_rf(dir)
  end
end

describe PackBuilder::SpecialBlocks do
  it "crops the head face rather than shrinking the entity sheet" do
    skin = PackBuilder::Image.new(64, 64, {0_u8, 0_u8, 0_u8, 255_u8})
    8.upto(15) do |y|
      8.upto(15) { |x| skin.set_pixel(x, y, {200_u8, 100_u8, 50_u8, 255_u8}) }
    end
    special_fixture("26.1.2", {"entity/player/wide/steve" => skin}) do |blocks|
      quads, images = blocks.material("player_head", {} of String => String).not_nil!
      images[quads[5][2]].pixel(8, 8).should eq({200_u8, 100_u8, 50_u8, 255_u8})
      images.all? { |image| image.width == 16 && image.height == 16 }.should be_true
      quads.size.should eq(6)
    end
  end

  it "aligns floor skull rotations with wall head facings" do
    skin = PackBuilder::Image.new(64, 64)
    front = {200_u8, 100_u8, 50_u8, 255_u8}
    8.upto(15) do |y|
      8.upto(15) { |x| skin.set_pixel(x, y, front) }
    end
    special_fixture("26.3", {"entity/player/wide/steve" => skin}) do |blocks|
      {"0" => {"north", 2, 0.25}, "4" => {"west", 0, 0.25},
       "8" => {"south", 2, 0.75}, "12" => {"east", 0, 0.75}}.each do |rotation, expected|
        facing, axis, coordinate = expected
        floor, floor_tiles = blocks.material("player_head", {"rotation" => rotation}).not_nil!
        wall, wall_tiles = blocks.material("player_wall_head", {"facing" => facing}).not_nil!
        floor_front = floor.find { |quad| floor_tiles[quad[2]].pixel(8, 8) == front }.not_nil![0]
        wall_front = wall.find { |quad| wall_tiles[quad[2]].pixel(8, 8) == front }.not_nil![0]
        floor_front.each_slice(3).map { |point| point[axis] }.to_a.should eq([coordinate] * 4)
        {0, 2}.each do |component|
          (floor_front[6 + component] - floor_front[3 + component]).should eq(wall_front[6 + component] - wall_front[3 + component])
        end
      end
    end
  end

  it "falls back from incompatible special texture layouts and accepts proportional resolutions" do
    {
      "oak_sign"              => {"entity/signs/oak", 64, 32},
      "spruce_sign"           => {"block/spruce_sign", 32, 32},
      "oak_hanging_sign"      => {"entity/signs/hanging/oak", 64, 32},
      "spruce_hanging_sign"   => {"block/spruce_hanging_sign", 32, 32},
      "red_bed"               => {"entity/bed/red", 64, 64},
      "blue_bed"              => {"block/blue_bed_foot_up", 16, 16},
      "white_banner"          => {"entity/banner/base", 64, 64},
      "player_head"           => {"entity/player/wide/steve", 64, 64},
      "zombie_head"           => {"entity/zombie/zombie", 64, 64},
      "creeper_head"          => {"entity/creeper/creeper", 64, 32},
      "skeleton_skull"        => {"entity/skeleton/skeleton", 64, 32},
      "wither_skeleton_skull" => {"entity/skeleton/wither_skeleton", 64, 32},
      "piglin_head"           => {"entity/piglin/piglin", 64, 64},
      "dragon_head"           => {"entity/enderdragon/dragon", 256, 256},
      "blue_shulker_box"      => {"entity/shulker/shulker_blue", 64, 64},
      "copper_golem_statue"   => {"entity/copper_golem/copper_golem", 64, 64},
      "conduit"               => {"entity/conduit/base", 32, 16},
      "decorated_pot"         => {"entity/decorated_pot/decorated_pot_side", 16, 16},
      "chest"                 => {"entity/chest/normal", 64, 64},
    }.each do |name, layout|
      path, width, height = layout
      vanilla = PackBuilder::Image.new(width, height, {120_u8, 150_u8, 180_u8, 255_u8})
      invalid = PackBuilder::Image.new(width, width == height ? height // 4 : height * 2, {240_u8, 220_u8, 200_u8, 255_u8})
      scaled = PackBuilder::Image.new(width * 2, height * 2, {240_u8, 220_u8, 200_u8, 255_u8})
      props = {} of String => String
      special_fixture("26.3", {path => vanilla}) do |blocks|
        _, expected_vanilla = blocks.material(name, props).not_nil!
        special_fixture("26.3", {path => vanilla}, {path => invalid}) do |overlaid|
          _, tiles = overlaid.material(name, props).not_nil!
          tiles.first.pixel(8, 8).should eq(expected_vanilla.first.pixel(8, 8))
        end
        special_fixture("26.3", {path => scaled}) do |scaled_blocks|
          _, expected_scaled = scaled_blocks.material(name, props).not_nil!
          special_fixture("26.3", {path => vanilla}, {path => scaled}) do |overlaid|
            _, tiles = overlaid.material(name, props).not_nil!
            tiles.first.pixel(8, 8).should eq(expected_scaled.first.pixel(8, 8))
            tiles.first.pixel(8, 8).should_not eq(expected_vanilla.first.pixel(8, 8))
          end
        end
      end
    end
  end

  it "only uses compatible overlay entity sheets in legacy override mode" do
    {"oak_sign"         => {"entity/signs/oak", "block/oak_sign", 64, 32},
     "oak_hanging_sign" => {"entity/signs/hanging/oak", "block/oak_hanging_sign", 64, 32},
     "red_bed"          => {"entity/bed/red", "block/red_bed_foot_up", 64, 64}}.each do |name, layout|
      legacy, modern, width, height = layout
      vanilla = PackBuilder::Image.new(width, height, {120_u8, 150_u8, 180_u8, 255_u8})
      modern_art = PackBuilder::Image.new(32, 32)
      props = {} of String => String
      special_fixture("26.3", {legacy => vanilla}, {modern => modern_art}) do |blocks|
        blocks.material(name, props, legacy_overlay: true).should be_nil
        blocks.material(name, props).should_not be_nil
      end
      invalid = PackBuilder::Image.new(width, height // 4)
      special_fixture("26.3", {legacy => vanilla}, {legacy => invalid}) do |blocks|
        blocks.material(name, props, legacy_overlay: true).should be_nil
        blocks.material(name, props).should_not be_nil
      end
      overlay = PackBuilder::Image.new(width * 2, height * 2, {240_u8, 220_u8, 200_u8, 255_u8})
      special_fixture("26.3", {legacy => vanilla}, {legacy => overlay}) do |blocks|
        _, images = blocks.material(name, props, legacy_overlay: true).not_nil!
        images.first.pixel(8, 8).should eq({240_u8, 220_u8, 200_u8, 255_u8})
      end
    end
  end

  it "rejects an incompatible special texture when vanilla has no compatible source" do
    invalid = PackBuilder::Image.new(64, 16)
    special_fixture("26.3", {"entity/player/wide/steve" => invalid}) do |blocks|
      blocks.material("player_head", {} of String => String).should be_nil
    end
  end

  it "uses the corresponding board crop for each sign texture layout" do
    {"26.1.2" => {"entity/signs/oak", 64, 32, 2, 2}, "26.3" => {"block/oak_sign", 32, 32, 0, 2}}.each do |version, layout|
      path, width, height, x, y = layout
      sheet = PackBuilder::Image.new(width, height)
      12.times do |dy|
        24.times { |dx| sheet.set_pixel(x + dx, y + dy, {12_u8, 34_u8, 56_u8, 255_u8}) }
      end
      special_fixture(version, {path => sheet}) do |blocks|
        quads, tiles = blocks.material("oak_sign", {"rotation" => "1"}).not_nil!
        tiles.first.pixel(8, 8).should eq({12_u8, 34_u8, 56_u8, 255_u8})
        quads.size.should eq(12)
        quads.all? { |quad| quad[0].all?(&.finite?) && quad[3].nil? }.should be_true
      end
    end
  end

  it "tints banner cloth without changing alpha and reuses cached crops" do
    sheet = PackBuilder::Image.new(64, 64, {255_u8, 255_u8, 255_u8, 127_u8})
    special_fixture("26.3", {"entity/banner/base" => sheet}) do |blocks|
      _, red = blocks.material("red_banner", {} of String => String).not_nil!
      _, blue = blocks.material("blue_banner", {} of String => String).not_nil!
      red.first.pixel(0, 0).should eq({176_u8, 46_u8, 38_u8, 127_u8})
      blue.first.pixel(0, 0).should eq({60_u8, 68_u8, 170_u8, 127_u8})
      _, again = blocks.material("red_banner", {"rotation" => "4"}).not_nil!
      again.first.same?(red.first).should be_true
    end
  end

  it "hangs wall banner cloth below its mounting block rather than at standing height" do
    sheet = PackBuilder::Image.new(64, 64)
    special_fixture("26.3", {"entity/banner/base" => sheet}) do |blocks|
      standing, _ = blocks.material("red_banner", {} of String => String).not_nil!
      wall, _ = blocks.material("red_wall_banner", {"facing" => "north"}).not_nil!
      standing_y = standing.first(6).flat_map { |quad| quad[0].each_slice(3).map { |point| point[1] }.to_a }
      wall_y = wall.flat_map { |quad| quad[0].each_slice(3).map { |point| point[1] }.to_a }
      {standing_y.min, standing_y.max}.should eq({0.125, 1.875})
      wall_y.min.should eq(-13.0 / 16)
      wall_y.max.should be_close(41.0 / 48, 0.00001)
      wall.size.should eq(6)
    end
  end

  it "places bed legs at opposite exterior ends of the head and foot" do
    sheet = PackBuilder::Image.new(64, 64)
    special_fixture("26.3", {"entity/bed/red" => sheet}) do |blocks|
      {"head" => {0.0, 3.0 / 16}, "foot" => {13.0 / 16, 1.0}}.each do |part, expected|
        quads, _ = blocks.material("red_bed", {"part" => part, "facing" => "north"}).not_nil!
        legs = quads[6..].flat_map { |quad| quad[0].each_slice(3).map { |point| point[2] }.to_a }
        {legs.min, legs.max}.should eq(expected)
      end
    end
  end

  it "builds bounded meshes for every special family and double chest halves" do
    textures = {} of String => PackBuilder::Image
    {
      "entity/signs/hanging/oak" => {64, 32}, "entity/bed/red" => {64, 64},
      "entity/shulker/shulker_blue" => {64, 64}, "entity/copper_golem/copper_golem_oxidized" => {64, 64},
      "entity/conduit/base" => {32, 16}, "entity/decorated_pot/decorated_pot_side" => {16, 16},
      "entity/chest/normal_left" => {64, 64}, "entity/chest/normal_right" => {64, 64},
      "entity/chest/ender" => {64, 64},
    }.each do |path, size|
      textures[path] = PackBuilder::Image.new(*size, {111_u8, 123_u8, 135_u8, 255_u8})
    end
    special_fixture("26.1.2", textures) do |blocks|
      %w(oak_hanging_sign red_bed blue_shulker_box oxidized_copper_golem_statue conduit decorated_pot ender_chest).each do |name|
        quads, images = blocks.material(name, {"facing" => "west"}).not_nil!
        quads.size.should be <= 48
        quads.size.should be > 0
        images.size.should be <= 6
        images.size.should be > 0
        quads.all? { |quad| 0 <= quad[2] < images.size && quad[0].all? { |n| -2 <= n <= 3 } }.should be_true
      end
      left, _ = blocks.material("chest", {"type" => "left"}).not_nil!
      right, _ = blocks.material("chest", {"type" => "right"}).not_nil!
      left.flat_map { |quad| quad[0].each_slice(3).map(&.first).to_a }.max.should eq(1.0)
      right.flat_map { |quad| quad[0].each_slice(3).map(&.first).to_a }.min.should eq(0.0)
    end
  end

  it "returns nil for unknown families or missing source art" do
    special_fixture("26.3", {} of String => PackBuilder::Image) do |blocks|
      blocks.material("stone", {} of String => String).should be_nil
      blocks.material("player_head", {} of String => String).should be_nil
    end
  end
end
