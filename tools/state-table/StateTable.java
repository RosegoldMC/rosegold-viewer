import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.function.IntPredicate;
import net.minecraft.SharedConstants;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.Bootstrap;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.EntityBlock;
import net.minecraft.world.level.block.LiquidBlock;
import net.minecraft.world.level.block.RenderShape;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;

public class StateTable {
    public static void main(String[] args) throws IOException {
        SharedConstants.tryDetectVersion();
        Bootstrap.bootStrap();
        int max = Block.BLOCK_STATE_REGISTRY.size() - 1;
        BlockState[] states = new BlockState[max + 1];
        for (BlockState state : Block.BLOCK_STATE_REGISTRY) states[Block.getId(state)] = state;

        StringBuilder out = new StringBuilder();
        out.append("{\"protocol\":").append(SharedConstants.getProtocolVersion()).append(",\"max\":").append(max);
        // Cells the viewer may cull behind: full solid render, no block-entity art, no fluid.
        out.append(",\"opaque\":").append(ranges(max, id -> {
            BlockState state = states[id];
            return state.isSolidRender() && !(state.getBlock() instanceof EntityBlock) && state.getFluidState().isEmpty();
        }));
        out.append(",\"invisible\":").append(ranges(max, id -> {
            BlockState state = states[id];
            return state.getRenderShape() == RenderShape.INVISIBLE && !(state.getBlock() instanceof LiquidBlock);
        }));
        out.append(",\"blocks\":[\n");
        List<String> lines = new ArrayList<>();
        for (Block block : BuiltInRegistries.BLOCK) {
            StringBuilder line = new StringBuilder();
            line.append("[\"").append(BuiltInRegistries.BLOCK.getKey(block).getPath()).append("\",");
            line.append(Block.getId(block.getStateDefinition().getPossibleStates().getFirst())).append(",{");
            boolean first = true;
            for (Property<?> property : block.getStateDefinition().getProperties()) {
                if (!first) line.append(',');
                first = false;
                line.append('"').append(property.getName()).append("\":[");
                line.append(String.join(",", values(property)));
                line.append(']');
            }
            lines.add(line.append("}]").toString());
        }
        out.append(String.join(",\n", lines)).append("\n]}\n");
        Files.writeString(Path.of(args[0]), out);
    }

    private static <T extends Comparable<T>> List<String> values(Property<T> property) {
        List<String> names = new ArrayList<>();
        for (T value : property.getPossibleValues()) names.add('"' + property.getName(value) + '"');
        return names;
    }

    private static String ranges(int max, IntPredicate member) {
        StringBuilder out = new StringBuilder("[");
        int start = -1;
        for (int id = 0; id <= max + 1; id++) {
            boolean in = id <= max && member.test(id);
            if (in && start < 0) start = id;
            if (!in && start >= 0) {
                if (out.length() > 1) out.append(',');
                out.append('[').append(start).append(',').append(id - 1).append(']');
                start = -1;
            }
        }
        return out.append(']').toString();
    }
}
