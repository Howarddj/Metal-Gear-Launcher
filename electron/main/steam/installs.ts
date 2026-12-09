import type { Pack } from "@shared/packs";
import type { Config } from "../config";
import { listLibraries } from "./library";
import { installFromExe } from "./locations";
import { resolveInstall, type Install } from "./resolve";

// Steam's libraries plus any extra ones a game scan added.
export async function gameLibraries(config: Config, steamRoot: string | null): Promise<string[]> {
  const libraries = steamRoot ? await listLibraries(steamRoot) : [];
  const seen = new Set(libraries.map(lib => lib.toLowerCase()));
  for (const lib of config.libraryDirs ?? []) {
    if (!seen.has(lib.toLowerCase())) { seen.add(lib.toLowerCase()); libraries.push(lib); }
  }
  return libraries;
}

// A chosen (or scanned) executable wins; otherwise Steam's manifests in every known library.
export async function resolveGameInstall(pack: Pack, config: Config, libraries: string[]): Promise<Install | null> {
  const chosen = config.gameExes?.[pack.id];
  if (chosen) {
    const install = await installFromExe(pack, chosen);
    if (install) return install;
  }
  return libraries.length ? resolveInstall(pack, libraries) : null;
}
