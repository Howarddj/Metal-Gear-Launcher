import { test, expect, _electron as electron } from "@playwright/test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";

// The update banner installs the update in-app: Y downloads (with progress) and hands over to
// the installer; if that fails, Y opens the release page instead.
test("the update banner installs updates and falls back to the release page", async () => {
  const root = await mkdtemp(join(tmpdir(), "hub-update-"));
  const steam = join(root, "Steam");
  await mkdir(join(steam, "steamapps"), { recursive: true });
  await writeFile(join(steam, "steam.exe"), "synthetic fixture");
  const app = await electron.launch({ args: [join(__dirname, "../out/main/index.js")], env: {
    ...process.env, HUB_DATA_DIR: join(root, "data"), HUB_STEAM_ROOT: steam, HUB_WINDOWED: "1",
  } });
  try {
    const page = await app.firstWindow();
    await app.evaluate(({ ipcMain, BrowserWindow }) => {
      const asset = (name: string) => ({ name, size: 100, url: `https://github.com/Howarddj/Metal-Gear-Launcher/releases/download/v9.0.0/${name}` });
      const info = { version: "9.0.0", url: "https://github.com/Howarddj/Metal-Gear-Launcher/releases/tag/v9.0.0",
        installer: asset("MetalGearLauncher-Setup-x64-9.0.0.exe"), checksums: asset("latest.yml") };
      const calls = { install: 0, open: 0 };
      (globalThis as { updateCalls?: typeof calls }).updateCalls = calls;
      ipcMain.removeHandler("hub:getUpdate");
      ipcMain.handle("hub:getUpdate", () => ({ ok: true, value: info }));
      ipcMain.removeHandler("hub:installUpdate");
      ipcMain.handle("hub:installUpdate", async () => {
        calls.install++;
        const window = BrowserWindow.getAllWindows()[0]!;
        window.webContents.send("hub:update:progress", { received: 42, total: 100 });
        await new Promise(r => setTimeout(r, 1500));
        return calls.install === 1 ? { ok: true, value: undefined } : { ok: false, error: "Download failed (HTTP 500)." };
      });
      ipcMain.removeHandler("hub:openUpdate");
      ipcMain.handle("hub:openUpdate", () => { calls.open++; return { ok: true, value: undefined }; });
    });
    const calls = () => app.evaluate(() => (globalThis as unknown as { updateCalls: { install: number; open: number } }).updateCalls);

    await page.reload();
    const banner = page.getByTestId("update-banner");
    await expect(banner).toHaveText("Update v9.0.0 available, press Y to install", { timeout: 20000 });
    // Y is only handled once the startup screen has gone.
    await expect(page.getByTestId("hub-content")).not.toHaveAttribute("inert", /.*/, { timeout: 60000 });
    await page.keyboard.press("y");
    await expect(banner).toHaveText("Downloading update v9.0.0… 42%");
    await expect(banner).toHaveText("Installing update v9.0.0, the launcher will restart");
    await page.keyboard.press("y");
    expect(await calls()).toEqual({ install: 1, open: 0 });

    // A fresh session whose install fails: Y then opens the release page.
    await page.reload();
    await expect(banner).toHaveText("Update v9.0.0 available, press Y to install", { timeout: 20000 });
    await expect(page.getByTestId("hub-content")).not.toHaveAttribute("inert", /.*/, { timeout: 60000 });
    await page.keyboard.press("y");
    await expect(banner).toHaveText("Update failed: Download failed (HTTP 500). Press Y to open the release page");
    await page.keyboard.press("y");
    await expect.poll(calls).toEqual({ install: 2, open: 1 });
  } finally {
    await app.close();
    if (dirname(resolve(root)) !== resolve(tmpdir())) throw new Error("Unexpected fixture directory");
    await rm(root, { recursive: true, force: true });
  }
});
