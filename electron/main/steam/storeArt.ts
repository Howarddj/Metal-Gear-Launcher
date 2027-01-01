import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Official artwork from each game's Steam store page, for installs the hub can't extract art
// from (launch-only copies such as the older PC releases). Only image URLs are fetched and
// cached: the images themselves are shown straight from Steam's CDN (allowed by the renderer's
// CSP), like achievement icons, and nothing is bundled with the app.
export type StoreArt = { cover?: string; hero?: string };

const API = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
const CDN = "https://shared.steamstatic.com/store_item_assets/";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 5000;

type CacheEntry = StoreArt & { fetched: number };
type Cache = Record<string, CacheEntry>;
type Dependencies = { fetch: (url: string, init?: { signal?: AbortSignal }) => Promise<Response>; now: () => number };

const cacheFile = (dataDir: string) => join(dataDir, "store-art.json");

async function readCache(dataDir: string): Promise<Cache> {
  try {
    const parsed: unknown = JSON.parse(await readFile(cacheFile(dataDir), "utf8"));
    return parsed && typeof parsed === "object" ? parsed as Cache : {};
  } catch {
    return {};
  }
}

function steamImage(format: unknown, filename: unknown): string | undefined {
  if (typeof format !== "string" || typeof filename !== "string" || !format.includes("${FILENAME}")) return undefined;
  if (!/^[\w./-]+$/.test(filename)) return undefined;
  try {
    const url = new URL(CDN + format.replace("${FILENAME}", filename));
    return url.hostname.endsWith(".steamstatic.com") ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

// Store art URLs from an IStoreBrowseService/GetItems response with `include_assets`.
export function parseStoreArt(body: unknown): Record<number, StoreArt> {
  const items = (body as { response?: { store_items?: unknown[] } })?.response?.store_items;
  const result: Record<number, StoreArt> = {};
  for (const item of Array.isArray(items) ? items : []) {
    const { appid, assets } = (item ?? {}) as { appid?: unknown; assets?: Record<string, unknown> };
    if (typeof appid !== "number" || !assets) continue;
    const format = assets.asset_url_format;
    const cover = steamImage(format, assets.library_capsule_2x ?? assets.library_capsule);
    const hero = steamImage(format, assets.library_hero);
    if (cover || hero) result[appid] = { ...(cover && { cover }), ...(hero && { hero }) };
  }
  return result;
}

export async function storeArtFor(appIds: number[], dataDir: string, deps: Dependencies): Promise<Record<number, StoreArt>> {
  if (!appIds.length) return {};
  const cache = await readCache(dataDir);
  const due = appIds.filter(id => !cache[id] || deps.now() - cache[id]!.fetched > MAX_AGE_MS);
  if (due.length) {
    try {
      const input = JSON.stringify({
        ids: due.map(appid => ({ appid })),
        context: { language: "english", country_code: "US" },
        data_request: { include_assets: true },
      });
      const response = await deps.fetch(`${API}?input_json=${encodeURIComponent(input)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!response.ok) throw new Error(`Steam store returned ${response.status}`);
      const found = parseStoreArt(await response.json());
      const fetched = deps.now();
      for (const id of due) cache[id] = { ...found[id], fetched };
      await mkdir(dirname(cacheFile(dataDir)), { recursive: true });
      await writeFile(cacheFile(dataDir), JSON.stringify(cache, null, 2));
    } catch {
      // Offline or Steam unavailable: keep whatever was cached before (possibly nothing).
    }
  }
  const result: Record<number, StoreArt> = {};
  for (const id of appIds) {
    const entry = cache[id];
    if (entry?.cover || entry?.hero) result[id] = { ...(entry.cover && { cover: entry.cover }), ...(entry.hero && { hero: entry.hero }) };
  }
  return result;
}
