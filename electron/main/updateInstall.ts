import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import type { UpdateAsset, UpdateInfo } from "./update";

export type UpdateProgress = { received: number; total: number };

type Fetch = (url: string, init?: { signal?: AbortSignal }) => Promise<Response>;
type Spawn = (command: string, args: string[], options: { detached: boolean; stdio: "ignore" }) => { unref(): void };

// Release downloads come from GitHub; anything else is refused before a byte is written.
const TRUSTED_HOSTS = [/^github\.com$/, /(^|\.)githubusercontent\.com$/];

function trusted(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && TRUSTED_HOSTS.some(host => host.test(parsed.hostname));
  } catch {
    return false;
  }
}

// The installer's base64 SHA-512 from electron-builder's latest.yml: the `files` entry for
// `name`, else the top-level `sha512` when `path` names it.
export function checksumFromLatestYml(text: string, name: string): string | undefined {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const url = /^\s*-\s*url:\s*(.+?)\s*$/.exec(lines[i]!);
    if (url?.[1]?.replace(/^['"]|['"]$/g, "") !== name) continue;
    for (let j = i + 1; j < lines.length && !/^\s*-\s/.test(lines[j]!) && /^\s/.test(lines[j]!); j++) {
      const sha = /^\s*sha512:\s*([A-Za-z0-9+/=]+)\s*$/.exec(lines[j]!);
      if (sha) return sha[1];
    }
  }
  const path = /^path:\s*(.+?)\s*$/m.exec(text)?.[1]?.replace(/^['"]|['"]$/g, "");
  return path === name ? /^sha512:\s*([A-Za-z0-9+/=]+)\s*$/m.exec(text)?.[1] : undefined;
}

async function fetchChecked(fetch: Fetch, asset: UpdateAsset): Promise<Response> {
  if (!trusted(asset.url)) throw new Error(`Refusing to download ${asset.name} from ${asset.url}`);
  const response = await fetch(asset.url);
  if (!response.ok || !response.body) throw new Error(`Downloading ${asset.name} failed (HTTP ${response.status}).`);
  if (response.url && !trusted(response.url)) throw new Error(`${asset.name} was redirected to an untrusted host.`);
  return response;
}

// Downloads the update's installer into `dir`, checking its size and its SHA-512 against the
// release's latest.yml, and returns the installer's path. A failed or tampered download is
// deleted and throws.
export async function downloadUpdate(
  info: UpdateInfo,
  dir: string,
  deps: { fetch: Fetch; onProgress?: (progress: UpdateProgress) => void },
): Promise<string> {
  const { installer, checksums } = info;
  if (!installer) throw new Error("This release has no installer to download.");
  if (!checksums) throw new Error("This release has no checksum file, so its installer can't be verified.");

  const yml = await (await fetchChecked(deps.fetch, checksums)).text();
  const expected = checksumFromLatestYml(yml, installer.name);
  if (!expected) throw new Error(`latest.yml has no checksum for ${installer.name}.`);

  await mkdir(dir, { recursive: true });
  const target = join(dir, installer.name);
  const partial = `${target}.partial`;
  const response = await fetchChecked(deps.fetch, installer);
  const hash = createHash("sha512");
  let received = 0;
  const out = createWriteStream(partial);
  try {
    const reader = response.body!.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      received += value.byteLength;
      if (received > installer.size) throw new Error(`${installer.name} is larger than the release says.`);
      if (!out.write(value)) await new Promise<void>(resolve => out.once("drain", () => resolve()));
      deps.onProgress?.({ received, total: installer.size });
    }
    await new Promise<void>((resolve, reject) => out.end((error?: Error | null) => (error ? reject(error) : resolve())));
    if (received !== installer.size) throw new Error(`${installer.name} download is incomplete.`);
    if (hash.digest("base64") !== expected) throw new Error(`${installer.name} failed its checksum; it was not installed.`);
    await rm(target, { force: true });
    await rename(partial, target);
    return target;
  } catch (error) {
    out.destroy();
    await rm(partial, { force: true });
    throw error;
  }
}

// Starts electron-builder's NSIS installer as an update: silent (`/S`), into the existing
// install (`--updated`), starting the launcher again when done (`--force-run`). It runs
// detached so the launcher can quit and free its files.
export function runInstaller(path: string, spawn: Spawn): void {
  spawn(path, ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" }).unref();
}
