import { closeSync, openSync, readSync } from "node:fs";
import { join } from "node:path";

// Wine's own DLLs carry this marker in their DOS stub; Microsoft's ntdll.dll never does.
const WINE_MARKER = "Wine builtin DLL";

// True when the app runs under Wine (including Proton, Lutris, Bottles). Checked once,
// synchronously, because GPU switches must be set before the app's ready event.
export function isWine(systemRoot = process.env.SystemRoot ?? "C:\\Windows"): boolean {
  if (process.platform !== "win32") return false;
  let fd: number | undefined;
  try {
    fd = openSync(join(systemRoot, "System32", "ntdll.dll"), "r");
    const header = Buffer.alloc(256);
    const read = readSync(fd, header, 0, header.length, 0);
    return header.subarray(0, read).toString("latin1").includes(WINE_MARKER);
  } catch {
    return false;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// Whether to turn off Chromium's GPU rendering. Under Wine, Chromium's D3D11/ANGLE
// compositing commonly fails to present, leaving a white window over a working app, so
// rendering falls back to software there. HUB_GPU=1 keeps the GPU on; HUB_DISABLE_GPU=1
// turns it off anywhere.
export function shouldDisableGpu(env: NodeJS.ProcessEnv = process.env, wine: () => boolean = isWine): boolean {
  if (env.HUB_GPU === "1") return false;
  if (env.HUB_DISABLE_GPU === "1") return true;
  return wine();
}
