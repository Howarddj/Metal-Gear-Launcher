import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parseStoreArt, storeArtFor } from "../../electron/main/steam/storeArt";

const CDN = "https://shared.steamstatic.com/store_item_assets/";
const body = { response: { store_items: [
  { appid: 2492670, assets: { asset_url_format: "steam/apps/2492670/${FILENAME}?t=1", library_capsule_2x: "abc/library_capsule_2x.jpg", library_hero: "def/library_hero.jpg" } },
  { appid: 2131630, assets: { asset_url_format: "steam/apps/2131630/${FILENAME}?t=2", library_capsule: "library_600x900.jpg" } },
  { appid: 1, assets: { asset_url_format: "steam/apps/1/${FILENAME}", library_hero: "../../evil host/x.jpg" } },
] } };
const json = (value: unknown, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: async () => value } as Response);

describe("parseStoreArt", () => {
  it("builds CDN URLs for the box art and hero banner", () => {
    expect(parseStoreArt(body)).toEqual({
      2492670: { cover: `${CDN}steam/apps/2492670/abc/library_capsule_2x.jpg?t=1`, hero: `${CDN}steam/apps/2492670/def/library_hero.jpg?t=1` },
      2131630: { cover: `${CDN}steam/apps/2131630/library_600x900.jpg?t=2` },
    });
  });
  it("ignores malformed responses", () => {
    expect(parseStoreArt(null)).toEqual({});
    expect(parseStoreArt({ response: { store_items: [{ appid: "x" }] } })).toEqual({});
  });
});

describe("storeArtFor", () => {
  it("fetches once, caches for a week, and falls back to the cache offline", async () => {
    const dir = mkdtempSync(join(tmpdir(), "store-art-"));
    let now = 1_000;
    const fetch = vi.fn<(url: string) => Promise<Response>>(() => json(body));
    const first = await storeArtFor([2492670], dir, { fetch, now: () => now });
    expect(first[2492670]?.hero).toContain("library_hero.jpg");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(decodeURIComponent(String(fetch.mock.calls[0]?.[0]))).toContain('"include_assets":true');
    expect(JSON.parse(readFileSync(join(dir, "store-art.json"), "utf8"))["2492670"].fetched).toBe(1_000);

    await storeArtFor([2492670], dir, { fetch, now: () => now });
    expect(fetch).toHaveBeenCalledTimes(1);

    now += 8 * 24 * 60 * 60 * 1000;
    const offline = vi.fn(() => Promise.reject(new Error("offline")));
    expect(await storeArtFor([2492670], dir, { fetch: offline, now: () => now })).toEqual(first);
    expect(offline).toHaveBeenCalledTimes(1);
  });
  it("returns nothing when Steam fails and nothing is cached", async () => {
    const dir = mkdtempSync(join(tmpdir(), "store-art-"));
    expect(await storeArtFor([2131630], dir, { fetch: () => json({}, false), now: () => 1 })).toEqual({});
    expect(await storeArtFor([], dir, { fetch: vi.fn(), now: () => 1 })).toEqual({});
  });
});
