require "json"
require "./session_overlay"

module RosegoldViewer
  private class Paths
    include SessionOverlay

    private MAX_PATHS  =          8
    private MAX_POINTS =        128
    private MAX_AXIS   = 30_000_000
    private SCALE      =        256

    private alias Point = Tuple(Int64, Int64, Int64)
    private alias Path = NamedTuple(name: String, color: UInt32, points: Array(Point))
    alias Snapshot = Hash(String, Path)

    getter snapshot = Snapshot.new

    def draw(name : String, points : Enumerable(T), color : UInt32) : Bool forall T
      return false unless valid_name?(name) && color <= 0xffffff_u32
      synchronize
      return false unless bot = @bot
      return false unless connection = ready_connection(bot)
      world = bot.world
      generation = @world_generation

      copy = [] of Point
      points.each do |point|
        return false if copy.size == MAX_POINTS
        return false unless point.is_a?(Rosegold::Vec3i | Rosegold::Vec3d)
        x = encode(point.x)
        y = encode(point.y)
        z = encode(point.z)
        return false unless x && y && z
        copy << {x, y, z}
      end
      return false unless @world_generation == generation && connection.same?(ready_connection(bot)) && world.same?(bot.world)

      if copy.empty?
        remove(name)
        return true
      end

      existing = @snapshot[name]?
      return false if !existing && @snapshot.size == MAX_PATHS
      total = @snapshot.values.sum { |path| path[:points].size }
      return false if total - (existing.try(&.[:points].size) || 0) + copy.size > MAX_POINTS

      path = {name: name, color: color, points: copy}
      return true if existing == path

      subscribe(bot.client, connection, world) unless @scope
      @snapshot = @snapshot.merge({name => path})
      true
    end

    def remove(name : String) : Nil
      return unless valid_name?(name) && @snapshot.has_key?(name)
      @snapshot = @snapshot.dup
      @snapshot.delete(name)
      unsubscribe if @snapshot.empty?
    end

    def clear : Nil
      @world_generation &+= 1
      @snapshot = Snapshot.new unless @snapshot.empty?
      unsubscribe
    end

    private def valid_name?(name : String) : Bool
      1 <= name.bytesize <= 32 && name.each_byte.all? do |byte|
        'A'.ord <= byte <= 'Z'.ord || 'a'.ord <= byte <= 'z'.ord || '0'.ord <= byte <= '9'.ord || byte == '_'.ord || byte == '-'.ord
      end
    end

    private def encode(axis : Int32 | Float64) : Int64?
      return unless -MAX_AXIS <= axis <= MAX_AXIS
      (axis.to_f64 * SCALE).round_away.to_i64
    end
  end
end
