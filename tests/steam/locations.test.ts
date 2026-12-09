import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { executableNames, installFromExe, scanForGames } from "../../electron/main/steam/locations";
import { loadPacks } from "../../shared/packs";

const packs = loadPacks();
const pack = (id: string) => packs.find(p => p.id === id)!;

function tree(files: string[]): string {
  const root = mkdtempSync(join(tmpdir(), "mgl-scan-"));
  for (const file of files) {
    const full = join(root, ...file.split("/"));
    mkdirSync(join(full, ".."), { recursive: true });
    if (!file.endsWith("/")) writeFileSync(full, "");
  }
  return root;
}

describe("installFromExe", () => {
  it("treats an exe in the Master Collection layout as a full install", async () => {
    const root = tree(["Games/METAL GEAR SOLID 4/MGS4/mgs4.exe"]);
    const exe = join(root, "Games", "METAL GEAR SOLID 4", "MGS4", "mgs4.exe");
    expect(await installFromExe(pack("mgs4"), exe)).toEqual({
      installDir: join(root, "Games", "METAL GEAR SOLID 4"), buildId: "custom", exe,
    });
  });
  it("treats any other exe as launch-only", async () => {
    const root = tree(["Tri-Pack/Metal Gear Solid/mgsi.exe"]);
    const exe = join(root, "Tri-Pack", "Metal Gear Solid", "mgsi.exe");
    expect(await installFromExe(pack("mgs1"), exe)).toEqual({
      installDir: join(root, "Tri-Pack", "Metal Gear Solid"), buildId: "custom", exe, launchOnly: true,
    });
  });
  it("rejects a missing file or a folder", async () => {
    const root = tree(["folder/"]);
    expect(await installFromExe(pack("mgs1"), join(root, "nope.exe"))).toBeNull();
    expect(await installFromExe(pack("mgs1"), join(root, "folder"))).toBeNull();
  });
});

describe("scanForGames", () => {
  it("finds Master Collection and older PC executables in sub folders, and Steam libraries", async () => {
    const root = tree([
      "drive_c/Games/Metal Gear Tri-Pack/Metal Gear/MetalGear.exe",
      "drive_c/Games/Metal Gear Tri-Pack/Metal Gear Solid/mgsi.exe",
      "drive_c/Games/Metal Gear Tri-Pack/Metal Gear Solid 2 Substance/bin/MGS2_SSE.EXE",
      "drive_c/Games/Copy/MGS1/METAL GEAR SOLID.exe",
      "drive_c/windows/system32/mgsi.exe",
      "Other/SteamLibrary/steamapps/appmanifest_1.acf",
    ]);
    // A Wine-style link back to the root must not be followed.
    try { symlinkSync(root, join(root, "drive_c", "z-loop")); } catch { /* symlinks unavailable */ }
    const found = await scanForGames(root, packs);
    expect(found.cancelled).toBe(false);
    expect(found.libraries).toEqual([join(root, "Other", "SteamLibrary")]);
    expect(found.found.mg12).toEqual([join(root, "drive_c", "Games", "Metal Gear Tri-Pack", "Metal Gear", "MetalGear.exe")]);
    // The Master Collection exe sorts ahead of the older release.
    expect(found.found.mgs1).toEqual([
      join(root, "drive_c", "Games", "Copy", "MGS1", "METAL GEAR SOLID.exe"),
      join(root, "drive_c", "Games", "Metal Gear Tri-Pack", "Metal Gear Solid", "mgsi.exe"),
    ]);
    expect(found.found.mgs2).toEqual([join(root, "drive_c", "Games", "Metal Gear Tri-Pack", "Metal Gear Solid 2 Substance", "bin", "MGS2_SSE.EXE")]);
    expect(found.found.mgs3).toBeUndefined();
  });
  it("stops when cancelled", async () => {
    const root = tree(["a/b/c/mgsi.exe"]);
    const found = await scanForGames(root, packs, { isCancelled: () => true });
    expect(found).toMatchObject({ cancelled: true, folders: 0, found: {} });
  });
  it("knows each game's executable names", () => {
    expect(executableNames(pack("mgs2"))).toEqual(["metal gear solid2.exe", "mgs2_sse.exe"]);
    expect(executableNames(pack("mgs3"))).toEqual(["metal gear solid3.exe"]);
  });
});
