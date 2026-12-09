import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { Pack } from "@shared/packs";
import { installFromManifest } from "./library";

// `exe` is set when the user chose the game's executable (or a folder scan found it) instead
// of Steam's manifest; `launchOnly` marks an exe outside a Master Collection install layout
// (e.g. an older PC release): it can be started, but has none of the assets the hub extracts.
export type Install = { installDir: string; buildId: string; exe?: string; launchOnly?: boolean };

export async function resolveInstall(pack: Pack, libraries: string[]): Promise<Install | null> {
  for (const lib of libraries) {
    try {
      const acf = await readFile(join(lib, "steamapps", `appmanifest_${pack.steam.appId}.acf`), "utf8");
      const { installdir, buildid } = installFromManifest(acf);
      const dir = join(lib, "steamapps", "common", installdir);
      if (!(await stat(join(dir, pack.launch.exe))).isFile()) continue;
      return { installDir: dir, buildId: buildid };
    } catch {
      /* not in this library */
    }
  }
  return null;
}
