import { z } from "zod";

// Updates come from this fork's releases (Wine support, game scanning, store artwork).
export const RELEASES_URL = "https://api.github.com/repos/Howarddj/Metal-Gear-Launcher/releases/latest";
const TIMEOUT_MS = 5000;

const assetSchema = z.object({ name: z.string(), browser_download_url: z.string().url(), size: z.number().int().nonnegative() });
const releaseSchema = z.object({ tag_name: z.string(), html_url: z.string(), assets: z.array(assetSchema).optional() });

// `installer` and `checksums` (electron-builder's latest.yml) are set when the release carries
// them; without an installer the update can only be opened in the browser.
export type UpdateAsset = { name: string; url: string; size: number };
export type UpdateInfo = { version: string; url: string; installer?: UpdateAsset; checksums?: UpdateAsset };

function parseVersion(value: string): { numbers: number[]; prerelease: boolean } | undefined {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value);
  if (!match || match[4]?.split(".").some(part => /^0\d+$/.test(part))) return undefined;
  const numbers = match.slice(1, 4).map(Number);
  return numbers.every(Number.isSafeInteger) ? { numbers, prerelease: Boolean(match[4]) } : undefined;
}

function isNewerStableVersion(latest: string, current: string): boolean {
  const candidate = parseVersion(latest), installed = parseVersion(current);
  // The normal update channel offers stable releases only, including for local branch builds.
  if (!candidate || !installed || candidate.prerelease) return false;
  for (let index = 0; index < 3; index++) {
    if (candidate.numbers[index] !== installed.numbers[index]) return candidate.numbers[index]! > installed.numbers[index]!;
  }
  return installed.prerelease;
}

/**
 * Checks GitHub Releases for a version newer than `currentVersion`. Best-effort: a network
 * failure, a timeout, a non-2xx response or a malformed body all resolve to `null` instead of
 * rejecting, so this can never block boot or crash the hub. `fetchImpl` is injectable so tests
 * never touch the network.
 */
export async function checkForUpdate(
  currentVersion: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UpdateInfo | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(RELEASES_URL, {
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;
    const { tag_name, html_url, assets = [] } = releaseSchema.parse(await res.json());
    const version = tag_name.replace(/^v/, "");
    if (!isNewerStableVersion(version, currentVersion)) return null;
    const asset = (name: string): UpdateAsset | undefined => {
      const found = assets.find(a => a.name === name);
      return found && { name: found.name, url: found.browser_download_url, size: found.size };
    };
    const installer = asset(`MetalGearLauncher-Setup-x64-${version}.exe`);
    const checksums = asset("latest.yml");
    return { version, url: html_url, ...(installer && { installer }), ...(checksums && { checksums }) };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
