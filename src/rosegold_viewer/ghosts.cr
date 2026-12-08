require "json"
require "./minecraft_versions"
require "./session_overlay"

module RosegoldViewer
  private struct GhostPlacement(S)
    include Enumerable({Rosegold::Vec3i, String})

    def initialize(@source : S, @origin : Rosegold::Vec3i)
    end

    # Captures the block so it can run inside an `each_block` that captures its own.
    def each(&block : {Rosegold::Vec3i, String} ->) : Nil
      source = @source
      origin = @origin
      if source.responds_to?(:each_block)
        source.each_block do |position, state|
          next if state.responds_to?(:air?) && state.air?
          block.call({origin + position, state.to_s})
        end
      else
        source.each { |position, state| block.call({origin + position, state.to_s}) }
      end
    end
  end

  private class Ghosts
    include SessionOverlay

    private class LimitExceeded < Exception
    end

    MAX_GHOSTS   =     32_768
    MAX_SECTIONS =        512
    EMPTY        = 0xffff_u16
    MAX_SPARSE   =      2_048

    alias Position = Tuple(Int32, Int32, Int32)

    # *bytes* lists `count` little-endian (cell index, state) UInt16 pairs sorted by index, or,
    # above `MAX_SPARSE`, all 4096 cells with `EMPTY` where there is no ghost.
    record Section, count : Int32, bytes : Bytes

    getter version = 0_u32
    getter sections = Hash(Position, Section).new

    private alias Block = {UInt16, Array({String, Array(String)})}
    {% begin %}
      private STATE_TABLES = {
        {% for protocol, release in MINECRAFT_VERSIONS %}
          {{protocol}}_u32 => {{ read_file("#{__DIR__}/../../tools/states-#{release.id}.json") }},
        {% end %}
      }
    {% end %}

    @catalogs = Hash(UInt32, Hash(String, Block)).new

    # Returns the number of entries skipped for an unknown block state, or nil, changing nothing,
    # when the bot is not ready or the ghosts exceed `MAX_GHOSTS` cells or `MAX_SECTIONS` sections.
    def draw(blocks : Enumerable({Rosegold::Vec3i, String})) : Int32?
      synchronize
      return unless bot = @bot
      return unless connection = ready_connection(bot)
      world = bot.world
      generation = @world_generation
      protocol = connection.protocol_version
      catalog = catalog(protocol)
      air = Rosegold::MCData.for(protocol).air_states

      cells = Hash(Position, Hash(UInt16, UInt16)).new
      total = 0
      skipped = 0
      overflowed = false
      begin
        blocks.each do |entry|
          next if overflowed
          location, name = entry
          unless state = resolve(catalog, name)
            skipped += 1
            next
          end
          key = {location.x >> 4, location.y >> 4, location.z >> 4}
          index = ((location.y & 15) << 8 | (location.z & 15) << 4 | (location.x & 15)).to_u16
          if air.includes?(state)
            if (section = cells[key]?) && section.delete(index)
              total -= 1
              cells.delete(key) if section.empty?
            end
            next
          end
          section = cells[key]? || begin
            if cells.size == MAX_SECTIONS
              overflowed = true
              raise LimitExceeded.new
            end
            cells[key] = Hash(UInt16, UInt16).new
          end
          total += 1 unless section.has_key?(index)
          if total > MAX_GHOSTS
            overflowed = true
            raise LimitExceeded.new
          end
          section[index] = state
        end
      rescue LimitExceeded
        return
      end
      return if overflowed
      return unless @world_generation == generation && connection.same?(ready_connection(bot)) && world.same?(bot.world)

      sections = cells.transform_values { |section| encode(section) }
      return skipped if sections == @sections
      subscribe(bot.client, connection, world) unless @scope || sections.empty?
      unsubscribe if sections.empty?
      @sections = sections
      @version &+= 1
      skipped
    end

    def clear : Nil
      @world_generation &+= 1
      unless @sections.empty?
        @sections = Hash(Position, Section).new
        @version &+= 1
      end
      unsubscribe
    end

    # The viewer's state tables keep protocol property order, which minecraft-data's block list
    # does not for some blocks, such as chests.
    private def catalog(protocol : UInt32) : Hash(String, Block)
      @catalogs[protocol] ||= JSON.parse(STATE_TABLES[protocol]? || %({"blocks":[]}))["blocks"].as_a.to_h do |entry|
        name, first, properties = entry.as_a
        {name.as_s, {first.as_i.to_u16, properties.as_h.map { |key, values| {key, values.as_a.map(&.as_s)} }}}
      end
    end

    private def resolve(catalog : Hash(String, Block), text : String) : UInt16?
      text = text.strip.lchop("minecraft:")
      properties = Hash(String, String).new
      if open = text.index('[')
        return unless text.ends_with?(']')
        body = text[open + 1...-1]
        text = text[0, open].rstrip
        unless body.blank?
          body.split(',') do |pair|
            key, separator, value = pair.partition('=')
            key = key.strip
            return if separator.empty? || properties.has_key?(key)
            properties[key] = value.strip
          end
        end
      end
      return unless block = catalog[text]?

      first, states = block
      offset = 0
      stride = 1
      states.reverse_each do |name, values|
        value = properties.delete(name) || (values == ["true", "false"] ? "false" : values.first)
        return unless index = values.index(value)
        offset += index * stride
        stride *= values.size
      end
      return unless properties.empty?
      (first.to_i + offset).to_u16
    end

    private def encode(cells : Hash(UInt16, UInt16)) : Section
      count = cells.size
      io = IO::Memory.new(count > MAX_SPARSE ? 8192 : count * 4)
      if count > MAX_SPARSE
        4096.times { |index| io.write_bytes(cells[index.to_u16]? || EMPTY, IO::ByteFormat::LittleEndian) }
      else
        cells.keys.sort!.each do |index|
          io.write_bytes(index, IO::ByteFormat::LittleEndian)
          io.write_bytes(cells[index], IO::ByteFormat::LittleEndian)
        end
      end
      Section.new(count, io.to_slice)
    end
  end
end
