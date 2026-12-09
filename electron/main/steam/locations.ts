import { opendir, stat } from "node:fs/promises";
import { basename, dirname, join, normalize, sep } from "node:path";
import type { Pack } from "@shared/packs";
import type { GameId } from "../cli";
import type { Install } from "./resolve";

// Executables of the older, non-Master-Collection PC releases (e.g. the Metal Gear Tri-Pack:
// MGS Integral and MGS2 Substance). They can be found and launched, but none of the Master
// Collection assets the hub extracts exist in them, so their installs are launch-only.
export const LEGACY_EXECUTABLES: Partial<Record<GameId, readonly string[]>> = {
  mg12: ["MetalGear.exe"],
  mgs1: ["mgsi.exe"],
  mgs2: ["mgs2_sse.exe"],
};

// Folder names never worth descending into while scanning.
const SKIP_DIRS = new Set([
  "$recycle.bin", "system volume information", "windows", "winsxs", "node_modules",
  ".git", ".svn", ".cache", "__pycache__", "proc", "sys", "dev", "run", "shadercache",
]);

const key = (path: string) => normalize(path).toLowerCase();

// The Master Collection executable (relative to the install dir, e.g. `MGS4/mgs4.exe`) plus
// any legacy executables, as lower-case file names.
export function executableNames(pack: Pack): string[] {
  return [basename(pack.launch.exe), ...(LEGACY_EXECUTABLES[pack.id] ?? [])].map(name => name.toLowerCase());
}

// The install for an executable the user chose (or the scan found) for `pack`. When the exe
// sits where a Master Collection install keeps it (`<installDir>/<pack.launch.exe>`), the
// result is a normal install, so assets, settings and the usual launch all work. Anything else
// - another release, a renamed exe - is launch-only and is started directly from `exe`.
export async function installFromExe(pack: Pack, exe: string): Promise<Install | null> {
  try {
    if (!(await stat(exe)).isFile()) return null;
  } catch {
    return null;
  }
  const relative = normalize(pack.launch.exe);
  const full = normalize(exe);
  if (key(full).endsWith(sep + relative.toLowerCase())) {
    const installDir = full.slice(0, full.length - relative.length - 1);
    return { installDir, buildId: "custom", exe: full };
  }
  return { installDir: dirname(full), buildId: "custom", exe: full, launchOnly: true };
}

export type ScanProgress = { folders: number; current: string };
export type ScanFindings = {
  folders: number;
  cancelled: boolean;
  // Folders holding a `steamapps` directory, i.e. Steam libraries.
  libraries: string[];
  // Matching executables per game, Master Collection ones first, then by path length.
  found: Partial<Record<GameId, string[]>>;
};

// Walks `root` and every sub folder (symlinks are not followed: Wine prefixes link drive
// letters back to `/`) looking for Steam libraries and the executables of `packs`.
export async function scanForGames(
  root: string,
  packs: Pack[],
  options: { onProgress?: (progress: ScanProgress) => void; isCancelled?: () => boolean } = {},
): Promise<ScanFindings> {
  const byName = new Map<string, Pack[]>();
  for (const pack of packs) {
    for (const name of executableNames(pack)) byName.set(name, [...(byName.get(name) ?? []), pack]);
  }
  const findings: ScanFindings = { folders: 0, cancelled: false, libraries: [], found: {} };
  const stack = [root];
  let lastReport = 0;
  while (stack.length) {
    if (options.isCancelled?.()) { findings.cancelled = true; break; }
    const folder = stack.pop()!;
    findings.folders += 1;
    const now = Date.now();
    if (options.onProgress && now - lastReport > 150) {
      lastReport = now;
      options.onProgress({ folders: findings.folders, current: folder });
    }
    let directory;
    try {
      directory = await opendir(folder);
    } catch {
      continue; // unreadable folder
    }
    const children: string[] = [];
    for await (const entry of directory) {
      const lower = entry.name.toLowerCase();
      if (entry.isDirectory()) {
        if (lower === "steamapps") findings.libraries.push(folder);
        if (!SKIP_DIRS.has(lower)) children.push(join(folder, entry.name));
      } else if (entry.isFile()) {
        for (const pack of byName.get(lower) ?? []) {
          (findings.found[pack.id] ??= []).push(join(folder, entry.name));
        }
      }
    }
    stack.push(...children.reverse());
  }
  for (const pack of packs) {
    const masterName = basename(pack.launch.exe).toLowerCase();
    findings.found[pack.id]?.sort((a, b) =>
      Number(basename(a).toLowerCase() !== masterName) - Number(basename(b).toLowerCase() !== masterName)
      || a.length - b.length);
  }
  return findings;
}
