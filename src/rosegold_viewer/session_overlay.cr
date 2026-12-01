require "./protocol"

module RosegoldViewer
  private record OverlayScope, connection : Rosegold::Connection::Client, world : Rosegold::Dimension, unsubscribe : Array(Proc(Nil))

  # Script-drawn overlays last for one PLAY session in one world. Includers implement `clear`,
  # which must bump `@world_generation` and call `unsubscribe`.
  private module SessionOverlay
    @bot : Rosegold::Bot?
    @scope : OverlayScope?
    @world_generation = 0_u64
    @hook_id = UUID.random

    abstract def clear : Nil

    def bind(@bot : Rosegold::Bot) : Nil
      clear
    end

    def synchronize : Nil
      if (scope = @scope) && (bot = @bot)
        client = bot.client
        clear unless scope.connection.same?(client.connection?) && scope.connection.open? && scope.world.same?(bot.world) && client.current_protocol_state == Rosegold::ProtocolState::PLAY
      end
    end

    private def ready_connection(bot : Rosegold::Bot) : Rosegold::Connection::Client?
      client = bot.client
      connection = client.connection?
      connection if connection && RosegoldViewer.supports_protocol?(connection.protocol_version) && client.current_protocol_state == Rosegold::ProtocolState::PLAY && bot.spawned?
    end

    private def subscribe(client : Rosegold::Client, connection : Rosegold::Connection::Client, world : Rosegold::Dimension) : Nil
      scope = @scope = OverlayScope.new(connection, world, [] of Proc(Nil))
      hook(client, scope, Rosegold::Clientbound::Login) do
        clear if connection.same?(client.connection?) && client.current_protocol_state == Rosegold::ProtocolState::PLAY
      end
      hook(client, scope, Rosegold::Clientbound::Respawn) do
        clear if connection.same?(client.connection?) && client.current_protocol_state == Rosegold::ProtocolState::PLAY
      end
      hook(client, scope, Rosegold::Clientbound::StartConfiguration) do
        clear if connection.same?(client.connection?) && client.current_protocol_state == Rosegold::ProtocolState::CONFIGURATION
      end
      hook(client, scope, Rosegold::Clientbound::Transfer) do
        synchronize
      end
      hook(client, scope, Rosegold::Event::Disconnected) do |event|
        clear if connection.same?(client.connection?) && event.reason.same?(connection.close_reason)
      end
    end

    private def hook(client : Rosegold::Client, scope : OverlayScope, type : T.class, &block : T ->) : Nil forall T
      id = client.on(type, id: @hook_id) do |event|
        block.call(event) if @scope.try(&.unsubscribe).same?(scope.unsubscribe)
      rescue
        clear
      end
      scope.unsubscribe << -> { client.off(type, id); nil }
    end

    private def unsubscribe : Nil
      scope = @scope
      @scope = nil
      scope.try &.unsubscribe.each(&.call)
    end
  end
end
