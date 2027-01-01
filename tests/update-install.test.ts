import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { checksumFromLatestYml, downloadUpdate, runInstaller } from "../electron/main/updateInstall";
import type { UpdateInfo } from "../electron/main/update";

const NAME = "MetalGearLauncher-Setup-x64-0.2.0.exe";
const BASE = "https://github.com/Howarddj/Metal-Gear-Launcher/releases/download/v0.2.0/";
const payload = Buffer.from("MZ fake installer ".repeat(1000));
const sha = (data: Buffer) => createHash("sha512").update(data).digest("base64");
const yml = (hash: string) => `version: 0.2.0\nfiles:\n  - url: ${NAME}\n    sha512: ${hash}\n    size: ${payload.length}\npath: ${NAME}\nsha512: ${hash}\nreleaseDate: '2027-01-01T00:00:00.000Z'\n`;

function info(overrides: Partial<UpdateInfo> = {}): UpdateInfo {
  return {
    version: "0.2.0", url: "https://github.com/Howarddj/Metal-Gear-Launcher/releases/tag/v0.2.0",
    installer: { name: NAME, url: BASE + NAME, size: payload.length },
    checksums: { name: "latest.yml", url: BASE + "latest.yml", size: 200 },
    ...overrides,
  };
}

function fakeFetch(installer: Buffer, checksum: string) {
  return vi.fn(async (url: string) => {
    const body = url.endsWith("latest.yml") ? Buffer.from(yml(checksum)) : installer;
    return new Response(new Uint8Array(body), { status: 200 });
  });
}

describe("checksumFromLatestYml", () => {
  it("reads the file's sha512", () => {
    expect(checksumFromLatestYml(yml("abc+/="), NAME)).toBe("abc+/=");
    expect(checksumFromLatestYml(yml("abc"), "other.exe")).toBeUndefined();
  });
});

describe("downloadUpdate", () => {
  it("downloads and verifies the installer, reporting progress", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mgl-update-"));
    const progress: number[] = [];
    const path = await downloadUpdate(info(), dir, { fetch: fakeFetch(payload, sha(payload)), onProgress: p => progress.push(p.received) });
    expect(path).toBe(join(dir, NAME));
    expect(readFileSync(path).equals(payload)).toBe(true);
    expect(progress.at(-1)).toBe(payload.length);
  });
  it("deletes a download that fails its checksum", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mgl-update-"));
    await expect(downloadUpdate(info(), dir, { fetch: fakeFetch(payload, sha(Buffer.from("other"))) })).rejects.toThrow("failed its checksum");
    expect(readdirSync(dir)).toEqual([]);
  });
  it("rejects a download of the wrong size", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mgl-update-"));
    const short = payload.subarray(0, 100);
    await expect(downloadUpdate(info(), dir, { fetch: fakeFetch(short, sha(short)) })).rejects.toThrow("incomplete");
    expect(existsSync(join(dir, NAME))).toBe(false);
  });
  it("refuses hosts other than GitHub and releases without checksums", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mgl-update-"));
    const fetch = fakeFetch(payload, sha(payload));
    await expect(downloadUpdate(info({ checksums: { name: "latest.yml", url: "https://evil.example/latest.yml", size: 1 } }), dir, { fetch })).rejects.toThrow("Refusing");
    await expect(downloadUpdate(info({ checksums: undefined }), dir, { fetch })).rejects.toThrow("can't be verified");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("runInstaller", () => {
  it("starts the installer silently as a detached update that relaunches the app", () => {
    const unref = vi.fn();
    const spawn = vi.fn(() => ({ unref }));
    runInstaller("C:\\updates\\setup.exe", spawn);
    expect(spawn).toHaveBeenCalledWith("C:\\updates\\setup.exe", ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" });
    expect(unref).toHaveBeenCalled();
  });
});
