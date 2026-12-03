require "./pack_assets"
require "./scene_models"

module PackBuilder
  class SpecialBlocks
    alias Material = Tuple(Array(SceneModels::Quad), Array(Image))
    alias Rect = Tuple(Int32, Int32, Int32, Int32)
    alias Box = Tuple(Float64, Float64, Float64, Float64, Float64, Float64)
    TEXTURES = ASSETS + "textures/"
    COLORS   = {
      "white" => 0xF9FFFE, "orange" => 0xF9801D, "magenta" => 0xC74EBD,
      "light_blue" => 0x3AB3DA, "yellow" => 0xFED83D, "lime" => 0x80C71F,
      "pink" => 0xF38BAA, "gray" => 0x474F52, "light_gray" => 0x9D9D97,
      "cyan" => 0x169C9C, "purple" => 0x8932B8, "blue" => 0x3C44AA,
      "brown" => 0x835432, "green" => 0x5E7C16, "red" => 0xB02E26, "black" => 0x1D1D21,
    }
    @images = {} of String => Image?
    @tiles = {} of Tuple(String, Int32, Int32, Rect, Int32?) => Image

    def initialize(@assets : Layers)
    end

    def self.material(assets : Layers, name : String, props : Hash(String, String)) : Material?
      new(assets).material(name, props)
    end

    def material(name : String, props : Hash(String, String), *, legacy_overlay : Bool = false) : Material?
      name = name.sub(/^minecraft:/, "")
      return if legacy_overlay && !name.ends_with?(/_(bed|sign)$/)
      quads = [] of SceneModels::Quad
      images = [] of Image
      boxes = [] of Box
      slots = [] of Int32
      if name.ends_with?("_sign")
        hanging = name.ends_with?("_hanging_sign")
        wall = name.includes?("_wall_")
        wood = name.sub(/_(wall_hanging|hanging|wall)?_?sign$/, "")
        legacy = "entity/signs/#{hanging ? "hanging/" : ""}#{wood}"
        paths = [{legacy, 64, 32}]
        paths << {"block/#{wood}_#{hanging ? "hanging_sign" : "sign"}", 32, 32} unless legacy_overlay
        source = source(paths, overlay_only: legacy_overlay)
        return unless source
        path, width, height = source
        rect = if path.starts_with?("entity/")
                 hanging ? {2, 14, 14, 10} : {2, 2, 24, 12}
               else
                 hanging ? {2, 16, 14, 10} : {0, 2, 24, 12}
               end
        slots = [tile(images, path, width, height, rect)] * 6
        z = wall ? 14.0 : 7.0
        boxes << (hanging ? {1.0, 0.0, z, 15.0, 10.0, z + 2} : {0.0, 9.3333, z, 16.0, 17.3333, z + 1.3333})
        unless wall
          boxes << (hanging ? {2.0, 10.0, 7.5, 3.0, 16.0, 8.5} : {7.3333, 0.0, 7.3333, 8.6667, 9.3333, 8.6667})
          boxes << {13.0, 10.0, 7.5, 14.0, 16.0, 8.5} if hanging
        end
      elsif name.ends_with?("_bed")
        color = name.rchop("_bed")
        head = props["part"]? == "head"
        if source([{"entity/bed/#{color}", 64, 64}], overlay_only: legacy_overlay)
          y = head ? 6 : 28
          slots = [tile(images, "entity/bed/#{color}", 64, 64, {6, y, 16, 16})] * 6
        else
          return if legacy_overlay
          part = head ? "head" : "foot"
          path = "block/#{color}_bed_#{part}_up"
          return unless source([{path, 16, 16}])
          slots = [tile(images, path, 16, 16, {0, 0, 16, 16})] * 6
        end
        boxes << {0.0, 3.0, 0.0, 16.0, 9.0, 16.0}
        leg_z = head ? 0.0 : 13.0
        boxes << {0.0, 0.0, leg_z, 3.0, 3.0, leg_z + 3}
        boxes << {13.0, 0.0, leg_z, 16.0, 3.0, leg_z + 3}
      elsif name.ends_with?("_banner")
        color = name.sub(/_wall_banner$|_banner$/, "")
        tint = COLORS[color]?
        return unless tint
        path = "entity/banner/base"
        return unless source([{path, 64, 64}])
        slots = [tile(images, path, 64, 64, {1, 1, 20, 40}, tint)] * 6
        wall = name.ends_with?("_wall_banner")
        z = wall ? 14.0 : 7.0
        boxes << {1.0, wall ? -13.0 : 2.0, z, 15.0, wall ? 13.6667 : 30.0, z + 0.5}
        boxes << {7.0, 0.0, 7.0, 9.0, 30.0, 9.0} unless wall
      elsif name.ends_with?("_head") || name.ends_with?("_skull")
        kind = name.sub(/_wall/, "").sub(/_head$|_skull$/, "")
        path = case kind
               when "player"                      then "entity/player/wide/steve"
               when "zombie"                      then "entity/zombie/zombie"
               when "creeper"                     then "entity/creeper/creeper"
               when "skeleton", "wither_skeleton" then "entity/skeleton/#{kind}"
               when "piglin"                      then "entity/piglin/piglin"
               when "dragon"                      then "entity/enderdragon/dragon"
               else                                    return
               end
        width = kind == "dragon" ? 256 : 64
        height = %w(creeper skeleton wither_skeleton).includes?(kind) ? 32 : width
        return unless source([{path, width, height}])
        slots = if kind == "dragon"
                  cube_tiles(images, path, width, height, 112, 30, 16, 16, 16)
                else
                  cube_tiles(images, path, width, height, 0, 0, 8, 8, 8)
                end
        boxes << (name.includes?("_wall_") ? {4.0, 4.0, 8.0, 12.0, 12.0, 16.0} : {4.0, 0.0, 4.0, 12.0, 8.0, 12.0})
      elsif name.ends_with?("shulker_box")
        color = name == "shulker_box" ? "" : "_#{name.rchop("_shulker_box")}"
        path = "entity/shulker/shulker#{color}"
        return unless source([{path, 64, 64}])
        slots = cube_tiles(images, path, 64, 64, 0, 0, 16, 12, 16)
        boxes << {0.0, 0.0, 0.0, 16.0, 16.0, 16.0}
      elsif name.ends_with?("copper_golem_statue")
        oxidation = %w(oxidized weathered exposed).find { |stage| name.includes?(stage) }
        path = "entity/copper_golem/copper_golem#{oxidation ? "_#{oxidation}" : ""}"
        return unless source([{path, 64, 64}])
        slots = cube_tiles(images, path, 64, 64, 0, 0, 8, 8, 8)
        boxes.concat([
          {4.0, 12.0, 4.0, 12.0, 20.0, 12.0},
          {5.0, 5.0, 5.0, 11.0, 12.0, 11.0},
          {2.0, 5.0, 6.0, 5.0, 12.0, 10.0},
          {11.0, 5.0, 6.0, 14.0, 12.0, 10.0},
          {5.0, 0.0, 6.0, 7.0, 5.0, 10.0},
          {9.0, 0.0, 6.0, 11.0, 5.0, 10.0},
          {7.0, 20.0, 7.0, 9.0, 23.0, 9.0},
        ])
      elsif name == "conduit"
        path = "entity/conduit/base"
        return unless source([{path, 32, 16}])
        slots = cube_tiles(images, path, 32, 16, 0, 0, 6, 6, 6)
        boxes << {5.0, 5.0, 5.0, 11.0, 11.0, 11.0}
      elsif name == "decorated_pot"
        path = "entity/decorated_pot/decorated_pot_side"
        return unless source([{path, 16, 16}])
        slots = [tile(images, path, 16, 16, {0, 0, 16, 16})] * 6
        boxes << {1.0, 0.0, 1.0, 15.0, 13.0, 15.0}
        boxes << {5.0, 13.0, 5.0, 11.0, 16.0, 11.0}
      elsif name.ends_with?("chest")
        kind = if name.includes?("copper")
                 stage = %w(oxidized weathered exposed).find { |value| name.includes?(value) }
                 "copper#{stage ? "_#{stage}" : ""}"
               elsif name == "ender_chest"
                 "ender"
               elsif name == "trapped_chest"
                 "trapped"
               elsif name == "chest"
                 "normal"
               else
                 return
               end
        type = props["type"]? || "single"
        return unless %w(single left right).includes?(type)
        path = "entity/chest/#{kind}#{type == "single" ? "" : "_#{type}"}"
        return unless source([{path, 64, 64}])
        slots = cube_tiles(images, path, 64, 64, 0, 19, type == "single" ? 14 : 15, 10, 14)
        boxes << {type == "right" ? 0.0 : 1.0, 0.0, 1.0, type == "left" ? 16.0 : 15.0, 14.0, 15.0}
      else
        return
      end
      boxes.each { |box| add_box(quads, box, slots) }
      orient(quads, name, props)
      {quads, images}
    rescue SceneModels::Unsupported
      nil
    end

    private def source(paths : Array(Tuple(String, Int32, Int32)), *, overlay_only : Bool = false) : Tuple(String, Int32, Int32)?
      @assets.archives.each do |layer|
        next if overlay_only && layer != @assets.overlay
        paths.each do |path, width, height|
          full = TEXTURES + path + ".png"
          next unless layer.entries.has_key?(full)
          key = "#{layer.label}:#{full}"
          image = @images[key] ||= layer.image(full)
          unless image && image.width.to_i64 * height == image.height.to_i64 * width
            @assets.skipped << {layer.label, full}
            next
          end
          @images[path] = image
          return {path, width, height}
        end
      end
      nil
    end

    private def tile(images : Array(Image), path : String, width : Int32, height : Int32, rect : Rect, tint : Int32? = nil) : Int32
      image = @tiles[{path, width, height, rect, tint}] ||= begin
        original = @images[path]? || raise SceneModels::Unsupported.new("missing special texture")
        x, y, w, h = rect
        unless x >= 0 && y >= 0 && x + w <= width && y + h <= height
          raise SceneModels::Unsupported.new("invalid special texture crop")
        end
        result = original.crop(x * original.width // width, y * original.height // height,
          Math.max(1, w * original.width // width), Math.max(1, h * original.height // height)).resize(16, 16)
        if tint
          16.times do |py|
            16.times do |px|
              r, g, b, a = result.pixel(px, py)
              result.set_pixel(px, py, {(r.to_i * ((tint >> 16) & 255) // 255).to_u8,
                                        (g.to_i * ((tint >> 8) & 255) // 255).to_u8, (b.to_i * (tint & 255) // 255).to_u8, a})
            end
          end
        end
        result
      end
      images.index(image) || begin
        images << image
        images.size - 1
      end
    end

    private def cube_tiles(images : Array(Image), path : String, width : Int32, height : Int32, u : Int32, v : Int32, w : Int32, h : Int32, d : Int32) : Array(Int32)
      [{u, v + d, d, h}, {u + d + w, v + d, d, h},
       {u + d, v, w, d}, {u + d + w, v, w, d},
       {u + d + w + d, v + d, w, h}, {u + d, v + d, w, h}].map do |rect|
        tile(images, path, width, height, rect)
      end
    end

    private def add_box(quads : Array(SceneModels::Quad), box : Box, slots : Array(Int32)) : Nil
      x, y, z, a, b, c = box
      6.times do |side|
        xyz = SceneModels.corners(side, {x / 16, y / 16, z / 16}, {a / 16, b / 16, c / 16}).flat_map(&.to_a)
        quads << {xyz, [0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 1.0, 0.0], slots[side], nil}
      end
    end

    private def orient(quads : Array(SceneModels::Quad), name : String, props : Hash(String, String)) : Nil
      facing = props["facing"]?
      degrees = if rotation = props["rotation"]?.try(&.to_i?)
                  skull = name.ends_with?("_head") || name.ends_with?("_skull")
                  -rotation * 22.5 + (skull ? 0 : 180)
                else
                  {"north" => 0.0, "east" => 90.0, "south" => 180.0, "west" => 270.0}[facing]? || 0.0
                end
      angle = degrees * Math::PI / 180
      c, s = Math.cos(angle), Math.sin(angle)
      quads.each do |xyz, _, _, _|
        4.times do |vertex|
          offset = vertex * 3
          x, y, z = xyz[offset] - 0.5, xyz[offset + 1] - 0.5, xyz[offset + 2] - 0.5
          if name.ends_with?("shulker_box")
            case facing
            when "down"  then y, z = -y, -z
            when "north" then y, z = z, -y
            when "south" then y, z = -z, y
            when "east"  then x, y = y, -x
            when "west"  then x, y = -y, x
            end
            xyz[offset], xyz[offset + 1], xyz[offset + 2] = x + 0.5, y + 0.5, z + 0.5
          else
            xyz[offset] = (x * c - z * s + 0.5).round(4) + 0.0
            xyz[offset + 2] = (x * s + z * c + 0.5).round(4) + 0.0
          end
        end
      end
    end
  end
end
