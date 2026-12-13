require "json"
require "./item_models"
require "./scene_models"
require "./special_blocks"
require "./terrain_rules"

module PackBuilder::Terrain
  alias Rules = TerrainRules
  alias Props = Rules::Props
  alias Frames = Tuple(Hash(Int32, Image), Array(Tuple(Int32, Int32)))
  alias Faces = Array(Int32)
  alias Animation = Array(Tuple(Int32, Int32))
  TILE         = 16
  MAX_ROWS     = 64
  MAX_COLUMNS  = 64
  MAX_TILES    = MAX_ROWS * MAX_COLUMNS
  MAX_ICONS    = 2048
  MAX_CUBES    = 1024
  NAME         = /\A[a-z0-9_]{1,64}\z/
  FLUIDS       = {"water", "lava"}
  SCENE_BLOCKS = %w(stone_brick_slab spruce_slab stone_brick_wall lily_pad campfire hopper chest spruce_trapdoor)
  PREFERRED    = %w(wheat_seeds bread wheat carrot potato beetroot beetroot_seeds melon_seeds pumpkin_seeds porkchop beef mutton chicken feather
    melon_slice sugar_cane torch composter rail lantern bone_meal apple stick bucket water_bucket lava_bucket redstone string coal iron_ingot
    gold_ingot diamond emerald bow arrow shield fishing_rod shears flint_and_steel elytra)
  GEAR = /\A(?:wooden|stone|copper|iron|golden|chainmail|leather|diamond|netherite|turtle)_(?:axe|pickaxe|hoe|shovel|spear|sword|boots|chestplate|helmet|leggings)\z/

  record Block, name : String, start : Int32, props : Hash(String, Array(String)) do
    def states(& : Int32, Props ->)
      keys = props.keys
      values = props.values
      count = values.reduce(1) { |total, options| total * options.size }
      count.times do |offset|
        remainder = offset
        properties = Props.new
        (keys.size - 1).downto(0) do |i|
          options = values[i]
          properties[keys[i]] = options[remainder % options.size]
          remainder //= options.size
        end
        yield start + offset, properties
      end
    end
  end

  record TileRange, min : Int32, max : Int32, faces : Faces, model : String?, variant : Int32?, opaque : Bool

  # Written as [min, size, faces, model, variant, repeat, opaque] without trailing defaults. A row stands for
  # `repeat` consecutive ranges of `size` states whose variants count up from `variant`; `faces` indexes the face table.
  record BlockRow, min : Int32, size : Int32, faces : Int32, model : String?, variant : Int32?, repeat : Int32, opaque : Bool do
    def to_json(json : JSON::Builder)
      json.array do
        json.number min
        json.number size
        json.number faces
        if name = model
          json.string name
        end
        if index = variant
          json.number index
        end
        json.number repeat if repeat > 1 || opaque
        json.bool true if opaque
      end
    end
  end

  def self.block_rows(ranges : Array(TileRange)) : Tuple(Array(Faces), Array(BlockRow))
    face_ids = {} of Faces => Int32
    rows = [] of BlockRow
    ranges.each do |range|
      if (range.variant && !range.model) || (range.opaque && (!range.model || range.variant.nil?))
        raise Error.new("cannot encode atlas block with missing model or variant")
      end
      faces = face_ids[range.faces] ||= face_ids.size
      size = range.max - range.min + 1
      last = rows.last?
      if last && (variant = range.variant) && (base = last.variant) && variant == base + last.repeat && size == last.size &&
         range.min == last.min + size * last.repeat && faces == last.faces && range.model == last.model && range.opaque == last.opaque
        rows[-1] = last.copy_with(repeat: last.repeat + 1)
      else
        rows << BlockRow.new(range.min, size, faces, range.model, range.variant, 1, range.opaque)
      end
    end
    {face_ids.keys, rows}
  end

  record Material, faces : Faces, model : String?, variant : Int32?, opaque : Bool

  class Atlas
    getter meshes = SceneModels::Table.new
    getter images = [] of Image
    getter blocks = {} of Int32 => Material
    @indices = {} of String => Int32

    def add(images : Array(Image)) : Faces?
      return [] of Int32 if images.empty?
      pixels = images.map { |image| String.new(image.pixels) }
      return if @indices.size + pixels.uniq.count { |p| !@indices.has_key?(p) } > MAX_TILES
      pixels.map_with_index do |key, i|
        @indices[key] ||= begin
          @images << images[i]
          @images.size - 1
        end
      end
    end

    def put(state : Int32, faces : Faces, model : String? = nil, variant : Int32? = nil, opaque : Bool = false)
      @blocks[state] = Material.new(faces, model, variant, opaque)
    end

    def put_mesh(state : Int32, images : Array(Image), cutout : Bool, quads : Array(SceneModels::Quad), opaque : Bool = false) : Bool
      indices = nil
      variant = @meshes.add?(cutout, quads) { !!(indices = add(images)) }
      if variant && (faces = indices)
        put(state, faces + Array.new(Math.max(0, 6 - faces.size), faces.first? || -1), "mesh", variant, opaque)
        return true
      end
      false
    end

    def ranges : Array(TileRange)
      ranges = [] of TileRange
      @blocks.keys.sort!.each do |state|
        material = @blocks[state]
        if (last = ranges.last?) && last.max == state - 1 && last.faces == material.faces && last.model == material.model && last.variant == material.variant && last.opaque == material.opaque
          ranges[-1] = TileRange.new(last.min, state, last.faces, last.model, last.variant, last.opaque)
        else
          ranges << TileRange.new(state, state, material.faces, material.model, material.variant, material.opaque)
        end
      end
      ranges
    end
  end

  def self.texture_path(name : String) : String
    "#{ASSETS}textures/#{name}.png"
  end

  private def self.cutout(image : Image) : Bool
    lo, hi = image.alpha_extrema
    lo < 128 <= hi
  end

  private def self.sprite(assets : Layers, name : String, animated : Bool = false, overlay_only : Bool = false, & : Image -> Bool) : Image?
    assets.texture_layers(texture_path(name)) do |image, meta, layer|
      next if overlay_only && layer != assets.overlay
      width = image.width
      next unless width.in?(16, 32, 64) && image.height >= width && (image.height % width).zero?
      next if !animated && (meta.has_key?("animation") || image.height != width)
      tile = image.crop(0, 0, width, width).resize(TILE, TILE)
      return tile if yield tile
    end
    nil
  end

  private def self.sprite(assets : Layers, name : String, animated : Bool = false, overlay_only : Bool = false) : Image?
    sprite(assets, name, animated, overlay_only) { true }
  end

  private def self.foliage(tile : Image) : Image
    Rules.multiply(tile, {145_u8, 189_u8, 89_u8, 255_u8})
  end

  private def self.water_tint(tile : Image) : Image
    result = Image.new(tile.width, tile.height)
    tile.height.times do |y|
      tile.width.times do |x|
        r, g, b, a = tile.pixel(x, y)
        result.set_pixel(x, y, {(r * 0.247).to_u8, (g * 0.463).to_u8, (b * 0.894).to_u8, a})
      end
    end
    result
  end

  private def self.authored_tile(assets : Layers, name : String, model : String?) : Image?
    base = name.lchop("@")
    if model == "fence" && base.starts_with?("fence/")
      if tile = sprite(assets, "block/" + base) { |image| cutout(image) }
        return tile
      end
      base = base.split('/').last.sub("_fence", "_planks")
    end
    if model == "composter" && base.starts_with?("composter/")
      if tile = sprite(assets, "block/" + base)
        return tile
      end
      base = base.split('/').last
      base = "composter_compost" if base.starts_with?("composter_compost")
    end
    pix = sprite(assets, "block/" + base, model.nil? || model == "lantern") do |image|
      case model
      when "glass", "pane"
        next true if base.ends_with?("_pane_top")
        lo, hi = image.alpha_extrema
        lo < 255 && hi > 0
      when "leaves", "crop", "cross", "rail", "lantern", "bars"
        cutout(image)
      else
        true
      end
    end
    return unless pix
    if (model == "glass" || (model == "pane" && !base.ends_with?("_pane_top"))) && !cutout(pix)
      low, high = pix.alpha_extrema
      if low < high
        i = 3
        while i < pix.pixels.size
          pix.pixels[i] = pix.pixels[i] == high ? 255_u8 : 0_u8
          i += 4
        end
      end
    end
    if base == "grass_block_side"
      if overlay = sprite(assets, "block/grass_block_side_overlay")
        pix.composite(foliage(overlay))
      end
      return pix
    end
    name.starts_with?("@") ? foliage(pix) : pix
  end

  private def self.authored(assets : Layers, atlas : Atlas, blocks : Array(Block))
    cache = {} of Tuple(String, String?) => Image?
    blocks.each do |block|
      name = block.name
      next if FLUIDS.includes?(name)
      legacy = Rules.legacy(name)
      plant_name, plant = Rules.plant(name)
      shape_name, shape = Rules.shapes(name)
      next unless legacy || plant || shape
      block.states do |state, props|
        next if atlas.blocks.has_key?(state)
        next if SCENE_BLOCKS.includes?(name) && name.ends_with?("_slab") && props["type"]? != "double"
        choices = [] of Tuple(Array(String), String?, Int32?)
        if rule = shape
          textures, variant = rule.call(props)
          choices << {textures, shape_name, variant}
        end
        choices << {(legacy || plant).not_nil!.call(props), plant_name, nil} if plant
        choices << {legacy.call(props), nil, nil} if legacy
        choices.each do |textures, model, variant|
          images = textures.compact_map do |name|
            key = {name, model}
            if cache.has_key?(key)
              cache[key]
            else
              cache[key] = authored_tile(assets, name, model)
            end
          end
          next unless images.size == textures.size
          indices = atlas.add(images) || raise Error.new("atlas is full at required terrain block #{name}")
          atlas.put(state, indices, model, variant)
          break
        end
      end
    end
  end

  private def self.chests(assets : Layers, atlas : Atlas, block : Block)
    full = assets.image(texture_path("entity/chest/normal")) { |image| image.width == 64 && image.height == 64 }
    return unless full
    images = (0...4).map do |i|
      tile = Image.new(TILE, TILE)
      tile.paste(full.crop(i * 14, 14, 14, 5))
      tile.paste(full.crop(i * 14, 34, 14, 9), 0, 5)
      tile
    end
    { {14, 0}, {28, 19} }.each do |x, y|
      tile = Image.new(TILE, TILE)
      tile.paste(full.crop(x, y, 14, 14))
      images << tile
    end
    indices = atlas.add(images) || raise Error.new("atlas is full at required chest textures")
    inset, span = 1.0 / 16, 14.0 / 16
    quads = (0...6).map do |side|
      points = SceneModels.corners(side, {inset, 0.0, inset}, {1 - inset, span, 1 - inset})
      {points.flat_map(&.to_a), [0.0, 0.0, 0.0, span, span, span, span, 0.0], side, nil.as(Int32?)}
    end
    variant = atlas.meshes.add?(false, quads) { true } || return
    headings = %w(east south west north)
    side_tiles = [3, 2, 1, 0]
    block.states do |state, props|
      next unless props["type"]? == "single"
      heading = headings.index(props["facing"]?) || next
      east, south, west, north = side_tiles.rotate(-heading)
      atlas.put(state, [east, west, 4, 5, south, north].map { |face| indices[face] }, "mesh", variant)
    end
  end

  private def self.scene(assets : Layers, atlas : Atlas, blocks : Array(Block))
    supported = blocks.select { |block| SCENE_BLOCKS.includes?(block.name) }
    supported += blocks.select { |block| block.name.ends_with?("_slab") && !SCENE_BLOCKS.includes?(block.name) }
    if chest = supported.find { |block| block.name == "chest" }
      chests(assets, atlas, chest)
    end
    supported.reject! { |block| block.name == "chest" }
    vanilla = assets.overlay ? Layers.new(assets.jar) : assets
    scene_layer(vanilla, atlas, supported)
    rejected = 0
    if assets.overlay
      atlas.meshes.limit_overlay_growth
      rejected = scene_layer(assets, atlas, supported)
      atlas.meshes.finish_overlay
    end
    unless atlas.meshes.variants.empty?
      puts "Scene models: #{atlas.meshes.variants.size} variants; #{rejected} overlay states kept their fallback."
    end
  end

  private def self.scene_layer(assets : Layers, atlas : Atlas, blocks : Array(Block), invisible : Set(Int32)? = nil,
                               states : Set(Int32)? = nil, opaque : Set(Int32)? = nil, layered : Bool = false) : Int32
    missing_only = !invisible.nil?
    sources = SceneModels::Sources.new(missing_only && !layered ? assets.jar : assets, infer_boundary: !missing_only)
    cubes = CubeModels::Sources.new(assets)
    textures = {} of Tuple(String, Int32) => Image?
    texture_overrides = Set(Tuple(String, Int32)).new
    rejected = 0
    blocks.each do |block|
      state_data = sources.blockstate(block.name)
      tint = block.name == "lily_pad"
      block.states do |state, props|
        next if invisible && (invisible.includes?(state) || (states ? !states.includes?(state) : atlas.blocks.has_key?(state)))
        begin
          if !missing_only && props["type"]? == "double"
            tiles = cubes.state_faces(cubes.selectors(block.name), props)
            if indices = atlas.add(tiles)
              atlas.put(state, indices)
            else
              rejected += 1
            end
            next
          end
          if missing_only && block.name == "pitcher_crop" && props["half"]? == "upper" && props["age"]?.in?("0", "1", "2")
            atlas.put_mesh(state, [] of Image, false, [] of SceneModels::Quad)
            next
          end
          quads, names = sources.parts(state_data, props)
          overridden = if layered && block.name.ends_with?(/_(bed|sign)$/)
                         modern_override?(assets, block.name, state_data, props)
                       else
                         !layered || sources.overridden?(block.name, state_data, props)
                       end
          images = names.compact_map do |reference|
            name = reference.lchop("@")
            water = block.name == "water_cauldron" && name == "block/water_still" && reference.starts_with?("@")
            power = block.name == "redstone_wire" && name.in?("block/redstone_dust_dot", "block/redstone_dust_line0", "block/redstone_dust_line1") ? props["power"].to_i : nil
            dry_foliage = block.name == "leaf_litter" && reference.starts_with?("@")
            key = {reference, power || (dry_foliage ? -4 : water ? -3 : tint ? -2 : -1)}
            image = textures.fetch(key) do
              tile = sprite(assets, name, true, overlay_only: true) if layered
              texture_overrides << key if tile
              tile ||= sprite(assets, name, true)
              if tile && water
                tile = water_tint(tile)
              elsif tile && tint
                tile = Rules.multiply(tile, {32_u8, 128_u8, 48_u8, 255_u8})
              elsif tile && power
                red = power == 0 ? 0.3 : power / 25.0 + 0.4
                green = Math.max(0.0, (power / 15.0) ** 2 * 0.7 - 0.5)
                tile = Rules.multiply(tile, {(red * 255).to_u8, (green * 255).to_u8, 0_u8, 255_u8})
              elsif tile && dry_foliage
                tile = Rules.multiply(tile, {163_u8, 114_u8, 67_u8, 255_u8})
              elsif tile && reference.starts_with?("@")
                tile = foliage(tile)
              end
              textures[key] = tile
            end
            overridden ||= texture_overrides.includes?(key)
            image
          end
          next unless overridden
          next if missing_only && names.empty? && !state_data.has_key?("multipart")
          alpha = images.any? { |image| cutout(image) }
          solid = false
          if opaque.try(&.includes?(state)) && images.all? { |image| image.alpha_extrema[0] >= 128 }
            if sides = SceneModels.full_cube_sides(quads)
              solid = true
              quads = quads.map_with_index { |(xyz, uv, slot, _), i| {xyz, uv, slot, sides[i].as(Int32?)} }
            end
          end
          rejected += 1 unless images.size == names.size && atlas.put_mesh(state, images, alpha, quads, solid)
        rescue SceneModels::Unsupported
          rejected += 1
        end
      end
    rescue SceneModels::Unsupported
      next
    end
    rejected
  end

  private def self.modern_override?(assets : Layers, name : String, data : Hash(String, JSON::Any), props : Props) : Bool
    overlay = assets.overlay || return false
    path = "#{ASSETS}blockstates/#{name}.json"
    return true if overlay.entries.has_key?(path) && !assets.skipped.includes?({overlay.label, path})
    SceneModels.entries(data, props).any? do |entry|
      model = CubeModels.resource(entry["model"]?)
      16.times.any? do
        next false unless model
        path = "#{ASSETS}models/#{model}.json"
        geometry = assets.object(path)
        overridden = overlay.entries.has_key?(path) && !assets.skipped.includes?({overlay.label, path})
        model = geometry.try(&.["parent"]?).try { |parent| CubeModels.resource(parent) }
        overridden
      end
    end
  end

  private def self.special(assets : Layers, atlas : Atlas, blocks : Array(Block), invisible : Set(Int32), *, legacy_overlay : Bool = false) : Nil
    source = SpecialBlocks.new(assets)
    blocks.each do |block|
      next if legacy_overlay && !block.name.ends_with?(/_(bed|sign)$/)
      block.states do |state, props|
        next if invisible.includes?(state) || (!legacy_overlay && atlas.blocks.has_key?(state))
        if material = source.material(block.name, props, legacy_overlay: legacy_overlay)
          quads, images = material
          atlas.put_mesh(state, images, images.any? { |image| cutout(image) }, quads)
        end
      end
    end
  end

  private def self.fluid_frames(assets : Layers, texture : String) : Frames?
    assets.texture_layers(texture_path("block/" + texture)) do |image, meta, _|
      width = image.width
      next unless width.in?(16, 32, 64) && (image.height % width).zero?
      count = image.height // width
      next unless 1 <= count <= 128
      raw_animation = meta["animation"]?
      animation = raw_animation ? raw_animation.as_h? : count == 1 ? {} of String => JSON::Any : nil
      next unless animation && animation.keys.all?(&.in?("frametime", "frames", "interpolate", "width", "height"))
      next unless {"width", "height"}.all? { |key| !animation.has_key?(key) || animation[key].as_i64? == width }
      raw_time = animation["frametime"]?
      default = raw_time ? raw_time.as_i64? : 1_i64
      raw_frames = animation["frames"]?
      frames = raw_frames ? raw_frames.as_a? : (0...count).map { |i| JSON::Any.new(i.to_i64) }
      next unless frames && 1 <= frames.size <= 256
      sequence = frames.compact_map do |entry|
        if entry.as_h?
          time_field = entry["time"]?
          index, time = entry["index"]?.try(&.as_i64?), time_field ? time_field.as_i64? : default
        else
          index, time = entry.as_i64?, default
        end
        {index.to_i, time.to_i} if index && time && 0 <= index < count && 1 <= time <= 1200
      end
      next unless sequence.size == frames.size
      # The renderer wraps one flow quadrant; a still texture uses the whole frame.
      size = texture.ends_with?("_flow") && width > TILE ? width // 2 : width
      indices = (sequence.map(&.[0]) + [0]).uniq.sort!
      tiles = indices.to_h { |i| {i, image.crop(0, i * width, size, size).resize(TILE, TILE)} }
      water = texture.starts_with?("water")
      if tiles.values.all? { |tile| lo, hi = tile.alpha_extrema; water ? 0 < lo <= hi < 255 : lo == 255 }
        return {tiles, sequence}
      end
    end
    nil
  end

  private def self.fluids(assets : Layers, atlas : Atlas, blocks : Array(Block)) : Hash(String, Animation)
    animations = {} of String => Animation
    blocks.each do |block|
      name = block.name
      next unless FLUIDS.includes?(name)
      still = fluid_frames(assets, name + "_still")
      flow = fluid_frames(assets, name + "_flow")
      next unless still && flow
      indices = atlas.add(still[0].values + flow[0].values) || raise Error.new("atlas is full at required #{name} textures")
      still_ids = still[0].keys.zip(indices[0, still[0].size]).to_h
      flow_ids = flow[0].keys.zip(indices[still[0].size..]).to_h
      block.states { |state, props| atlas.put(state, Rules.faces(flow_ids[0], still_ids[0]), name, props["level"].to_i) }
      { {"Still", still[1], still_ids}, {"Flow", flow[1], flow_ids} }.each do |suffix, sequence, ids|
        sequence = sequence * 2 if sequence.size == 1 && sequence[0][0] != 0
        animations[name + suffix] = sequence.map { |i, time| {ids[i], time} } if sequence.size > 1
      end
    end
    animations
  end

  private def self.exact(assets : Layers, atlas : Atlas, blocks : Array(Block), registry : JSON::Any) : Hash(String, Int32)
    sources = CubeModels::Sources.new(assets)
    vanilla = CubeModels::Sources.new(Layers.new(assets.jar)) if assets.overlay
    opaque = Set(Int32).new
    registry["opaque"].as_a.each { |entry| opaque.concat(entry[0].as_i..entry[1].as_i) }
    stats = Hash(String, Int32).new(0)
    blocks.each do |block|
      eligible = [] of Tuple(Int32, Props)
      block.states { |state, props| eligible << {state, props} if opaque.includes?(state) && !atlas.blocks.has_key?(state) }
      next if eligible.empty?
      begin
        images = cube_tiles(sources, block.name, eligible)
      rescue ex : CubeModels::Unsupported
        begin
          raise ex unless vanilla
          images = cube_tiles(vanilla, block.name, eligible)
        rescue fallback : CubeModels::Unsupported
          stats[fallback.message || "unsupported cube"] += 1
          next
        end
      end
      if indices = atlas.add(images)
        eligible.each_with_index { |(state, _), i| atlas.put(state, indices[i * 6, 6]) }
        stats["mapped states"] += eligible.size
        stats["mapped block types"] += 1
      else
        stats["tile limit"] += 1
      end
    end
    stats
  end

  private def self.cube_tiles(sources : CubeModels::Sources, name : String, states : Array(Tuple(Int32, Props))) : Array(Image)
    selectors = sources.selectors(name)
    states.flat_map { |_, props| sources.state_faces(selectors, props) }
  end

  private def self.item_sprite(assets : Layers, names : Array(String)?, animated : Bool = false) : Image?
    return unless names
    result = nil
    names.each do |name|
      tile = sprite(assets, name, animated) || return nil
      if current = result
        current.composite(tile)
      else
        result = tile
      end
    end
    result
  end

  private def self.shield_icon(assets : Layers) : Image?
    source = assets.image(texture_path("entity/shield/shield_base_nopattern")) { |image| image.width == 64 && image.height == 64 }
    return unless source
    icon = Image.new(TILE, TILE)
    icon.paste(source.crop(1, 1, 12, 22).resize(8, 14), 4, 1)
    icon
  end

  private def self.items(assets : Layers, atlas : Atlas, blocks : Array(Block))
    prefix = "#{ASSETS}items/"
    names = assets.jar.entries.keys.compact_map do |path|
      if path.starts_with?(prefix) && path.ends_with?(".json")
        name = path.lchop(prefix).rchop(".json")
        name if name != "air" && NAME.matches?(name)
      end
    end.to_set
    cubes = {} of String => Faces
    previews = {} of String => Int32
    icons = {} of String => Int32
    omitted = 0
    blocks.each do |block|
      next unless names.includes?(block.name)
      defaults = block.props.to_h do |key, vals|
        {key, key == "axis" ? "y" : vals.includes?("false") ? "false" : vals[0]}
      end
      terrain = nil
      block.states do |sid, props|
        next unless (material = atlas.blocks[sid]?) && material.faces.any? { |tile| tile >= 0 }
        terrain = material if terrain.nil? || props == defaults
      end
      if terrain
        if terrain.model.nil? && cubes.size < MAX_CUBES
          cubes[block.name] = terrain.faces
        elsif (tile = terrain.faces.first?) && tile >= 0
          previews[block.name] = tile
        end
      end
    end
    overlay = assets.overlay
    vanilla = Layers.new(assets.jar) if overlay
    sprites = ItemModels::Sources.new(assets, allow_preview: false)
    vanilla_sprites = ItemModels::Sources.new(vanilla, allow_preview: false) if vanilla
    models = ItemModels::Sources.new(assets)
    vanilla_models = ItemModels::Sources.new(vanilla) if vanilla
    names.to_a.sort_by do |name|
      if i = PREFERRED.index(name)
        {0, i, name}
      elsif overlay.try(&.entries.has_key?(texture_path("item/" + name))) || GEAR.matches?(name) ||
            {"_planks", "_log", "_wood", "_stem"}.any? { |suffix| name.ends_with?(suffix) } || name.in?("cobblestone", "stone", "dirt", "crafting_table")
        {1, 0, name}
      elsif cubes.has_key?(name) && (Rules.legacy(name) || Rules.shapes(name)[1])
        {2, 0, name}
      else
        {cubes.has_key?(name) ? 4 : 3, 0, name}
      end
    end.each do |name|
      tile = item_sprite(assets, sprites.textures(name))
      if !tile && overlay && overlay.entries.has_key?(texture_path("item/" + name)) &&
         !overlay.entries.has_key?("#{ASSETS}items/#{name}.json") && !overlay.entries.has_key?("#{ASSETS}models/item/#{name}.json")
        tile = sprite(assets, "item/" + name)
      end
      tile ||= item_sprite(vanilla, vanilla_sprites.textures(name)) if vanilla && vanilla_sprites
      tile ||= sprite(assets, "item/" + name, true)
      if !tile && (indices = cubes[name]?)
        tile = Rules.cube_icon(atlas.images[indices[2]], atlas.images[indices[4]], atlas.images[indices[0]])
      end
      unless tile || previews.has_key?(name)
        tile = item_sprite(assets, models.textures(name), true)
        tile ||= item_sprite(vanilla, vanilla_models.textures(name), true) if vanilla && vanilla_models
        tile ||= shield_icon(assets) if name == "shield"
      end
      next unless tile || previews.has_key?(name)
      index = if icons.size < MAX_ICONS
                tile ? atlas.add([tile]).try(&.first) || previews[name]? : previews[name]?
              end
      if index
        icons[name] = index
      else
        omitted += 1
      end
    end
    {icons, cubes, omitted, names.size}
  end

  def self.build(assets : Layers, output : String) : Nil
    registry = File.open(File.join(__DIR__, "states-#{assets.version}.json")) { |io| JSON.parse(io) }
    blocks = registry["blocks"].as_a.map do |row|
      Block.new(row[0].as_s, row[1].as_i, row[2].as_h.transform_values { |values| values.as_a.map(&.as_s) })
    end
    atlas = Atlas.new
    scene(assets, atlas, blocks)
    authored(assets, atlas, blocks)
    animations = fluids(assets, atlas, blocks)
    breaks = Rules::BREAK_STAGES.compact_map do |name|
      sprite(assets, "block/" + name) { |image| lo, hi = image.alpha_extrema; lo < 255 && hi > 0 }
    end
    break_indices = atlas.add(breaks) if breaks.size == 10
    stats = exact(assets, atlas, blocks, registry)
    invisible = Set(Int32).new
    registry["invisible"].as_a.each { |entry| invisible.concat(entry[0].as_i..entry[1].as_i) }
    opaque = Set(Int32).new
    registry["opaque"].as_a.each { |entry| opaque.concat(entry[0].as_i..entry[1].as_i) }
    generic_states = Set(Int32).new
    blocks.each do |block|
      block.states do |state, _|
        material = atlas.blocks[state]?
        generic_states << state if !material || (block.name.ends_with?("_stairs") && material.model.nil?)
      end
    end
    scene_layer(assets, atlas, blocks, invisible, generic_states, opaque)
    if assets.overlay
      special(assets, atlas, blocks, invisible, legacy_overlay: true)
      atlas.meshes.limit_overlay_growth
      scene_layer(assets, atlas, blocks, invisible, generic_states, opaque, layered: true)
      atlas.meshes.finish_overlay
    end
    special(assets, atlas, blocks, invisible)
    icons, cubes, omitted, item_count = items(assets, atlas, blocks)
    raise Error.new("client JAR did not yield supported terrain textures") if atlas.blocks.empty? || atlas.images.empty?
    ranges = atlas.ranges
    face_sets, state_rows = block_rows(ranges)
    columns = Math.max(Math.min(16, atlas.images.size), (atlas.images.size + MAX_ROWS - 1) // MAX_ROWS)
    rows = (atlas.images.size + columns - 1) // columns
    manifest = JSON.build do |json|
      json.object do
        json.field "protocol", assets.protocol
        json.field "tileSize", TILE
        json.field "columns", columns
        json.field "rows", rows
        json.field "registry", {max: registry["max"].as_i, blocks: blocks.map { |block| {block.start, block.name} }}
        json.field "invisible", registry["invisible"]
        json.field "faces", face_sets
        json.field "blocks", state_rows
        unless atlas.meshes.variants.empty?
          json.field "models", {quads: atlas.meshes.quads, variants: atlas.meshes.variants}
        end
        json.field "animations", animations
        json.field "itemIcons", icons
        json.field "itemBlocks", cubes
        json.field "breakStages", break_indices if break_indices
      end
    end
    raise Error.new("atlas manifest exceeds viewer limits") if manifest.bytesize + 1 > 4 * 1024 * 1024 || ranges.size > 65536
    sheet = Image.new(columns * TILE, rows * TILE)
    atlas.images.each_with_index { |image, i| sheet.paste(image, i % columns * TILE, i // columns * TILE) }
    png = File.join(output, "atlas.png")
    sheet.write_png(png)
    raise Error.new("atlas PNG exceeds viewer byte limit") if File.size(png) > 1024 * 1024
    File.write(File.join(output, "atlas.json"), manifest + '\n')
    visible = registry["max"].as_i + 1 - invisible.size
    mapped = atlas.blocks.count { |state, _| !invisible.includes?(state) }
    puts "Terrain: #{mapped}/#{visible} states mapped (excluding registry-invisible states), #{ranges.size} ranges in #{state_rows.size} rows, #{atlas.images.size} tiles."
    mapped_states = stats.delete("mapped states") || 0
    mapped_types = stats.delete("mapped block types") || 0
    gaps = stats.empty? ? "none" : stats.keys.sort!.map { |reason| "#{reason}: #{stats[reason]}" }.join(", ")
    puts "Exact cubes: #{mapped_states} states across #{mapped_types} block types; mesh fallback candidates: #{gaps}."
    covered_items = icons.size + cubes.count { |name, _| !icons.has_key?(name) }
    puts "Items: #{covered_items}/#{item_count} items mapped (excluding air); #{omitted} icons omitted at atlas capacity."
    if animations.size < 4
      puts "Liquid animations: #{animations.empty? ? "none" : animations.keys.join(", ")}; other liquids use a static frame when available."
    end
    puts "Break overlay unavailable: a complete set of 10 transparent sprites is required." unless break_indices
  end
end
