import { cameraMatrix, type Vec3 } from "./camera.js";
import { RenderQuality, RENDER_IDLE_RECOVERY_MS } from "./render-quality.js";
import { sky } from "./atmosphere.js";
import { CameraSampler } from "./camera-sampler.js";
import { TerrainScene } from "./terrain-scene.js";
import { PendingSections, type SectionJob } from "./pending-sections.js";
import { MeshWorkerClient, type MeshWorker } from "./mesh-worker-client.js";
import type { EntityLayer } from "./entity-layer.js";
import type { Atlas } from "./atlas.js";
import { BREAK_STAGES, TILE_SIZE } from "./atlas.js";
import { FIRST_LIQUID_MATERIAL, FLOW_TOP_MATERIAL_OFFSET, LIQUID_SPRITES, liquidFrameAt } from "./liquid.js";
import { SectionBatch, sameRegion } from "./section-batch.js";
import { CUBE_VERTICES, type Terrain, VERTEX_POSITION_SCALE, VERTEX_UV_SCALE, fillCube, type SectionPosition } from "./terrain.js";

export type { SectionPosition, Vec3 };
export type RendererStatus = "ready" | "unavailable" | "lost";

export interface PathOverlay {
  readonly name: string;
  readonly color: number;
  readonly points: readonly Vec3[];
}

export interface BreakingBlock {
  readonly position: readonly [number, number, number];
  readonly stage: number;
}

export interface RendererOptions {
  airStateIds: Iterable<number>;
  onStatus?: (status: RendererStatus) => void;
  onTextureStatus?: (textured: boolean) => void;
  onBreakingDrawn?: (drawn: boolean) => void;
  clock?: () => number;
  meshBudgetMs?: number;
  workerFactory?: () => MeshWorker | null;
}

export interface MeshWork {
  readonly cpuMs: number;
  readonly uploadBytes: number;
  readonly jobs: number;
  readonly outstanding: number;
  readonly maxJobMs: number;
  readonly overruns: number;
}

interface Pipeline {
  program: WebGLProgram;
  camera: WebGLUniformLocation;
  offset: WebGLUniformLocation;
  textured: WebGLUniformLocation;
  atlasSize: WebGLUniformLocation;
  atlas: WebGLUniformLocation;
  overlay: WebGLUniformLocation;
  positionScale: WebGLUniformLocation;
  uvScale: WebGLUniformLocation;
  water: WebGLUniformLocation;
  liquidFrames: WebGLUniformLocation;
  ghostAlpha: WebGLUniformLocation;
  ghostTint: WebGLUniformLocation;
}


const breakVertexStride = 10 * Float32Array.BYTES_PER_ELEMENT;
const pathVertexStride = 6 * Float32Array.BYTES_PER_ELEMENT;
export const GHOST_ALPHA = 0.35;
const missingTint = [0.55, 0.85, 1, 0.35] as const;
const conflictTint = [1, 0.15, 0.1, 0.6] as const;
const conflictTintAlpha = Number.isInteger(conflictTint[3]) ? conflictTint[3].toFixed(1) : String(conflictTint[3]);

const vertexSource = `#version 300 es
layout(location = 0) in vec3 a_position;
layout(location = 1) in vec3 a_color;
layout(location = 2) in vec2 a_corner;
layout(location = 3) in vec2 a_tile;
layout(location = 4) in float a_material;
layout(location = 5) in float a_darkness;
layout(location = 6) in float a_mark;
uniform mat4 u_camera;
uniform vec3 u_offset;
uniform float u_positionScale;
uniform float u_uvScale;
out vec3 v_color;
out float v_shade;
out vec2 v_local;
flat out vec2 v_tile;
flat out float v_material;
flat out float v_mark;
out highp vec3 v_relative;
void main() {
  v_relative = a_position / u_positionScale + u_offset;
  gl_Position = u_camera * vec4(v_relative, 1.0);
  gl_PointSize = 7.0;
  v_color = a_color;
  v_shade = 1.0 - a_darkness;
  v_local = a_corner / u_uvScale * ${TILE_SIZE}.0;
  v_tile = a_tile;
  v_material = a_material;
  v_mark = a_mark;
}`;

const fragmentSource = `#version 300 es
precision highp float;
in highp vec3 v_relative;
const vec3 sky = vec3(${sky.join(", ")});
in vec3 v_color;
in float v_shade;
in vec2 v_local;
flat in vec2 v_tile;
flat in float v_material;
flat in float v_mark;
uniform bool u_textured;
uniform bool u_water;
uniform bool u_overlay;
uniform vec2 u_atlasSize;
uniform sampler2D u_atlas;
uniform vec4 u_liquidFrames[${LIQUID_SPRITES.length}];
uniform float u_ghostAlpha;
uniform vec4 u_ghostTint;
out vec4 color;
vec4 tileSample(vec2 tile, vec2 local, float level) {
  float inset = 0.5 * exp2(level);
  vec2 texel = tile * ${TILE_SIZE}.0 + clamp(local, inset, ${TILE_SIZE}.0 - inset);
  return textureLod(u_atlas, texel / u_atlasSize, level);
}
vec4 terrainSample(vec2 tile, vec2 local) {
  vec2 dx = dFdx(v_local), dy = dFdy(v_local);
  vec2 width = clamp(abs(dx) + abs(dy), 0.0001, 1.0);
  vec2 edge = floor(local + 0.5);
  vec2 sharp = edge + clamp((local - edge) / width, -0.5, 0.5);
  float span = max(dot(dx, dx), dot(dy, dy));
  float lod = clamp(0.5 * log2(max(span, 1.0)), 0.0, ${Math.log2(TILE_SIZE)}.0);
  float level = floor(lod);
  vec4 filtered = tileSample(tile, level == 0.0 ? sharp : local, level);
  if (lod > level) filtered = mix(filtered, tileSample(tile, local, level + 1.0), fract(lod));
  if (v_material == 1.0 && filtered.a < 0.999) {
    vec4 base = tileSample(tile, floor(local) + 0.5, 0.0);
    float coverage = smoothstep(0.5, 0.7, filtered.a) * smoothstep(0.0, 1.0, lod);
    vec3 solid = min(filtered.rgb / max(filtered.a, 0.5), vec3(1.0));
    return mix(base, vec4(solid, 1.0), coverage);
  }
  return filtered;
}
vec4 surface() {
  if (u_overlay) {
    if (!u_textured || v_tile.x > 254.5) discard;
    vec4 stage = tileSample(v_tile, floor(v_local) + 0.5, 0.0);
    if (stage.a < 0.004) discard;
    return stage;
  }
  if (u_textured && v_tile.x < 254.5) {
    vec2 tile = v_tile;
    vec2 local = v_local;
    if (v_material >= ${FIRST_LIQUID_MATERIAL}.0) {
      int sprite = int(v_material) - ${FIRST_LIQUID_MATERIAL};
      if (sprite >= ${FLOW_TOP_MATERIAL_OFFSET}) {
        sprite -= ${FLOW_TOP_MATERIAL_OFFSET};
        local = fract(local / ${TILE_SIZE}.0) * ${TILE_SIZE}.0;
      }
      vec4 frame = u_liquidFrames[sprite];
      if (all(equal(frame.xy, v_tile))) tile = frame.zw;
    }
    vec4 sampled = terrainSample(tile, local);
    if (u_water) {
      if (sampled.a < 0.004) discard;
      vec3 normal = normalize(cross(dFdx(v_relative), dFdy(v_relative)));
      float grazing = 1.0 - clamp(abs(dot(normal, normalize(v_relative))), 0.0, 1.0);
      float reflection = 0.42 * abs(normal.y) * pow(grazing, 4.0);
      vec3 water = sampled.rgb * vec3(0.247, 0.463, 0.894) * v_shade;
      return vec4(mix(water, sky, reflection), mix(sampled.a, 1.0, reflection));
    }
    if (sampled.a < 0.5) {
      if (v_material == 1.0) discard;
      return vec4(v_color * v_shade, 1.0);
    }
    return vec4(sampled.rgb * v_shade, 1.0);
  }
  return vec4(v_color * v_shade, 1.0);
}
void main() {
  color = surface();
  if (v_mark > 0.5) color.rgb = mix(color.rgb, vec3(${conflictTint.slice(0, 3).join(", ")}), ${conflictTintAlpha});
  if (u_ghostAlpha > 0.0) color = vec4(mix(color.rgb, u_ghostTint.rgb, u_ghostTint.a), u_ghostAlpha);
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function makePipeline(gl: WebGL2RenderingContext): Pipeline | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
  if (!vertex) return null;
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
  if (!fragment) {
    gl.deleteShader(vertex);
    return null;
  }

  const program = gl.createProgram();
  if (program) {
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.detachShader(program, vertex);
    gl.detachShader(program, fragment);
  }
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!program) return null;
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const camera = gl.getUniformLocation(program, "u_camera");
    const offset = gl.getUniformLocation(program, "u_offset");
    const textured = gl.getUniformLocation(program, "u_textured");
    const atlasSize = gl.getUniformLocation(program, "u_atlasSize");
    const atlas = gl.getUniformLocation(program, "u_atlas");
    const overlay = gl.getUniformLocation(program, "u_overlay");
    const positionScale = gl.getUniformLocation(program, "u_positionScale");
    const uvScale = gl.getUniformLocation(program, "u_uvScale");
    const water = gl.getUniformLocation(program, "u_water");
    const liquidFrames = gl.getUniformLocation(program, "u_liquidFrames[0]");
    const ghostAlpha = gl.getUniformLocation(program, "u_ghostAlpha");
    const ghostTint = gl.getUniformLocation(program, "u_ghostTint");
    if (camera && offset && textured && atlasSize && atlas && overlay && positionScale && uvScale && water && liquidFrames && ghostAlpha && ghostTint) {
      return { program, camera, offset, textured, atlasSize, atlas, overlay, positionScale, uvScale, water, liquidFrames, ghostAlpha, ghostTint };
    }
  }
  gl.deleteProgram(program);
  return null;
}

function openContext(canvas: HTMLCanvasElement): WebGL2RenderingContext | null {
  try {
    return canvas.getContext("webgl2", { alpha: false, antialias: window.devicePixelRatio <= 1 });
  } catch {
    return null;
  }
}

export class TerrainRenderer {
  private readonly scene: TerrainScene;
  private readonly camera: CameraSampler;
  private readonly quality = new RenderQuality();
  private lastFrame = 0;
  private continuous = false;
  private qualityTimer: number | null = null;
  private sampledTerrain = false;
  private readonly pending = new PendingSections();
  private readonly mesher: MeshWorkerClient;
  private visibleSections = 0;
  private readonly clock: () => number;
  private readonly meshBudgetMs: number;
  private presented = false;
  private work: MeshWork = { cpuMs: 0, uploadBytes: 0, jobs: 0, outstanding: 0, maxJobMs: 0, overruns: 0 };
  private readonly gl: WebGL2RenderingContext | null;
  private readonly batches: SectionBatch[];
  private viewMatrix = new Float32Array(16) as Float32Array;
  private readonly resizeObserver: ResizeObserver;
  private pipeline: Pipeline | null = null;
  private entities: EntityLayer | null = null;
  private paths: PathOverlay[] = [];
  private pathVertices = new Float32Array(0);
  private pathBuffer: WebGLBuffer | null = null;
  private breaking: { position: [number, number, number]; stage: number } | null = null;
  private breakBuffer: WebGLBuffer | null = null;
  private readonly breakVertices = new Float32Array(CUBE_VERTICES * 10);
  private atlas: Atlas | null = null;
  private texture: WebGLTexture | null = null;
  private textured = false;
  private readonly liquidFrames = new Float32Array(LIQUID_SPRITES.length * 4);
  private liquidTimer: number | null = null;
  private frame: number | null = null;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement, options: RendererOptions, private readonly onPresented?: () => void) {
    this.scene = new TerrainScene(options.airStateIds);
    this.mesher = new MeshWorkerClient(this.requestDraw, options.workerFactory);
    this.clock = options.clock ?? (() => performance.now());
    this.camera = new CameraSampler(this.clock);
    this.meshBudgetMs = options.meshBudgetMs ?? 9;
    if (!Number.isFinite(this.meshBudgetMs) || this.meshBudgetMs < 0) throw new RangeError("Expected a nonnegative mesh budget");
    this.onStatus = options.onStatus;
    this.onTextureStatus = options.onTextureStatus;
    this.onBreakingDrawn = options.onBreakingDrawn;
    const gl = this.gl = openContext(canvas);
    this.batches = gl ? Array.from({ length: 4 }, () => new SectionBatch(gl)) : [];
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.initialize);
    this.resizeObserver = new ResizeObserver(this.requestDraw);
    this.resizeObserver.observe(canvas);
    window.addEventListener("resize", this.requestDraw);
    this.initialize();
  }

  private readonly onStatus: RendererOptions["onStatus"];
  private readonly onTextureStatus: RendererOptions["onTextureStatus"];
  private readonly onBreakingDrawn: RendererOptions["onBreakingDrawn"];
  private breakingDrawn = false;

  private setBreakingDrawn(value: boolean): void {
    if (this.breakingDrawn === value) return;
    this.breakingDrawn = value;
    this.onBreakingDrawn?.(value);
  }

  get isTextured(): boolean {
    return this.textured;
  }

  setAtlas(atlas: Atlas | null): void {
    if (this.disposed) return;
    this.atlas = atlas;
    if (this.pipeline) this.uploadAtlas();
  }

  private uploadAtlas(): void {
    const { gl, atlas } = this;
    this.releaseTexture();
    this.releaseBreakBuffer();
    if (!gl || gl.isContextLost() || !atlas) return this.setTextured(false);
    const texture = gl.createTexture();
    if (!texture) return this.setTextured(false);
    try {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.image);
      // Stop at one texel per tile so smaller mip levels never mix neighboring atlas entries.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, Math.log2(TILE_SIZE));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (gl.getError() !== gl.NO_ERROR) throw new Error("Texture upload failed");
    } catch {
      gl.deleteTexture(texture);
      return this.setTextured(false);
    } finally {
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    this.texture = texture;
    this.setTextured(true);
  }

  private releaseTexture(): void {
    if (this.texture && this.gl && !this.gl.isContextLost()) this.gl.deleteTexture(this.texture);
    this.texture = null;
  }

  private setTextured(value: boolean): void {
    this.mesher.reset();
    if (this.textured) for (const batch of this.batches) batch.clear();
    this.pending.clear();
    this.scene.setTextures(value ? this.atlas : null);
    for (const terrain of this.scene.layers) terrain.markAllDirty();
    if (this.textured !== value) {
      this.textured = value;
      this.onTextureStatus?.(value);
    }
    this.requestDraw();
  }

  replaceSection(position: SectionPosition, states: Uint16Array | null): void {
    if (this.disposed) return;
    const changed = this.scene.replaceSection(position, states);
    const firstSample = !this.sampledTerrain;
    this.sampledTerrain = true;
    if (changed || firstSample) this.requestDraw();
  }

  // Cells holding GHOST_NONE have no ghost; null removes the section's ghosts.
  setGhosts(position: SectionPosition, cells: Uint16Array | null): void {
    if (this.disposed) return;
    this.scene.setGhosts(position, cells);
    this.requestDraw();
  }

  removeSection(position: SectionPosition): void {
    if (this.disposed || !this.scene.replaceSection(position, null)) return;
    this.requestDraw();
  }

  setEntityLayer(layer: EntityLayer | null): void {
    if (this.disposed || layer === this.entities) return;
    this.entities?.release();
    this.entities?.setRequestDraw(null);
    this.entities = layer;
    layer?.setRequestDraw(this.requestDraw);
    if (layer && this.pipeline && this.gl) layer.attach(this.gl);
    this.requestDraw();
  }

  setPaths(paths: readonly PathOverlay[]): void {
    if (this.disposed) return;
    this.paths = paths.map(path => ({ ...path, points: path.points.map((p): Vec3 => [p[0], p[1], p[2]]) }));
    const count = this.paths.reduce((sum, path) => sum + path.points.length, 0);
    this.pathVertices = new Float32Array(count * 6);
    this.requestDraw();
  }

  setBreaking(value: BreakingBlock | null): void {
    if (this.disposed) return;
    if (value === null) {
      if (this.breaking === null) return;
      this.breaking = null;
      this.setBreakingDrawn(false);
      this.requestDraw();
      return;
    }
    const { position, stage } = value;
    if (position.length !== 3 || !position.every(Number.isSafeInteger)) throw new RangeError("Expected integer block coordinates");
    if (!Number.isInteger(stage) || stage < 0 || stage >= BREAK_STAGES) throw new RangeError("Expected a break stage from 0 to 9");
    const current = this.breaking;
    if (current?.stage === stage && position.every((v, i) => v === current.position[i])) return;
    this.breaking = { position: [position[0], position[1], position[2]], stage };
    this.requestDraw();
  }

  clear(): void {
    this.mesher.reset();
    this.stopLiquidTimer();
    this.stopQualityTimer();
    this.quality.reset();
    this.continuous = false;
    this.sampledTerrain = false;
    this.camera.clear();
    this.presented = false;
    this.pending.clear();
    this.breaking = null;
    this.setBreakingDrawn(false);
    this.paths = [];
    this.pathVertices = new Float32Array(0);
    this.scene.clear();
    this.entities?.clear();
    this.releaseBuffers();
    if (this.gl && !this.gl.isContextLost()) this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);
    this.requestDraw();
  }

  setPose(eye: Vec3, look: Vec3, yaw: number): void {
    if (this.disposed) return;
    if (this.camera.setPose(eye, look, yaw)) this.requestDraw();
  }

  setManual(value: boolean): void {
    if (this.disposed) return;
    this.camera.setManual(value);
    this.requestDraw();
  }

  snapCamera(): void {
    if (this.disposed) return;
    this.camera.snap();
    this.requestDraw();
  }

  get meshWork(): MeshWork {
    return this.work;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.initialize);
    window.removeEventListener("resize", this.requestDraw);
    this.resizeObserver.disconnect();
    this.stopDrawing();
    this.clear();
    this.entities?.dispose();
    this.entities?.setRequestDraw(null);
    this.entities = null;
  }

  private initialize = (): void => {
    if (this.disposed || this.pipeline) return;
    const { gl } = this;
    if (!gl) {
      this.onStatus?.("unavailable");
      return;
    }
    const pipeline = makePipeline(gl);
    if (!pipeline) {
      this.onStatus?.(gl.isContextLost() ? "lost" : "unavailable");
      return;
    }
    this.pipeline = pipeline;
    this.camera.snap();
    if (this.atlas) this.uploadAtlas();
    this.entities?.attach(gl);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(...sky, 1);
    for (const terrain of this.scene.layers) terrain.markAllDirty();
    this.requestDraw();
    this.onStatus?.("ready");
  };

  private onLost = (event: Event): void => {
    event.preventDefault();
    this.stopDrawing();
    this.onStatus?.("lost");
  };

  private stopDrawing(): void {
    this.mesher.reset();
    this.stopLiquidTimer();
    this.stopQualityTimer();
    this.quality.reset();
    this.continuous = false;
    this.pending.clear();
    this.presented = false;
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.setBreakingDrawn(false);
    this.releaseBuffers();
    this.releaseTexture();
    this.entities?.release();
    for (const terrain of this.scene.layers) terrain.setTextures(null);
    if (this.textured) {
      this.textured = false;
      this.onTextureStatus?.(false);
    }
    if (this.pipeline && this.gl && !this.gl.isContextLost()) {
      this.gl.useProgram(null);
      this.gl.deleteProgram(this.pipeline.program);
    }
    this.pipeline = null;
  }

  private releaseBuffers(): void {
    if (this.gl && !this.gl.isContextLost()) {
      if (this.pathBuffer) this.gl.deleteBuffer(this.pathBuffer);
    }
    for (const batch of this.batches) batch.clear();
    this.pathBuffer = null;
    this.releaseBreakBuffer();
  }

  private releaseBreakBuffer(): void {
    if (this.breakBuffer && this.gl && !this.gl.isContextLost()) this.gl.deleteBuffer(this.breakBuffer);
    this.breakBuffer = null;
  }

  private drawBreaking(gl: WebGL2RenderingContext, pipeline: Pipeline, eye: Vec3): boolean {
    const { breaking, atlas } = this;
    if (!breaking || !atlas) return false;
    const [x, y, z] = breaking.position;
    const tile = atlas.breakStages?.[breaking.stage];
    if (tile === undefined || !Number.isInteger(tile) || tile < 0 || tile >= atlas.columns * atlas.rows) return false;
    if (!this.scene.terrain.opaqueAt(x, y, z)) return false;
    this.breakBuffer ??= gl.createBuffer();
    if (!this.breakBuffer) {
      this.stopDrawing();
      if (!gl.isContextLost()) this.onStatus?.("unavailable");
      return false;
    }

    const count = fillCube(this.breakVertices, [x, y, z], eye, tile % atlas.columns, Math.floor(tile / atlas.columns),
      (nx, ny, nz) => this.scene.terrain.opaqueAt(nx, ny, nz));
    if (count === 0) return false;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.breakBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.breakVertices.subarray(0, count * 10), gl.DYNAMIC_DRAW);
    gl.uniform3f(pipeline.offset, 0, 0, 0);
    gl.uniform1f(pipeline.positionScale, 1);
    gl.uniform1f(pipeline.uvScale, 1);
    gl.uniform1i(pipeline.overlay, 1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, breakVertexStride, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, breakVertexStride, 3 * Float32Array.BYTES_PER_ELEMENT);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, breakVertexStride, 6 * Float32Array.BYTES_PER_ELEMENT);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, breakVertexStride, 8 * Float32Array.BYTES_PER_ELEMENT);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, count);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthFunc(gl.LESS);
    gl.uniform1i(pipeline.overlay, 0);
    return true;
  }

  private drawPaths(gl: WebGL2RenderingContext, pipeline: Pipeline, eye: Vec3): void {
    const { paths, pathVertices: vertices } = this;
    if (!vertices.length) return;
    this.pathBuffer ??= gl.createBuffer();
    if (!this.pathBuffer) {
      this.stopDrawing();
      if (!gl.isContextLost()) this.onStatus?.("unavailable");
      return;
    }

    let i = 0;
    for (const { color, points } of paths) {
      const r = (color >>> 16) / 255;
      const g = ((color >>> 8) & 255) / 255;
      const b = (color & 255) / 255;
      for (const point of points) {
        vertices[i++] = point[0] - eye[0];
        vertices[i++] = point[1] - eye[1];
        vertices[i++] = point[2] - eye[2];
        vertices[i++] = r;
        vertices[i++] = g;
        vertices[i++] = b;
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.pathBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    gl.uniform3f(pipeline.offset, 0, 0, 0);
    gl.uniform1i(pipeline.textured, 0);
    gl.uniform1f(pipeline.positionScale, 1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, pathVertexStride, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, pathVertexStride, pathVertexStride / 2);
    gl.depthMask(false);
    let first = 0;
    for (const { points } of paths) {
      if (points.length > 1) gl.drawArrays(gl.LINE_STRIP, first, points.length);
      first += points.length;
    }
    gl.drawArrays(gl.POINTS, 0, first);
    gl.depthMask(true);
  }

  private drawSections(gl: WebGL2RenderingContext, pipeline: Pipeline, eye: Vec3, batch: SectionBatch): void {
    gl.uniform1f(pipeline.positionScale, VERTEX_POSITION_SCALE);
    gl.uniform1f(pipeline.uvScale, VERTEX_UV_SCALE);
    this.visibleSections += batch.draw(this.viewMatrix, eye, pipeline.offset, batch !== this.batches[0]).visible;
  }

  // Sections are sorted far to near; quads inside one section are unsorted. Water faces against
  // water are culled by the mesher, so local overlaps are limited to a single surface layer.
  private drawWater(gl: WebGL2RenderingContext, pipeline: Pipeline, eye: Vec3): void {
    gl.uniform1i(pipeline.water, 1);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enableVertexAttribArray(4);
    gl.enableVertexAttribArray(5);
    gl.enableVertexAttribArray(6);
    this.drawSections(gl, pipeline, eye, this.batches[1]);
    gl.disableVertexAttribArray(6);
    gl.disableVertexAttribArray(5);
    gl.disableVertexAttribArray(4);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1i(pipeline.water, 0);
  }

  private drawGhosts(gl: WebGL2RenderingContext, pipeline: Pipeline, eye: Vec3, textured: boolean): void {
    gl.uniform1f(pipeline.ghostAlpha, GHOST_ALPHA);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    gl.enableVertexAttribArray(4);
    gl.enableVertexAttribArray(5);
    gl.uniform4f(pipeline.ghostTint, missingTint[0], missingTint[1], missingTint[2], missingTint[3]);
    for (const [meshes, water] of [[this.batches[2], false], [this.batches[3], true]] as const) {
      if (meshes.size === 0) continue;
      gl.uniform1i(pipeline.water, water && textured ? 1 : 0);
      this.drawSections(gl, pipeline, eye, meshes);
    }
    gl.disableVertexAttribArray(6);
    gl.uniform1i(pipeline.water, 0);
    gl.disableVertexAttribArray(5);
    gl.disableVertexAttribArray(4);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.uniform1f(pipeline.ghostAlpha, 0);
  }

  private syncMeshes(gl: WebGL2RenderingContext, eye: Vec3, look: Vec3): boolean {
    const layers = this.scene.layers;
    this.pending.collect(layers, this.clock());
    for (const [pass, batch] of this.batches.entries()) {
      const terrain = layers[pass >> 1];
      for (const key of batch.keys()) if (!terrain.hasSection(key)) batch.delete(key);
    }

    let cpuMs = 0, uploadBytes = 0, jobs = 0, maxJobMs = 0, overruns = 0;
    const started = this.clock();
    let dispatched = 0;
    while ((this.pending.size || this.mesher.ready) && (jobs + dispatched === 0 || this.clock() - started < this.meshBudgetMs)) {
      const completed = this.mesher.take();
      if (!completed && this.mesher.size >= 12) break;
      const job = completed?.job ?? this.pending.take(eye, look, this.clock());
      if (!job) break;
      const jobStart = this.clock();
      const terrain: Terrain = layers[job.layer];
      if (!completed && this.mesher.available) {
        if (this.mesher.has(job)) continue;
        if (this.mesher.submit(job, terrain.snapshot(job.position))) {
          dispatched++;
          const elapsed = this.clock() - jobStart;
          maxJobMs = Math.max(maxJobMs, elapsed);
          if (elapsed > this.meshBudgetMs) overruns++;
          continue;
        }
      }
      let next = completed;
      let current: SectionJob | null = job;
      const matches = (other: SectionJob) => job.layer === other.layer && sameRegion(job.position, other.position);
      const opaque = this.batches[job.layer * 2], water = this.batches[job.layer * 2 + 1];
      while (current) {
        const stale = next && !terrain.snapshotCurrent(current.position, next.snapshot);
        if (stale) {
          if (!terrain.hasSection(current.key)) break;
          if (!current.retried) {
            this.pending.retry(current);
            break;
          }
          this.pending.takeMatching(other => other.layer === job.layer && other.key === current!.key);
        }
        const result = !stale && !this.mesher.failed ? next?.result : null;
        const before = current === job ? jobStart : this.clock();
        const vertices = result?.vertices ?? [terrain.mesh(current.position), terrain.mesh(current.position, true)];
        cpuMs += result?.cpuMs ?? this.clock() - before;
        if (result && current.layer === 0) for (const missing of result.missing) {
          terrain.noteMissing(missing.state, missing.faces[0]);
        }
        opaque.set(current.key, current.position, vertices[0]);
        water.set(current.key, current.position, vertices[1]);
        jobs++;
        if (this.clock() - started >= this.meshBudgetMs) break;
        next = this.mesher.take(matches);
        current = next?.job ?? (this.mesher.failed ? this.pending.takeMatching(matches) : null);
      }
      try {
        uploadBytes += opaque.upload() + water.upload();
      } catch {
        this.stopDrawing();
        if (!gl.isContextLost()) this.onStatus?.("unavailable");
        return false;
      }
      const elapsed = this.clock() - jobStart;
      maxJobMs = Math.max(maxJobMs, elapsed);
      if (elapsed > this.meshBudgetMs) overruns++;
    }
    this.work = { cpuMs, uploadBytes, jobs, outstanding: this.pending.size + this.mesher.size, maxJobMs, overruns };
    if (this.mesher.ready || (this.pending.size > 0 && !this.mesher.busy)) this.requestDraw();
    return true;
  }

  private stopLiquidTimer(): void {
    if (this.liquidTimer === null) return;
    window.clearTimeout(this.liquidTimer);
    this.liquidTimer = null;
  }

  private updateLiquidFrames(gl: WebGL2RenderingContext, pipeline: Pipeline, atlas: Atlas, now: number, eye: Vec3): void {
    this.liquidFrames.fill(255);
    let active = 0;
    if (atlas.animations) {
      for (const batch of this.batches) active |= batch.visibleLiquids(this.viewMatrix, eye);
    }
    const ticks = Math.floor(now / 50);
    let nextTick = Infinity;
    for (const [i, sprite] of LIQUID_SPRITES.entries()) {
      const frames = atlas.animations?.[sprite];
      if (!(active & (1 << i)) || !frames?.length) continue;
      const { tile, remaining } = liquidFrameAt(frames, ticks);
      const base = frames[0][0];
      this.liquidFrames.set([base % atlas.columns, Math.floor(base / atlas.columns),
        tile % atlas.columns, Math.floor(tile / atlas.columns)], i * 4);
      nextTick = Math.min(nextTick, ticks + remaining);
    }
    gl.uniform4fv(pipeline.liquidFrames, this.liquidFrames);
    if (Number.isFinite(nextTick)) {
      this.liquidTimer = window.setTimeout(this.requestDraw, Math.max(1, nextTick * 50 - now));
    }
  }

  private stopQualityTimer(): void {
    if (this.qualityTimer !== null) window.clearTimeout(this.qualityTimer);
    this.qualityTimer = null;
  }

  private requestDraw = (): void => {
    if (!this.disposed && this.pipeline && this.frame === null) this.frame = requestAnimationFrame(this.draw);
  };

  private draw = (now: number): void => {
    this.frame = null;
    this.stopLiquidTimer();
    this.stopQualityTimer();
    const { gl, pipeline } = this;
    if (!gl || !pipeline || gl.isContextLost()) return;
    const sampledAt = this.clock();
    const pose = this.camera.sample(sampledAt);
    const moving = this.camera.movingAt(sampledAt);
    if (!this.syncMeshes(gl, pose?.eye ?? [0, 0, 0], pose?.look ?? [0, 0, 1])) return;
    if (moving) this.requestDraw();

    this.quality.sample(now, now - this.lastFrame, this.continuous);
    this.lastFrame = now;
    this.continuous = false;
    const scale = Math.min(window.devicePixelRatio, 2) * this.quality.scale;
    const width = Math.max(1, Math.round(this.canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(this.canvas.clientHeight * scale));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!pose || gl.drawingBufferHeight === 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      this.setBreakingDrawn(false);
      return;
    }

    gl.useProgram(pipeline.program);
    const camera = this.viewMatrix = cameraMatrix(pose.look, gl.drawingBufferWidth / gl.drawingBufferHeight, pose.yaw);
    gl.uniformMatrix4fv(pipeline.camera, false, camera);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    const useTexture = this.textured && this.texture !== null && this.atlas !== null;
    if (useTexture && this.atlas) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.uniform1i(pipeline.atlas, 0);
      gl.uniform2f(pipeline.atlasSize, this.atlas.columns * TILE_SIZE, this.atlas.rows * TILE_SIZE);
      this.updateLiquidFrames(gl, pipeline, this.atlas, now, pose.eye);
    }
    gl.uniform1i(pipeline.textured, useTexture ? 1 : 0);
    gl.enableVertexAttribArray(2);
    gl.enableVertexAttribArray(3);
    gl.enableVertexAttribArray(4);
    gl.enableVertexAttribArray(5);
    gl.enableVertexAttribArray(6);
    this.visibleSections = 0;
    this.drawSections(gl, pipeline, pose.eye, this.batches[0]);
    gl.disableVertexAttribArray(6);
    gl.disableVertexAttribArray(5);
    gl.disableVertexAttribArray(4);
    const drawn = useTexture && this.drawBreaking(gl, pipeline, pose.eye);
    if (this.pipeline) this.setBreakingDrawn(drawn);
    const entities = this.entities;
    if (entities?.entityCount) {
      entities.draw({ gl, camera, eye: pose.eye, atlas: useTexture ? this.atlas : null, atlasTexture: useTexture ? this.texture : null });
      gl.useProgram(pipeline.program);
      gl.activeTexture(gl.TEXTURE0);
      if (useTexture) gl.bindTexture(gl.TEXTURE_2D, this.texture);
      if (entities.animating) this.requestDraw();
    }
    if (useTexture && this.batches[1].size > 0) this.drawWater(gl, pipeline, pose.eye);
    if (this.scene.hasGhosts) this.drawGhosts(gl, pipeline, pose.eye, useTexture);
    gl.disableVertexAttribArray(2);
    gl.disableVertexAttribArray(3);
    if (useTexture) gl.bindTexture(gl.TEXTURE_2D, null);
    this.drawPaths(gl, pipeline, pose.eye);
    gl.disableVertexAttribArray(0);
    gl.disableVertexAttribArray(1);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.continuous = this.frame !== null;
    if (!this.continuous && this.quality.scale < 1 && this.pipeline && !gl.isContextLost()) {
      this.qualityTimer = window.setTimeout(() => {
        this.qualityTimer = null;
        this.requestDraw();
      }, RENDER_IDLE_RECOVERY_MS);
    }
    if (!this.presented && this.sampledTerrain && this.pipeline && !gl.isContextLost() &&
      (this.visibleSections > 0 || this.work.outstanding === 0)) {
      this.presented = true;
      this.onPresented?.();
    }
  };
}
