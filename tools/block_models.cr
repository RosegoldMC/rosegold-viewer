require "json"
require "set"
require "./pack_assets"

# Bakes vanilla blockstate and block model JSON into quads, following the client's FaceBakery.
# Coordinates and UVs stay in model sixteenths; the viewer scales them when it meshes.
module PackBuilder::BlockModels
  class Unsupported < Exception
  end

  alias Props = Hash(String, String)
  alias Vec = Tuple(Float64, Float64, Float64)
  alias Matrix = Tuple(Vec, Vec, Vec)

  DIRECTIONS = %w(east west up down south north)
  STEPS      = [{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}]
  SPRITE     = /\A(?:minecraft:)?(?:block|item)\/[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*\z/
  MODEL      = /\A(?:minecraft:)?(?:block|item|builtin)\/[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*\z/
  MAX_FACES  = 128
  MAX_SLOTS  =  32
  MAX_DEPTH  =  32
  MAX_PARTS  =  64
  UNSHADED   =   6

  # `cull` is the state-rotated cullface or -1; `tint` is the tintindex or -1.
  # `shade` is -1 for the face normal, UNSHADED, or an override direction.
  record Quad, corners : Array(Float64), uv : Array(Float64), slot : Int32, cull : Int32, tint : Int32, shade : Int32
  record Texture, sprite : String, translucent : Bool
  record Baked, quads : Array(Quad), textures : Array(Texture), parts : Int32
  record Model, elements : Array(JSON::Any), textures : Hash(String, JSON::Any), gui : Gui?
  # The model's inventory view: rotation in degrees, translation in sixteenths, scale.
  record Gui, rotation : Vec, translation : Vec, scale : Vec
  record Entry, model : String, x : Int32, y : Int32, uvlock : Bool

  alias Condition = Proc(Props, Bool)

  class Selectors
    getter variants : Array(Tuple(Props, Entry))?
    getter parts : Array(Tuple(Condition?, Entry))?

    def initialize(@variants : Array(Tuple(Props, Entry))? = nil, @parts : Array(Tuple(Condition?, Entry))? = nil)
    end

    def select(props : Props) : Array(Entry)
      if variants = @variants
        found = variants.select { |wanted, _| wanted.all? { |key, value| props[key]? == value } }
        raise Unsupported.new("ambiguous or absent variant") unless found.size == 1
        [found[0][1]]
      else
        @parts.not_nil!.compact_map { |condition, entry| entry if condition.nil? || condition.call(props) }
      end
    end
  end

  class Sources
    @models = {} of String => Model
    @parts = {} of Entry => Baked
    @states = {} of Array(Entry) => Baked

    def initialize(@assets : Layers)
    end

    # `domain` holds the block's property values; multipart conditions must name only those.
    def selectors(block : String, domain : Hash(String, Array(String))) : Selectors
      data = @assets.object("#{ASSETS}blockstates/#{block}.json") || raise Unsupported.new("missing blockstate")
      if raw = data["variants"]?
        variants = raw.as_h? || raise Unsupported.new("invalid variants")
        raise Unsupported.new("too many variant selectors") if variants.size > 1024
        Selectors.new(variants: variants.map { |key, value| {BlockModels.variant_key(key), BlockModels.entry(value)} })
      elsif raw = data["multipart"]?
        parts = raw.as_a? || raise Unsupported.new("invalid multipart")
        raise Unsupported.new("too many multipart parts") if parts.size > 256
        Selectors.new(parts: parts.map do |part|
          rule = part.as_h? || raise Unsupported.new("invalid multipart part")
          condition = rule["when"]?.try { |value| BlockModels.condition(value, domain) }
          {condition, BlockModels.entry(rule["apply"]? || raise Unsupported.new("missing multipart apply"))}
        end)
      else
        raise Unsupported.new("blockstate has no variants or multipart")
      end
    end

    def bake(entries : Array(Entry)) : Baked
      @states[entries] ||= combine(entries)
    end

    private def combine(entries : Array(Entry)) : Baked
      raise Unsupported.new("too many selected parts") if entries.size > MAX_PARTS
      textures = [] of Texture
      quads = [] of Quad
      entries.each do |entry|
        part = @parts[entry] ||= bake_entry(entry)
        slots = part.textures.map do |texture|
          textures.index(texture) || begin
            textures << texture
            textures.size - 1
          end
        end
        part.quads.each { |quad| quads << quad.copy_with(slot: slots[quad.slot]) }
      end
      raise Unsupported.new("too many faces") if quads.size > MAX_FACES
      raise Unsupported.new("too many textures") if textures.size > MAX_SLOTS
      Baked.new(quads, textures, entries.size)
    end

    def model(name : String) : Model
      @models[name] ||= flatten(name)
    end

    private def flatten(start : String) : Model
      elements = nil
      gui = nil
      textures = {} of String => JSON::Any
      seen = Set(String).new
      name = start
      while name
        break if name.starts_with?("builtin/")
        raise Unsupported.new("cyclic or deep model inheritance") unless seen.size < MAX_DEPTH && seen.add?(name)
        data = @assets.object("#{ASSETS}models/#{name}.json") || raise Unsupported.new("missing model #{name}")
        if own = data["textures"]?
          variables = own.as_h? || raise Unsupported.new("invalid texture variables")
          textures = variables.merge(textures)
        end
        if own = data["elements"]?
          elements ||= own.as_a? || raise Unsupported.new("invalid elements")
        end
        gui ||= data["display"]?.try(&.as_h?).try(&.["gui"]?).try { |value| BlockModels.gui(value) }
        name = data["parent"]?.try { |parent| BlockModels.model_name(parent) }
      end
      elements ||= [] of JSON::Any
      raise Unsupported.new("oversized model") if elements.size > MAX_FACES || textures.size > 256
      Model.new(elements, textures, gui)
    end

    private def bake_entry(entry : Entry) : Baked
      model = model(entry.model)
      textures = [] of Texture
      quads = [] of Quad
      model.elements.each do |data|
        element = data.as_h? || raise Unsupported.new("invalid element")
        from = BlockModels.point(element["from"]?)
        to = BlockModels.point(element["to"]?)
        faces = element["faces"]?.try(&.as_h?) || raise Unsupported.new("missing element faces")
        rotation = element["rotation"]?.try { |value| BlockModels.element_rotation(value) }
        shade = -1
        shade = UNSHADED if element["shade"]?.try(&.raw) == false
        if override = element["shade_direction_override"]?
          shade = BlockModels.direction(override)
        end
        faces.each do |direction, raw_face|
          side = DIRECTIONS.index(direction) || raise Unsupported.new("invalid face direction")
          face = raw_face.as_h? || raise Unsupported.new("invalid face")
          texture = BlockModels.texture(model.textures, face["texture"]?)
          slot = textures.index(texture) || begin
            textures << texture
            textures.size - 1
          end
          corners = BlockModels.corners(side, from, to)
          uv = BlockModels.face_uv(face["uv"]?, side, from, to, BlockModels.quadrant(face["rotation"]?))
          if entry.uvlock && (entry.x != 0 || entry.y != 0)
            dest = BlockModels.turn_direction(side, entry.x, entry.y)
            uv = uv.each_slice(2).flat_map do |pair|
              point = BlockModels.turn(BlockModels.face_point(side, pair[0], pair[1]), entry.x, entry.y)
              BlockModels.projected_uv(dest, point).to_a
            end.to_a
          end
          if rotation
            corners = corners.map { |corner| BlockModels.rotate(corner, rotation) }
          end
          xyz = corners.flat_map do |corner|
            BlockModels.turn(corner, entry.x, entry.y).to_a.map do |value|
              raise Unsupported.new("face outside model bounds") unless -32 <= value <= 48
              BlockModels.round(value)
            end
          end
          cull = face["cullface"]?.try { |value| BlockModels.turn_direction(BlockModels.direction(value), entry.x, entry.y) } || -1
          tint = face["tintindex"]?.try(&.as_i64?).try(&.clamp(-1, 255).to_i) || -1
          shaded = shade.in?(-1, UNSHADED) ? shade : BlockModels.turn_direction(shade, entry.x, entry.y)
          quads << Quad.new(xyz, uv.map { |value| BlockModels.round(value) }, slot, cull, tint, shaded)
          raise Unsupported.new("too many faces") if quads.size > MAX_FACES
        end
      end
      Baked.new(quads, textures, 1)
    end
  end

  def self.gui(value : JSON::Any) : Gui?
    fields = value.as_h? || return
    vector = ->(key : String, default : Float64) do
      list = fields[key]?.try(&.as_a?)
      values = list.try(&.map { |raw| number(raw) })
      values && values.size == 3 && values.all? ? {values[0].not_nil!, values[1].not_nil!, values[2].not_nil!} : {default, default, default}
    end
    Gui.new(vector.call("rotation", 0.0), vector.call("translation", 0.0), vector.call("scale", 1.0))
  end

  def self.round(value : Float64) : Float64
    result = (value * 10000).round / 10000
    result == 0 ? 0.0 : result
  end

  def self.number(value : JSON::Any?) : Float64?
    case raw = value.try(&.raw)
    when Int64   then raw.to_f
    when Float64 then raw if raw.finite?
    end
  end

  def self.model_name(value : JSON::Any) : String
    text = value.as_s? || raise Unsupported.new("invalid model reference")
    raise Unsupported.new("unsupported model reference") unless text.bytesize <= 256 && MODEL.matches?(text)
    text.lchop("minecraft:")
  end

  def self.variant_key(key : String) : Props
    raise Unsupported.new("oversized variant selector") if key.bytesize > 512
    return Props.new if key.empty?
    pairs = key.split(',').map(&.split('=', 2))
    raise Unsupported.new("invalid variant selector") if pairs.any? { |pair| pair.size != 2 || pair.any?(&.empty?) }
    pairs.to_h { |pair| {pair[0], pair[1]} }
  end

  def self.entry(value : JSON::Any) : Entry
    if list = value.as_a?
      raise Unsupported.new("invalid weighted alternatives") if list.empty? || list.size > 64
      value = list.first
    end
    hash = value.as_h? || raise Unsupported.new("invalid model entry")
    x, y = turns(hash["x"]?), turns(hash["y"]?)
    lock = hash["uvlock"]?.try(&.raw) || false
    raise Unsupported.new("invalid UV lock") unless lock.is_a?(Bool)
    Entry.new(model_name(hash["model"]? || raise Unsupported.new("missing model")), x, y, lock)
  end

  def self.turns(value : JSON::Any?) : Int32
    return 0 unless value
    angle = number(value)
    raise Unsupported.new("unsupported state rotation") unless angle && angle.in?(0.0, 90.0, 180.0, 270.0)
    (angle // 90).to_i
  end

  def self.condition(value : JSON::Any, domain : Hash(String, Array(String)), depth : Int32 = 0) : Condition
    fields = value.as_h? || raise Unsupported.new("invalid multipart condition")
    raise Unsupported.new("oversized multipart condition") if depth > 8 || fields.size > 32
    tests = fields.map do |key, clause|
      if key.in?("OR", "AND")
        clauses = clause.as_a? || raise Unsupported.new("invalid multipart clauses")
        raise Unsupported.new("oversized multipart clauses") unless 1 <= clauses.size <= 64
        inner = clauses.map { |nested| condition(nested, domain, depth + 1) }
        key == "OR" ? Condition.new { |props| inner.any?(&.call(props)) } : Condition.new { |props| inner.all?(&.call(props)) }
      else
        text = clause.as_s? || clause.raw.to_s
        raise Unsupported.new("invalid multipart value") if text.empty? || text.bytesize > 512
        values = domain[key]? || raise Unsupported.new("unknown multipart property #{key[0, 64]}")
        # Each `|` alternative may be negated on its own, as in the client's KeyValueCondition terms.
        terms = text.split('|').map do |term|
          negated = term.starts_with?('!')
          value = negated ? term[1..] : term
          raise Unsupported.new("invalid multipart value") if value.empty?
          raise Unsupported.new("unknown multipart value #{key[0, 64]}=#{value[0, 64]}") unless values.includes?(value)
          {value, negated}
        end
        Condition.new { |props| terms.any? { |value, negated| (props[key]? == value) != negated } }
      end
    end
    Condition.new { |props| tests.all?(&.call(props)) }
  end

  def self.point(value : JSON::Any?) : Vec
    list = value.try(&.as_a?)
    raise Unsupported.new("invalid element vector") unless list && list.size == 3
    values = list.map do |raw|
      number = number(raw)
      raise Unsupported.new("element outside model bounds") unless number && -16 <= number <= 32
      number
    end
    {values[0], values[1], values[2]}
  end

  def self.direction(value : JSON::Any) : Int32
    text = value.as_s? || raise Unsupported.new("invalid direction")
    text = "down" if text == "bottom"
    DIRECTIONS.index(text) || raise Unsupported.new("invalid direction")
  end

  def self.quadrant(value : JSON::Any?) : Int32
    turns(value)
  end

  record Rotation, origin : Vec, matrix : Matrix, scale : Vec

  def self.element_rotation(value : JSON::Any) : Rotation
    fields = value.as_h? || raise Unsupported.new("invalid element rotation")
    origin = point(fields["origin"]? || JSON::Any.new([JSON::Any.new(8_i64), JSON::Any.new(8_i64), JSON::Any.new(8_i64)]))
    if axis = fields["axis"]?
      angle = number(fields["angle"]?) || raise Unsupported.new("invalid element rotation angle")
      raise Unsupported.new("invalid element rotation angle") unless -180 <= angle <= 180
      index = {"x", "y", "z"}.index(axis.as_s?) || raise Unsupported.new("invalid element rotation axis")
      matrix = axis_matrix(index, angle)
    else
      angles = {"x", "y", "z"}.map do |key|
        raw = fields[key]?
        raw ? (number(raw) || raise Unsupported.new("invalid element rotation angle")) : 0.0
      end
      raise Unsupported.new("invalid element rotation angle") unless angles.all? { |angle| -360 <= angle <= 360 }
      matrix = multiply(multiply(axis_matrix(2, angles[2]), axis_matrix(1, angles[1])), axis_matrix(0, angles[0]))
    end
    scale = {1.0, 1.0, 1.0}
    if fields["rescale"]?.try(&.raw) == true
      # Each input axis grows so its rotated basis vector reaches the block edge again.
      scale = {0, 1, 2}.map { |i| 1 / {0, 1, 2}.max_of { |j| matrix[j][i].abs } }
    end
    Rotation.new(origin, matrix, scale)
  end

  def self.axis_matrix(axis : Int32, degrees : Float64) : Matrix
    radians = degrees * Math::PI / 180
    c, s = Math.cos(radians), Math.sin(radians)
    case axis
    when 0 then { {1.0, 0.0, 0.0}, {0.0, c, -s}, {0.0, s, c} }
    when 1 then { {c, 0.0, s}, {0.0, 1.0, 0.0}, {-s, 0.0, c} }
    else        { {c, -s, 0.0}, {s, c, 0.0}, {0.0, 0.0, 1.0} }
    end
  end

  def self.multiply(a : Matrix, b : Matrix) : Matrix
    row = ->(r : Vec) { {r[0] * b[0][0] + r[1] * b[1][0] + r[2] * b[2][0], r[0] * b[0][1] + r[1] * b[1][1] + r[2] * b[2][1], r[0] * b[0][2] + r[1] * b[1][2] + r[2] * b[2][2]} }
    {row.call(a[0]), row.call(a[1]), row.call(a[2])}
  end

  def self.rotate(point : Vec, rotation : Rotation) : Vec
    o, m, s = rotation.origin, rotation.matrix, rotation.scale
    x, y, z = (point[0] - o[0]) * s[0], (point[1] - o[1]) * s[1], (point[2] - o[2]) * s[2]
    {m[0][0] * x + m[0][1] * y + m[0][2] * z + o[0],
     m[1][0] * x + m[1][1] * y + m[1][2] * z + o[1],
     m[2][0] * x + m[2][1] * y + m[2][2] * z + o[2]}
  end

  # Vertex order matches the client's FaceInfo, so a UV rotation shifts the corner list.
  def self.corners(face : Int32, lo : Vec, hi : Vec) : Array(Vec)
    x, y, z = lo
    a, b, c = hi
    case face
    when 0 then [{a, b, c}, {a, y, c}, {a, y, z}, {a, b, z}]
    when 1 then [{x, b, z}, {x, y, z}, {x, y, c}, {x, b, c}]
    when 2 then [{x, b, z}, {x, b, c}, {a, b, c}, {a, b, z}]
    when 3 then [{x, y, c}, {x, y, z}, {a, y, z}, {a, y, c}]
    when 4 then [{x, b, c}, {x, y, c}, {a, y, c}, {a, b, c}]
    else        [{a, b, z}, {a, y, z}, {x, y, z}, {x, b, z}]
    end
  end

  def self.face_uv(value : JSON::Any?, side : Int32, lo : Vec, hi : Vec, turns : Int32) : Array(Float64)
    if value
      list = value.as_a?
      raise Unsupported.new("invalid face UV") unless list && list.size == 4
      u, v, a, b = list.map do |raw|
        number = number(raw)
        raise Unsupported.new("face UV outside texture") unless number && 0 <= number <= 16
        number
      end
    else
      u, v = projected_uv(side, corners(side, lo, hi)[0])
      a, b = projected_uv(side, corners(side, lo, hi)[2])
      u, v, a, b = {u, v, a, b}.map(&.clamp(0.0, 16.0))
    end
    [[u, v], [u, b], [a, b], [a, v]].rotate(turns).flatten
  end

  def self.projected_uv(face : Int32, point : Vec) : Tuple(Float64, Float64)
    x, y, z = point
    case face
    when 0 then {16 - z, 16 - y}
    when 1 then {z, 16 - y}
    when 2 then {x, z}
    when 3 then {x, 16 - z}
    when 4 then {x, 16 - y}
    else        {16 - x, 16 - y}
    end
  end

  def self.face_point(face : Int32, u : Float64, v : Float64) : Vec
    case face
    when 0 then {16.0, 16 - v, 16 - u}
    when 1 then {0.0, 16 - v, u}
    when 2 then {u, 16.0, v}
    when 3 then {u, 0.0, 16 - v}
    when 4 then {u, 16 - v, 16.0}
    else        {16 - u, 16 - v, 0.0}
    end
  end

  def self.turn(point : Vec, x_turns : Int32, y_turns : Int32) : Vec
    x, y, z = point
    x_turns.times { y, z = z, 16 - y }
    y_turns.times { x, z = 16 - z, x }
    {x, y, z}
  end

  def self.turn_direction(face : Int32, x_turns : Int32, y_turns : Int32) : Int32
    dx, dy, dz = STEPS[face]
    x_turns.times { dy, dz = dz, -dy }
    y_turns.times { dx, dz = -dz, dx }
    STEPS.index!({dx, dy, dz})
  end

  # Face textures name a slot, with or without '#'. Slot values are a sprite, a '#' alias, or a sprite object.
  def self.texture(textures : Hash(String, JSON::Any), value : JSON::Any?) : Texture
    key = value.try(&.as_s?) || raise Unsupported.new("invalid face texture")
    key = key.lchop('#')
    seen = Set(String).new
    loop do
      raise Unsupported.new("unresolved texture #{key}") unless seen.size < MAX_DEPTH && seen.add?(key)
      raw = textures[key]? || raise Unsupported.new("unresolved texture #{key}")
      if text = raw.as_s?
        if text.starts_with?('#')
          key = text[1..]
          next
        end
        return Texture.new(sprite_name(text), false)
      end
      object = raw.as_h? || raise Unsupported.new("invalid texture value")
      sprite = object["sprite"]?.try(&.as_s?) || raise Unsupported.new("invalid texture value")
      return Texture.new(sprite_name(sprite), object["force_translucent"]?.try(&.raw) == true)
    end
  end

  def self.sprite_name(text : String) : String
    raise Unsupported.new("unsupported sprite #{text[0, 80]}") unless text.bytesize <= 256 && SPRITE.matches?(text)
    text.lchop("minecraft:")
  end
end
