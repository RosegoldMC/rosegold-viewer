require "./pack_assets"

module PackBuilder
  module ItemModels
    RESOURCE = /\A(?:minecraft:)?(?:block|item)\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\z/
    NAME     = /\A[a-z0-9_-]+\z/
    BASES    = %w(item/generated item/handheld item/handheld_rod)

    def self.resource(value : JSON::Any?) : String?
      text = value.try(&.as_s?)
      text.lchop("minecraft:") if text && text.size <= 256 && RESOURCE.matches?(text)
    end

    class Sources
      def initialize(@assets : Layers, *, @allow_preview : Bool = true)
      end

      def textures(name : String) : Array(String)?
        return nil unless name.size <= 256 && NAME.matches?(name)
        root = @assets.object("#{ASSETS}items/#{name}.json").try(&.["model"]?)
        remaining = [128]
        resolve(root, 0, remaining)
      end

      private def resolve(value : JSON::Any?, depth : Int32, remaining : Array(Int32)) : Array(String)?
        return nil if depth >= 16 || remaining[0] <= 0
        remaining[0] -= 1
        node = value.try(&.as_h?)
        return nil unless node
        case node["type"]?.try(&.as_s?).try(&.lchop("minecraft:"))
        when "model"
          reference = ItemModels.resource(node["model"]?)
          model_textures(reference) if reference
        when "select", "range_dispatch"
          if result = resolve(node["fallback"]?, depth + 1, remaining)
            return result
          end
          branches = (node["cases"]? || node["entries"]?).try(&.as_a?)
          return nil unless branches && branches.size <= 128
          branches.each do |branch|
            result = resolve(branch.as_h?.try(&.["model"]?), depth + 1, remaining)
            return result if result
          end
          nil
        when "condition"
          resolve(node["on_false"]?, depth + 1, remaining) || resolve(node["on_true"]?, depth + 1, remaining)
        when "composite"
          branches = node["models"]?.try(&.as_a?)
          return nil unless branches && branches.size <= 128
          branches.each do |branch|
            result = resolve(branch, depth + 1, remaining)
            return result if result
          end
          nil
        end
      end

      private def model_textures(start : String) : Array(String)?
        textures = {} of String => JSON::Any
        seen = Set(String).new
        reference = start
        loop do
          break if BASES.includes?(reference)
          return nil if seen.size >= 32 || !seen.add?(reference)
          model = @assets.object("#{ASSETS}models/#{reference}.json")
          return nil unless model
          if raw = model["textures"]?
            own = raw.as_h?
            return nil unless own && own.size <= 128
            textures = own.merge(textures)
            return nil if textures.size > 128
          end
          parent = model["parent"]?
          break unless parent
          reference = ItemModels.resource(parent) || return nil
        end
        if textures.has_key?("layer0")
          layers = [] of String
          5.times do |index|
            value = textures["layer#{index}"]? || break
            layers << (texture_ref(textures, value) || return nil)
          end
          return layers
        end
        return nil unless @allow_preview
        keys = (%w(particle all) + textures.keys).uniq
        keys.each do |key|
          texture = texture_ref(textures, textures[key]?)
          return [texture] if texture
        end
        nil
      end

      private def texture_ref(textures : Hash(String, JSON::Any), value : JSON::Any?) : String?
        seen = Set(String).new
        while (text = value.try(&.as_s?)) && text.starts_with?('#')
          return nil if seen.size >= 32 || !seen.add?(text)
          value = textures[text[1..]]?
        end
        ItemModels.resource(value)
      end
    end
  end
end
