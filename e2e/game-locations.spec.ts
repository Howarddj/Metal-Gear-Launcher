import { test, expect, _electron as electron } from "@playwright/test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";

// A Tri-Pack style install somewhere Steam doesn't know about: scanning finds it, the game
// becomes launch-only ("Ready to launch") and starts from its own executable.
test("scanning a folder finds older PC releases and launches them from their exe", async () => {
  const root = await mkdtemp(join(tmpdir(), "hub-locations-"));
  const data = join(root, "Launcher data"), steam = join(root, "Steam");
  const games = join(root, "prefix", "drive_c", "Games", "Metal Gear Tri-Pack");
  const app = await (async () => {
    await mkdir(join(steam, "steamapps"), { recursive: true });
    await writeFile(join(steam, "steam.exe"), "synthetic fixture");
    for (const file of ["Metal Gear Solid/mgsi.exe", "Metal Gear Solid/mgsvr.exe", "Metal Gear Solid 2 Substance/bin/mgs2_sse.exe", "Metal Gear/MetalGear.exe"]) {
      await mkdir(dirname(join(games, file)), { recursive: true });
      await writeFile(join(games, file), "synthetic fixture");
    }
    return electron.launch({ args: [join(__dirname, "../out/main/index.js"), "--game", "mgs1"], env: {
      ...process.env, HUB_DATA_DIR: data, HUB_STEAM_ROOT: steam, HUB_WINDOWED: "1", HUB_FAKE_LAUNCH: "1",
    } });
  })();
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog;
    }, join(root, "prefix"));
    const screen = page.getByTestId("not-installed-screen");
    await expect(screen).toBeVisible({ timeout: 20000 });
    await expect(screen.getByRole("heading", { name: "No games installed", exact: true })).toBeVisible();

    await screen.getByRole("button", { name: "Scan for Games", exact: true }).click();
    await expect(screen.getByRole("status")).toHaveText("Searched 8 folders — found MG1&2, MGS1, MGS2 — 3 newly added.", { timeout: 20000 });
    await expect(screen.getByText("Ready to launch", { exact: true })).toBeVisible();
    await expect(screen.getByText(join(games, "Metal Gear Solid", "mgsi.exe"), { exact: true })).toBeVisible();
    // With network access, the Steam store box art replaces the neutral wordmark.
    const mgs1Art = (await page.evaluate(() => window.hub.getState())).ok
      ? await page.evaluate(async () => { const r = await window.hub.getState(); return r.ok ? r.value.games.find(g => g.pack.id === "mgs1")?.storeArt : undefined; })
      : undefined;
    if (mgs1Art?.cover) {
      await expect(screen.locator("img.uninstalled-cover")).toHaveAttribute("src", mgs1Art.cover);
      await expect.poll(() => screen.locator("img.uninstalled-cover").evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    await page.screenshot({ path: join(__dirname, "out/game-locations-ready.png") });
    await page.keyboard.press("Tab");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(__dirname, "out/game-locations-selection.png") });
    await page.keyboard.press("Enter");

    const state = await page.evaluate(() => window.hub.getState());
    if (!state.ok) throw new Error(state.error);
    const byId = Object.fromEntries(state.value.games.map(game => [game.pack.id, game]));
    expect(byId.mgs1).toMatchObject({ installed: true, launchOnly: true });
    expect(byId.mgs2).toMatchObject({ installed: true, launchOnly: true, exePath: join(games, "Metal Gear Solid 2 Substance", "bin", "mgs2_sse.exe") });
    expect(byId.mg12).toMatchObject({ installed: true, launchOnly: true });
    expect(byId.mgs3?.installed).toBe(false);

    await screen.getByRole("button", { name: "Launch Game", exact: true }).click();
    await expect.poll(async () => (await readFile(join(data, "launch.log"), "utf8").catch(() => "")).trim()).toBe("mgs1");

    await screen.getByRole("button", { name: "Forget Chosen .exe", exact: true }).click();
    await expect(screen.getByText("Not installed", { exact: true })).toBeVisible();
    await expect(screen.getByRole("button", { name: "Launch Game" })).toHaveCount(0);
  } finally {
    await app.close();
    if (dirname(resolve(root)) !== resolve(tmpdir())) throw new Error("Unexpected fixture directory");
    await rm(root, { recursive: true, force: true });
  }
});
