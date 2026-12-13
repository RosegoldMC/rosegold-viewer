import type { Protocol } from "./protocol.js";

export const GUI_SPRITES = [
  "crosshair", "heart_container", "heart_full", "heart_half", "food_empty", "food_full", "food_half", "hotbar", "hotbar_selection",
  "inventory", "crafting_table", "furnace", "blast_furnace", "smoker", "chest_1", "chest_2", "chest_3", "chest_4", "chest_5", "chest_6",
  "hopper", "brewing_stand", "anvil", "enchanting_table", "villager",
] as const;

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type PackKind = "vanilla" | "ocd" | "local";

export interface PackSource {
  readonly kind: PackKind;
  readonly version?: string;
  readonly key: string | null;
  file(name: string, signal?: AbortSignal): Promise<Response>;
}

const MAX_DESCRIPTION_BYTES = 16 * 1024;
const LOCAL_BASE = "/local-pack/";
const CDN_BASE = /^https:\/\/cdn\.jsdelivr\.net\/gh\/RosegoldMC\/rosegold-viewer-packs@([A-Za-z0-9._-]{1,40})\/([0-9]{1,5})\/(vanilla|ocd)\/$/;
const FILE = /^(?:(?:atlas|entities)\.(?:json|png)|gui\/[a-z0-9_]{1,32}\.png)$/;
const SRI = /^sha256-[A-Za-z0-9+/]{43}=$/;

export async function readBounded(response: Response, limit: number, what: string): Promise<Uint8Array> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel();
    throw new Error(`${what} too large`);
  }
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error(`${what} too large`);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export function packLabel(kind: PackKind): string {
  return kind === "local" ? "Local texture pack" : kind === "ocd" ? "oCd textures" : "Vanilla textures";
}

function localSource(fetch: Fetch): PackSource {
  const init: RequestInit = { method: "GET", credentials: "omit", cache: "no-store", redirect: "error" };
  return { kind: "local", key: null, file: (name, signal) => fetch(`${LOCAL_BASE}${name}`, { ...init, signal }) };
}

export function parsePackSource(fetch: Fetch, value: unknown, protocol: Protocol): PackSource {
  const root = value as Record<string, unknown> | null;
  if (!root || typeof root !== "object" || Array.isArray(root)) throw new Error("Invalid pack description");
  if (Object.keys(root).length === 1 && root.local === LOCAL_BASE) return localSource(fetch);
  const { source, base, files } = root;
  const match = typeof base === "string" ? CDN_BASE.exec(base) : null;
  if (!match || root.protocol !== protocol || Number(match[2]) !== protocol || source !== match[3]) throw new Error("Invalid pack description");
  if (!files || typeof files !== "object" || Array.isArray(files)) throw new Error("Invalid pack description");
  const hashes = new Map<string, string>();
  for (const [name, integrity] of Object.entries(files)) {
    if (!FILE.test(name) || typeof integrity !== "string" || !SRI.test(integrity)) throw new Error("Invalid pack description");
    hashes.set(name, integrity);
  }
  const url = base as string;
  return {
    kind: source as PackKind,
    version: match[1],
    key: JSON.stringify([source, url, [...hashes].sort()]),
    file(name, signal) {
      const integrity = hashes.get(name);
      if (!integrity) return Promise.reject(new Error(`${name} is not in the pack index`));
      return fetch(`${url}${name}`, { method: "GET", mode: "cors", credentials: "omit", redirect: "error", cache: "default", referrerPolicy: "no-referrer", integrity, signal });
    },
  };
}

export async function resolvePackSource(fetch: Fetch, protocol: Protocol, signal?: AbortSignal): Promise<PackSource | null> {
  const response = await fetch(`/pack.json?protocol=${protocol}`, { method: "GET", credentials: "omit", cache: "no-store", redirect: "error", signal });
  if (response.status === 404) {
    await response.body?.cancel();
    return null;
  }
  const bytes = await readBounded(response, MAX_DESCRIPTION_BYTES, "Pack description");
  return parsePackSource(fetch, JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)), protocol);
}
