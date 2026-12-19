export const minecraftVersions = { 775: "26.1", 776: "26.2", 777: "26.3", 778: "26.4", 779: "26.4.1" } as const;
export type Protocol = keyof typeof minecraftVersions;

export function isProtocol(value: unknown): value is Protocol {
  return typeof value === "number" && Object.hasOwn(minecraftVersions, value);
}

export function packMismatchLabel(protocol: Protocol, packProtocol: number): string {
  const bot = minecraftVersions[protocol];
  const pack = isProtocol(packProtocol) ? minecraftVersions[packProtocol] : `protocol ${packProtocol}`;
  return `Texture pack is for ${pack}, bot is on ${bot}. Build a pack from the ${bot} client JAR.`;
}

export function minecraftVersionList(): string {
  const releases: string[] = Object.values(minecraftVersions);
  return releases.length > 1 ? `${releases.slice(0, -1).join(", ")} or ${releases.at(-1)}` : releases.join("");
}
