import { meshRequest, restoreTextures, type WorkerRequest } from "./mesh-worker-protocol.js";
import type { TileSource } from "./terrain.js";

const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<WorkerRequest>) => void;
  postMessage: (result: unknown, transfer: Transferable[]) => void;
};
let textures: TileSource | null = null;
scope.onmessage = ({ data }) => {
  if ("textures" in data) {
    textures = restoreTextures(data.textures);
    return;
  }
  const result = meshRequest(data, textures);
  scope.postMessage(result, result.vertices.flatMap(vertices => vertices ? [vertices.buffer as ArrayBuffer] : []));
};
