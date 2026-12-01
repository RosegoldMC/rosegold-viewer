require "json"
require "./block_models"

module PackBuilder::Terrain
  alias Props = BlockModels::Props
  alias Quad = BlockModels::Quad
  alias Frames = Tuple(Hash(Int32, Image), Array(Tuple(Int32, Int32)))
  alias Animation = Array(Tuple(Int32, Int32))
  alias Color = Tuple(UInt8, UInt8, UInt8, UInt8)

  SCHEMA       =  2
  TILE         = 16
  MAX_SIDE     = 64
  MAX_TILES    = MAX_SIDE * MAX_SIDE
  MAX_ITEMS    = 2048
  MAX_JSON     = 4 * 1024 * 1024
  MAX_PNG      = 4 * 1024 * 1024
  OPAQUE       = 0
  CUTOUT       = 1
  TRANSLUCENT  = 2
  NAME         = /\A[a-z0-9_]{1,64}\z/
  RESOURCE     = /\A(?:minecraft:)?(?:block|item)\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\z/
  FLUIDS       = {"water", "lava"}
  BREAK_STAGES = (0...10).map { |i| "destroy_stage_#{i}" }
  CHESTS       = {"chest" => "normal", "trapped_chest" => "trapped", "ender_chest" => "ender"}
  # Vanilla skips faces between two of these blocks (HalfTransparentBlock and friends).
  SELF_CULLING = /\A(?:[a-z_]*glass|ice|frosted_ice|slime_block|honey_block|powder_snow|[a-z_]*copper_grate)\z/
  # Panes and bars skip a face only when both sides connect through it.
  BARS         = /(?:glass_pane|_bars)\z/
  GRASS_TINTED = %w(grass_block short_grass tall_grass fern large_fern potted_fern bush sugar_cane pink_petals wildflowers)
  FOLIAGE      = %w(oak_leaves jungle_leaves acacia_leaves dark_oak_leaves mangrove_leaves vine)
  FIXED_TINTS  = {"spruce_leaves" => 0x619961, "birch_leaves" => 0x80a755, "lily_pad" => 0x208030,
                  "water_cauldron" => 0x3f76e4, "attached_melon_stem" => 0xe0c71c, "attached_pumpkin_stem" => 0xe0c71c}
  HORIZONTAL = {"east" => 0, "west" => 1, "south" => 4, "north" => 5}
  FACE_SHADE = [0.6, 0.6, 1.0, 0.5, 0.8, 0.8]
  # Table limits the viewer enforces when it parses atlas.json (web/src/atlas.ts).
  VIEWER_LIMITS = {states: 65536, bindings: 65535, geometries: 8192, palettes: 65535, quads: 32768, references: 262144}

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

  record Binding, geometry : Int32, palette : Int32, tint : Int32, opaque : Int32, self_cull : Int32

  class Interned(T)
    getter values = [] of T
    @ids = {} of T => Int32

    def id(value : T) : Int32
      @ids[value] ||= begin
        @values << value
        @values.size - 1
      end
    end

    def size
      @values.size
    end
  end

  class Atlas
    getter images = [] of Image
    @indices = {} of String => Int32

    def add(images : Array(Image)) : Array(Int32)?
      pixels = images.map { |image| String.new(image.pixels) }
      return if @images.size + pixels.uniq.count { |key| !@indices.has_key?(key) } > MAX_TILES
      pixels.map_with_index do |key, i|
        @indices[key] ||= begin
          @images << images[i]
          @images.size - 1
        end
      end
    end

    def add!(images : Array(Image), what : String) : Array(Int32)
      add(images) || raise Error.new("atlas is full at #{what}")
    end
  end

  # Baked tables shared by the terrain and the item thumbnails.
  class Tables
    getter quads = Interned(Quad).new
    getter geometries = Interned(Array(Int32)).new
    getter palettes = Interned(Array(Int32)).new
    getter bindings = Interned(Binding).new
    getter states : Array(Int32)
    getter shapes = {} of Int32 => Tuple(Array(Quad), Array(Int32), Array(Int32), Int32)

    def initialize(count : Int32)
      @states = Array.new(count, -1)
    end

    def check_limits : Nil
      counts = {states: @states.size, bindings: @bindings.size, geometries: @geometries.size, palettes: @palettes.size,
                quads: @quads.size, references: @geometries.values.sum(&.size)}
      VIEWER_LIMITS.each do |key, limit|
        raise Error.new("atlas has #{counts[key]} #{key}, over the viewer's limit of #{limit}") if counts[key] > limit
      end
    end

    def bind(state : Int32, quads : Array(Quad), tiles : Array(Int32), layers : Array(Int32), tint : Int32, self_cull : Int32) : Nil
      geometry = @geometries.id(quads.map { |quad| @quads.id(quad) })
      palette = @palettes.id(tiles.zip(layers).flat_map { |tile, layer| [tile, layer] })
      binding = Binding.new(geometry, palette, tint, Terrain.opaque_faces(quads, layers), self_cull)
      @states[state] = @bindings.id(binding)
      @shapes[state] = {quads, tiles, layers, tint}
    end
  end

  def self.texture_path(name : String) : String
    "#{ASSETS}textures/#{name}.png"
  end

  # Classifies only the texels a face samples, as the client's FaceBakery does.
  def self.layer(image : Image, uv : Array(Float64)) : Int32
    us = {uv[0], uv[2], uv[4], uv[6]}
    vs = {uv[1], uv[3], uv[5], uv[7]}
    x0, y0 = us.min.floor.to_i.clamp(0, 15), vs.min.floor.to_i.clamp(0, 15)
    x1, y1 = us.max.ceil.to_i.clamp(x0 + 1, 16), vs.max.ceil.to_i.clamp(y0 + 1, 16)
    result = OPAQUE
    (y0...y1).each do |y|
      (x0...x1).each do |x|
        alpha = image.pixels[(y * image.width + x) * 4 + 3]
        return TRANSLUCENT if 0 < alpha < 255
        result = CUTOUT if alpha == 0
      end
    end
    result
  end

  # Faces a neighbour may hide: every cell of the face is covered by an opaque quad that culls toward it.
  def self.opaque_faces(quads : Array(Quad), layers : Array(Int32)) : Int32
    mask = 0
    6.times do |face|
      axis = face >> 1
      plane = face.even? ? 16.0 : 0.0
      covered = Array.new(256, false)
      quads.each do |quad|
        next unless quad.cull == face && layers[quad.slot] == OPAQUE && nearest(quad) == face
        points = quad.corners.each_slice(3).to_a
        next unless points.all? { |point| point[axis] == plane }
        a, b = {0, 1, 2}.reject(axis)
        a0, a1 = points.minmax_of(&.[a])
        b0, b1 = points.minmax_of(&.[b])
        rectangle = [{a0, b0}, {a0, b1}, {a1, b0}, {a1, b1}]
        flat = points.map { |point| {point[a], point[b]} }
        next unless flat.sort == rectangle.sort && a0 < a1 && b0 < b1
        next unless (0...4).all? { |i| p, q = flat[i], flat[(i + 1) % 4]; (p[0] == q[0]) != (p[1] == q[1]) }
        (a0.ceil.to_i.clamp(0, 16)...a1.floor.to_i.clamp(0, 16)).each do |i|
          (b0.ceil.to_i.clamp(0, 16)...b1.floor.to_i.clamp(0, 16)).each { |j| covered[i * 16 + j] = true }
        end
      end
      mask |= 1 << face if covered.all?
    end
    mask
  end

  private def self.first_frame(image : Image, meta : Hash(String, JSON::Any)) : Image?
    width = image.width
    return unless 1 <= width <= 512 && image.height >= width && (image.height % width).zero?
    frames = image.height // width
    index = 0_i64
    if animation = meta["animation"]?.try(&.as_h?)
      first = animation["frames"]?.try(&.as_a?).try(&.first?)
      if first
        raw = first.as_h?.try(&.["index"]?) || first
        index = raw.as_i64? || return
      end
    elsif frames != 1
      return
    end
    return unless 0 <= index < frames
    image.crop(0, index.to_i * width, width, width).resize(TILE, TILE)
  end

  def self.sprite(assets : Layers, name : String, & : Image -> Bool) : Image?
    assets.texture_layers(texture_path(name)) do |image, meta, _layer|
      tile = first_frame(image, meta)
      return tile if tile && yield tile
    end
    nil
  end

  def self.sprite(assets : Layers, name : String) : Image?
    sprite(assets, name) { true }
  end

  def self.multiply(tile : Image, color : Color) : Image
    result = Image.new(tile.width, tile.height)
    tile.height.times do |y|
      tile.width.times do |x|
        r, g, b, a = tile.pixel(x, y)
        result.set_pixel(x, y, {((r.to_i * color[0]) // 255).to_u8, ((g.to_i * color[1]) // 255).to_u8,
                                ((b.to_i * color[2]) // 255).to_u8, ((a.to_i * color[3]) // 255).to_u8})
      end
    end
    result
  end

  class Tints
    @grass : Int32
    @foliage : Int32
    @dry_foliage : Int32

    def initialize(assets : Layers)
      @grass = colormap(assets, "grass") || 0x91bd59
      @foliage = colormap(assets, "foliage") || 0x77ab2f
      @dry_foliage = colormap(assets, "dry_foliage") || 0xa0733a
    end

    # Plains: temperature 0.8, downfall 0.4. The viewer has no biome data.
    private def colormap(assets : Layers, name : String) : Int32?
      image = assets.image(Terrain.texture_path("colormap/" + name)) { |map| map.width == 256 && map.height == 256 }
      return unless image
      r, g, b, _ = image.pixel(51, 173)
      (r.to_i << 16) | (g.to_i << 8) | b.to_i
    end

    def for(name : String, props : Props, index : Int32 = 0) : Int32
      if name.in?("pink_petals", "wildflowers")
        return index == 1 ? @grass : -1
      end
      return -1 unless index == 0
      return @grass if GRASS_TINTED.includes?(name)
      return @foliage if FOLIAGE.includes?(name)
      return @dry_foliage if name == "leaf_litter"
      if color = FIXED_TINTS[name]?
        return color
      end
      case name
      when "redstone_wire"
        f = (props["power"]?.try(&.to_i) || 0).to_f32 / 15
        r = f * 0.6_f32 + (f > 0 ? 0.4_f32 : 0.3_f32)
        g = (f * f * 0.7_f32 - 0.5_f32).clamp(0_f32, 1_f32)
        b = (f * f * 0.6_f32 - 0.7_f32).clamp(0_f32, 1_f32)
        ((r * 255).floor.to_i << 16) | ((g * 255).floor.to_i << 8) | (b * 255).floor.to_i
      when "melon_stem", "pumpkin_stem"
        age = props["age"]?.try(&.to_i) || 0
        ((age * 32) << 16) | ((255 - age * 8) << 8) | (age * 4)
      else
        -1
      end
    end
  end

  def self.self_cull(name : String, props : Props) : Int32
    return 63 if SELF_CULLING.matches?(name)
    return 0 unless BARS.matches?(name)
    HORIZONTAL.sum { |direction, face| props[direction]? == "true" ? 1 << face : 0 } | 0b1100
  end

  class Baker
    getter tables : Tables
    getter stats = Hash(String, Int32).new(0)
    getter fallback = Hash(String, Int32).new(0)
    @sprites = {} of String => Image?

    def initialize(@assets : Layers, @atlas : Atlas, blocks : Array(Block), count : Int32, @invisible : Set(Int32))
      @tables = Tables.new(count)
      @tints = Tints.new(@assets)
      @sources = BlockModels::Sources.new(@assets)
      @vanilla = @assets.overlay ? BlockModels::Sources.new(Layers.new(@assets.jar)) : nil
      blocks.each { |block| bake(block) unless FLUIDS.includes?(block.name) }
    end

    # An inventory icon from a block model the item names directly, such as a fence's inventory model.
    def model_icon(reference : String, name : String, props : Props) : Image?
      baked = @sources.bake([BlockModels::Entry.new(reference, 0, 0, false)])
      return if baked.quads.empty?
      quads, images, _, tint = finish(baked, baked.textures.map { |texture| sprite(texture) }, name, props)
      Terrain.model_icon(quads, images, tint, @sources.model(reference).gui || BLOCK_GUI)
    rescue BlockModels::Unsupported
      nil
    end

    private def sprite(texture : BlockModels::Texture) : Image
      found = @sprites.fetch(texture.sprite) do
        @sprites[texture.sprite] = Terrain.sprite(@assets, texture.sprite)
      end
      found || raise BlockModels::Unsupported.new("missing or unsupported sprite #{texture.sprite}")
    end

    private def resolve(sources : BlockModels::Sources, selectors : BlockModels::Selectors, name : String, props : Props)
      baked = sources.bake(selectors.select(props))
      {baked, finish(baked, baked.textures.map { |texture| sprite(texture) }, name, props)}
    end

    # Splits texture slots by each face's render layer and resolves tint indices for this state.
    private def finish(baked : BlockModels::Baked, images : Array(Image), name : String, props : Props)
      slots = {} of Tuple(Int32, Int32) => Int32
      tint = -1
      quads = baked.quads.map do |quad|
        layer = baked.textures[quad.slot].translucent ? TRANSLUCENT : Terrain.layer(images[quad.slot], quad.uv)
        slot = slots[{quad.slot, layer}] ||= slots.size
        color = quad.tint >= 0 ? @tints.for(name, props, quad.tint) : -1
        tint = color if tint < 0
        quad.copy_with(slot: slot, tint: color >= 0 && color == tint ? 0 : -1)
      end
      raise BlockModels::Unsupported.new("too many texture and layer slots") if slots.size > BlockModels::MAX_SLOTS
      ordered = slots.keys
      {quads, ordered.map { |source, _| images[source] }, ordered.map { |_, layer| layer }, tint}
    end

    private def selectors(sources : BlockModels::Sources?, block : Block) : BlockModels::Selectors | BlockModels::Unsupported | Nil
      return unless sources
      sources.selectors(block.name, block.props)
    rescue ex : BlockModels::Unsupported
      ex
    end

    private def bake(block : Block) : Nil
      name = block.name
      primary = selectors(@sources, block)
      vanilla = selectors(@vanilla, block)
      results = {} of Int32 => Tuple(BlockModels::Baked, Tuple(Array(Quad), Array(Image), Array(Int32), Int32))
      properties = {} of Int32 => Props
      block.states do |state, props|
        if @invisible.includes?(state)
          @tables.bind(state, [] of Quad, [] of Int32, [] of Int32, -1, 0)
          @stats["empty (invisible)"] += 1
          next
        end
        properties[state] = props
        begin
          raise primary if primary.is_a?(BlockModels::Unsupported)
          results[state] = resolve(@sources, primary.not_nil!, name, props)
        rescue ex : BlockModels::Unsupported
          if (fallback = @vanilla) && vanilla.is_a?(BlockModels::Selectors)
            begin
              results[state] = resolve(fallback, vanilla, name, props)
              @stats["overlay model replaced by vanilla"] += 1
              next
            rescue BlockModels::Unsupported
            end
          end
          @fallback[ex.message || "unsupported"] += 1
        end
      end
      if results.values.none? { |baked, _| !baked.quads.empty? }
        unless results.empty?
          reason = CHESTS.has_key?(name) ? "chest" : "block entity without model geometry"
          @fallback[reason] += results.size
        end
        return
      end
      results.each do |state, (baked, finished)|
        props = properties[state]
        if baked.quads.empty?
          @tables.bind(state, [] of Quad, [] of Int32, [] of Int32, -1, 0)
          @stats["empty (#{baked.parts.zero? ? "no parts" : "no elements"})"] += 1
          next
        end
        quads, images, layers, tint = finished
        tiles = @atlas.add!(images, "terrain block #{name}")
        @tables.bind(state, quads, tiles, layers, tint, Terrain.self_cull(name, props))
        @stats["mapped"] += 1
      end
    end
  end

  private def self.chests(assets : Layers, atlas : Atlas, tables : Tables, blocks : Array(Block)) : Int32
    mapped = 0
    blocks.each do |block|
      texture = CHESTS[block.name]? || next
      full = assets.image(texture_path("entity/chest/#{texture}")) { |image| image.width == 64 && image.height == 64 }
      next unless full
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
      indices = atlas.add!(images, "#{block.name} textures")
      quads = (0...6).map do |side|
        corners = BlockModels.corners(side, {1.0, 0.0, 1.0}, {15.0, 14.0, 15.0}).flat_map(&.to_a)
        Quad.new(corners, [0.0, 0.0, 0.0, 14.0, 14.0, 14.0, 14.0, 0.0], side, side == 3 ? 3 : -1, -1, -1)
      end
      headings = %w(east south west north)
      block.states do |state, props|
        next unless props.fetch("type", "single") == "single" && tables.states[state] == -1
        heading = headings.index(props["facing"]?) || next
        east, south, west, north = [3, 2, 1, 0].rotate(-heading)
        tiles = [east, west, 4, 5, south, north].map { |face| indices[face] }
        tables.bind(state, quads, tiles, Array.new(6, CUTOUT), -1, 0)
        mapped += 1
      end
    end
    mapped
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

  private def self.fluids(assets : Layers, atlas : Atlas, blocks : Array(Block))
    animations = {} of String => Animation
    liquids = {} of String => Array(Int32)
    blocks.each do |block|
      name = block.name
      next unless FLUIDS.includes?(name)
      still = fluid_frames(assets, name + "_still")
      flow = fluid_frames(assets, name + "_flow")
      next unless still && flow
      indices = atlas.add!(still[0].values + flow[0].values, "required #{name} textures")
      still_ids = still[0].keys.zip(indices[0, still[0].size]).to_h
      flow_ids = flow[0].keys.zip(indices[still[0].size..]).to_h
      count = block.props.values.reduce(1) { |total, options| total * options.size }
      liquids[name] = [block.start, block.start + count - 1, still_ids[0], flow_ids[0]]
      { {"Still", still[1], still_ids}, {"Flow", flow[1], flow_ids} }.each do |suffix, sequence, ids|
        sequence = sequence * 2 if sequence.size == 1 && sequence[0][0] != 0
        animations[name + suffix] = sequence.map { |i, time| {ids[i], time} } if sequence.size > 1
      end
    end
    {liquids, animations}
  end

  private def self.resource(value : JSON::Any?) : String?
    if (name = value.try(&.as_s?)) && name.bytesize <= 256 && RESOURCE.matches?(name)
      name.lchop("minecraft:")
    end
  end

  private def self.item_model(assets : Layers, name : String) : String?
    model = assets.object("#{ASSETS}items/#{name}.json").try(&.["model"]?)
    reference = nil
    8.times do
      break unless model && model.as_h?
      case model["type"]?.try(&.as_s?).try(&.lchop("minecraft:"))
      when "model"
        reference = resource(model["model"]?)
        break
      when "select", "range_dispatch"
        model = model["fallback"]?
      when "condition"
        model = model["on_false"]?
      when "composite"
        model = model["models"]?.try(&.as_a?).try(&.first?)
      else
        break
      end
    end
    reference
  end

  private def self.item_sprite(assets : Layers, reference : String?) : Image?
    return unless reference && reference.starts_with?("item/")
    seen = Set(String).new
    layers = {} of String => JSON::Any
    until reference.in?("item/generated", "item/handheld", "item/handheld_rod")
      return if seen.size >= 16 || !seen.add?(reference)
      geometry = assets.object("#{ASSETS}models/#{reference}.json")
      return unless geometry && !geometry.has_key?("elements")
      if raw = geometry["textures"]?
        textures = raw.as_h? || return nil
        layers = textures.merge(layers)
      end
      reference = resource(geometry["parent"]?) || return nil
    end
    result = nil
    5.times do |i|
      value = layers["layer#{i}"]? || break
      tex = resource(value) || return nil
      tile = sprite(assets, tex) || return nil
      if current = result
        current.composite(tile)
      else
        result = tile
      end
    end
    result
  end

  # A block whose six faces each lie whole on the unit cube, for dropped-item cubes; tiles follow the viewer's default face UVs.
  # Translucent cubes are left to icons: dropped-item cubes draw with a cutout, unblended.
  private def self.cube_faces(quads : Array(Quad), tiles : Array(Int32), layers : Array(Int32), atlas : Atlas) : Array(Image)?
    return unless quads.size == 6 && !layers.includes?(TRANSLUCENT)
    faces = Array(Image?).new(6, nil)
    quads.each do |quad|
      points = quad.corners.each_slice(3).map { |p| {p[0], p[1], p[2]} }.to_a
      face = (0...6).find do |side|
        axis, plane = side >> 1, side.even? ? 16.0 : 0.0
        points.all? { |p| p[axis] == plane } && BlockModels.corners(side, {0.0, 0.0, 0.0}, {16.0, 16.0, 16.0}).all? { |c| points.includes?(c) }
      end
      return unless face && faces[face].nil? && quad.tint < 0
      faces[face] = oriented(quad, points, face, atlas.images[tiles[quad.slot]])
    end
    faces.map(&.not_nil!)
  end

  private def self.oriented(quad : Quad, points : Array(BlockModels::Vec), face : Int32, source : Image) : Image
    c0, c1, c3 = points[0], points[1], points[3]
    e1 = {c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]}
    e3 = {c3[0] - c0[0], c3[1] - c0[1], c3[2] - c0[2]}
    dot = ->(a : BlockModels::Vec, b : BlockModels::Vec) { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
    uv = quad.uv
    result = Image.new(TILE, TILE)
    TILE.times do |y|
      TILE.times do |x|
        p = BlockModels.face_point(face, x + 0.5, y + 0.5)
        d = {p[0] - c0[0], p[1] - c0[1], p[2] - c0[2]}
        t, s = dot.call(d, e1) / dot.call(e1, e1), dot.call(d, e3) / dot.call(e3, e3)
        u = uv[0] + t * (uv[2] - uv[0]) + s * (uv[6] - uv[0])
        v = uv[1] + t * (uv[3] - uv[1]) + s * (uv[7] - uv[1])
        result.set_pixel(x, y, source.pixel(u.floor.to_i.clamp(0, 15), v.floor.to_i.clamp(0, 15)))
      end
    end
    result
  end

  BLOCK_GUI = BlockModels::Gui.new({30.0, 225.0, 0.0}, {0.0, 0.0, 0.0}, {0.625, 0.625, 0.625})

  # The model's inventory view, ray cast per pixel. The GUI's mirrored axes show a 225 degree view from the north-west.
  def self.model_icon(quads : Array(Quad), images : Array(Image), tint : Int32, gui : BlockModels::Gui = BLOCK_GUI) : Image?
    rx, ry, rz = gui.rotation
    view = BlockModels.multiply(BlockModels.multiply(BlockModels.axis_matrix(0, rx), BlockModels.axis_matrix(1, -ry)), BlockModels.axis_matrix(2, -rz))
    sx, sy, sz = gui.scale
    tx, ty, tz = gui.translation
    projected = quads.compact_map do |quad|
      points = quad.corners.each_slice(3).map do |p|
        x, y, z = (p[0] - 8) * sx, (p[1] - 8) * sy, (p[2] - 8) * sz
        {view[0][0] * x + view[0][1] * y + view[0][2] * z - tx, view[1][0] * x + view[1][1] * y + view[1][2] * z + ty,
         view[2][0] * x + view[2][1] * y + view[2][2] * z + tz}
      end.to_a
      ax, ay = points[1][0] - points[0][0], points[1][1] - points[0][1]
      bx, by = points[2][0] - points[0][0], points[2][1] - points[0][1]
      next if ax * by - ay * bx <= 0
      direction = quad.shade.in?(0..5) ? quad.shade : nearest(quad)
      brightness = quad.shade == BlockModels::UNSHADED ? 1.0 : FACE_SHADE[direction]
      {points, quad, brightness}
    end
    return if projected.empty?
    icon = Image.new(TILE, TILE)
    drawn = false
    TILE.times do |py|
      TILE.times do |px|
        sx, sy = px + 0.5 - 8, 8 - (py + 0.5)
        hits = [] of Tuple(Float64, Color, Float64)
        projected.each do |points, quad, brightness|
          {% for tri in [{0, 1, 2}, {0, 2, 3}] %}
            a, b, c = points[{{tri[0]}}], points[{{tri[1]}}], points[{{tri[2]}}]
            area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
            if area.abs > 1e-9
              w1 = ((sx - a[0]) * (c[1] - a[1]) - (sy - a[1]) * (c[0] - a[0])) / area
              w2 = ((b[0] - a[0]) * (sy - a[1]) - (b[1] - a[1]) * (sx - a[0])) / area
              w0 = 1 - w1 - w2
              if w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6
                uv = quad.uv
                u = w0 * uv[{{tri[0]}} * 2] + w1 * uv[{{tri[1]}} * 2] + w2 * uv[{{tri[2]}} * 2]
                v = w0 * uv[{{tri[0]}} * 2 + 1] + w1 * uv[{{tri[1]}} * 2 + 1] + w2 * uv[{{tri[2]}} * 2 + 1]
                depth = w0 * a[2] + w1 * b[2] + w2 * c[2]
                color = images[quad.slot].pixel(u.floor.to_i.clamp(0, 15), v.floor.to_i.clamp(0, 15))
                hits << {depth, color, quad.tint >= 0 ? -brightness : brightness} if color[3] > 0
              end
            end
          {% end %}
        end
        next if hits.empty?
        r = g = b = a = 0.0
        hits.sort_by! { |hit| -hit[0] }.each do |_, color, signed|
          shade = signed.abs
          tr, tg, tb = 1.0, 1.0, 1.0
          if signed < 0 && tint >= 0
            tr, tg, tb = (tint >> 16 & 255) / 255.0, (tint >> 8 & 255) / 255.0, (tint & 255) / 255.0
          end
          alpha = color[3] / 255.0
          weight = (1 - a) * alpha
          r += weight * color[0] * tr * shade
          g += weight * color[1] * tg * shade
          b += weight * color[2] * tb * shade
          a += weight
          break if a > 0.99
        end
        next if a < 0.02
        icon.set_pixel(px, py, {(r / a).round.clamp(0, 255).to_u8, (g / a).round.clamp(0, 255).to_u8, (b / a).round.clamp(0, 255).to_u8, (a * 255).round.to_u8})
        drawn = true
      end
    end
    icon if drawn
  end

  private def self.nearest(quad : Quad) : Int32
    p = quad.corners
    ux, uy, uz = p[3] - p[0], p[4] - p[1], p[5] - p[2]
    vx, vy, vz = p[6] - p[0], p[7] - p[1], p[8] - p[2]
    n = {uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx}
    axis = (0..2).max_by { |i| n[i].abs }
    axis * 2 + (n[axis] > 0 ? 0 : 1)
  end

  private def self.items(assets : Layers, atlas : Atlas, baker : Baker, blocks : Array(Block))
    tables = baker.tables
    prefix = "#{ASSETS}items/"
    names = assets.jar.entries.keys.compact_map do |path|
      if path.starts_with?(prefix) && path.ends_with?(".json")
        name = path.lchop(prefix).rchop(".json")
        name if NAME.matches?(name)
      end
    end.to_set
    defaults = {} of String => Tuple(Int32, Props)
    blocks.each do |block|
      next unless names.includes?(block.name)
      wanted = block.props.to_h do |key, vals|
        {key, key == "axis" ? "y" : key == "facing" && vals.includes?("north") ? "north" : vals.includes?("false") ? "false" : vals[0]}
      end
      state = block.start
      block.states { |sid, props| state = sid if props == wanted }
      defaults[block.name] = {state, wanted}
    end
    cubes = {} of String => Array(Int32)
    icons = {} of String => Int32
    omitted = unsupported = 0
    names.to_a.sort!.each do |name|
      shape = defaults[name]?.try { |state, _| tables.shapes[state]? }
      reference = item_model(assets, name)
      tile = item_sprite(assets, reference)
      tint = shape.try(&.[3]) || -1
      if shape && (faces = cube_faces(shape[0], shape[1], shape[2], atlas))
        if cube = atlas.add(faces)
          cubes[name] = cube if cubes.size < MAX_ITEMS
        end
      end
      if reference && reference.starts_with?("block/")
        tile ||= baker.model_icon(reference, name, defaults[name]?.try(&.[1]) || Props.new)
      end
      if !tile && (overlay = assets.overlay) && overlay.entries.has_key?(texture_path("item/" + name)) &&
         !overlay.entries.has_key?("#{ASSETS}items/#{name}.json") && !overlay.entries.has_key?("#{ASSETS}models/item/#{name}.json")
        tile = sprite(assets, "item/" + name)
      end
      if shape
        tile ||= model_icon(shape[0], shape[1].map { |index| atlas.images[index] }, tint)
      end
      unless tile
        unsupported += 1
        next
      end
      if icons.size < MAX_ITEMS && (slot = atlas.add([tile]))
        icons[name] = slot[0]
      else
        omitted += 1
      end
    end
    {icons, cubes, omitted, unsupported}
  end

  private def self.number(io : IO, value : Float64) : Nil
    if value == value.round && value.abs < 1e9
      io << value.to_i64
    else
      io << value.round(4)
    end
  end

  private def self.write_manifest(io : IO, assets : Layers, registry : JSON::Any, blocks : Array(Block), columns : Int32, rows : Int32,
                                  tables : Tables, liquids, animations, icons, cubes, breaks : Array(Int32)?) : Nil
    head = JSON.build do |json|
      json.object do
        json.field "schema", SCHEMA
        json.field "protocol", assets.protocol
        json.field "tileSize", TILE
        json.field "columns", columns
        json.field "rows", rows
        json.field "registry", {max: registry["max"].as_i, blocks: blocks.map { |block| {block.start, block.name} }}
      end
    end
    io << head.rchop("}")
    io << %(,"states":[) << tables.states.join(',') << ']'
    io << %(,"bindings":[)
    tables.bindings.values.each_with_index do |binding, i|
      io << ',' if i > 0
      io << '[' << binding.geometry << ',' << binding.palette << ',' << binding.tint << ',' << binding.opaque << ',' << binding.self_cull << ']'
    end
    io << %(],"geometries":[)
    tables.geometries.values.each_with_index do |ids, i|
      io << ',' if i > 0
      io << '[' << ids.join(',') << ']'
    end
    io << %(],"palettes":[)
    tables.palettes.values.each_with_index do |entries, i|
      io << ',' if i > 0
      io << '[' << entries.join(',') << ']'
    end
    io << %(],"quads":[)
    tables.quads.values.each_with_index do |quad, i|
      io << ',' if i > 0
      io << '['
      (quad.corners + quad.uv).each_with_index do |value, j|
        io << ',' if j > 0
        number(io, value)
      end
      io << ',' << quad.slot << ',' << quad.cull << ',' << (quad.tint >= 0 ? 1 : 0) << ',' << quad.shade << ']'
    end
    io << ']'
    tail = JSON.build do |json|
      json.object do
        json.field "liquids", liquids
        json.field "animations", animations
        json.field "itemIcons", icons
        json.field "itemBlocks", cubes
        json.field "breakStages", breaks if breaks
      end
    end
    io << ',' << tail.lchop('{')
  end

  def self.build(assets : Layers, output : String) : Nil
    registry = File.open(File.join(__DIR__, "states-#{assets.version}.json")) { |io| JSON.parse(io) }
    blocks = registry["blocks"].as_a.map do |row|
      Block.new(row[0].as_s, row[1].as_i, row[2].as_h.transform_values { |values| values.as_a.map(&.as_s) })
    end
    invisible = Set(Int32).new
    registry["invisible"].as_a.each { |entry| invisible.concat(entry[0].as_i..entry[1].as_i) }
    count = registry["max"].as_i + 1
    atlas = Atlas.new
    baker = Baker.new(assets, atlas, blocks, count, invisible)
    tables = baker.tables
    chests = chests(assets, atlas, tables, blocks)
    liquids, animations = fluids(assets, atlas, blocks)
    breaks = BREAK_STAGES.compact_map do |name|
      sprite(assets, "block/" + name) { |image| lo, hi = image.alpha_extrema; lo < 255 && hi > 0 }
    end
    break_indices = atlas.add!(breaks, "break stages") if breaks.size == 10
    terrain_tiles = atlas.images.size
    icons, cubes, omitted, unsupported = items(assets, atlas, baker, blocks)
    raise Error.new("client JAR did not yield supported terrain textures") if baker.stats["mapped"].zero?
    tables.check_limits
    columns = Math.min(MAX_SIDE, Math.max(16, Math.sqrt(atlas.images.size).ceil.to_i))
    rows = Math.max(1, (atlas.images.size + columns - 1) // columns)
    raise Error.new("atlas exceeds #{MAX_SIDE}x#{MAX_SIDE} tiles") if rows > MAX_SIDE
    manifest = String.build do |io|
      write_manifest(io, assets, registry, blocks, columns, rows, tables, liquids, animations, icons, cubes, break_indices)
    end
    raise Error.new("atlas manifest exceeds viewer limits") if manifest.bytesize + 1 > MAX_JSON
    sheet = Image.new(columns * TILE, rows * TILE)
    atlas.images.each_with_index { |image, i| sheet.paste(image, i % columns * TILE, i // columns * TILE) }
    png = File.join(output, "atlas.png")
    sheet.write_png(png)
    raise Error.new("atlas PNG exceeds viewer byte limit") if File.size(png) > MAX_PNG
    File.write(File.join(output, "atlas.json"), manifest + '\n')
    stats = baker.stats
    fallback = baker.fallback
    fallback["chest"] -= chests
    fallback.delete("chest") if fallback["chest"] <= 0
    liquid_states = liquids.values.sum { |range| range[1] - range[0] + 1 }
    unmapped = tables.states.count(-1) - liquid_states
    puts "Terrain: #{stats["mapped"] + chests} modelled states, #{stats.select { |k, _| k.starts_with?("empty") }.values.sum} empty, " \
         "#{liquid_states} liquid, #{unmapped} fallback of #{count}; #{tables.bindings.size} bindings, #{tables.geometries.size} geometries, " \
         "#{tables.quads.size} quads, #{tables.palettes.size} palettes; #{terrain_tiles} terrain tiles, #{atlas.images.size} total (#{columns}x#{rows})."
    stats.each { |reason, total| puts "  #{reason}: #{total}" unless reason == "mapped" }
    fallback.to_a.sort_by! { |_, total| -total }.each { |reason, total| puts "  fallback, #{reason}: #{total}" }
    puts "Items: #{icons.size} icons, #{cubes.size} cube items; #{unsupported} without a supported model, #{omitted} omitted at atlas capacity."
    if animations.size < 4
      puts "Liquid animations: #{animations.empty? ? "none" : animations.keys.join(", ")}; other liquids use a static frame when available."
    end
    puts "Break overlay unavailable: a complete set of 10 transparent sprites is required." unless break_indices
  end
end
