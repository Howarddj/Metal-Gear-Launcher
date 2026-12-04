import { afterEach, expect, it, vi } from "vitest";
import { join } from "node:path";

// requireGameClosed only runs on Windows; pretend we are there.
const exec = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ execFile: Object.assign(vi.fn(), {
  [Symbol.for("nodejs.util.promisify.custom")]: exec,
}) }));
vi.mock("node:fs/promises", () => ({ readdir: vi.fn(async (dir: string) => dir.endsWith("test-install")
  ? [{ name: "mgs4.exe", isFile: () => true }] : Promise.reject(Object.assign(new Error("x"), { code: "ENOENT" }))) }));

const platform = process.platform;
afterEach(() => { Object.defineProperty(process, "platform", { value: platform }); vi.clearAllMocks(); });

it("uses tasklist when PowerShell prints nothing (Wine's stub powershell.exe)", async () => {
  Object.defineProperty(process, "platform", { value: "win32" });
  const { requireGameClosed } = await import("../electron/main/settings/processGuard");
  const game = join(process.cwd(), "test-install");

  exec.mockResolvedValueOnce({ stdout: "" }).mockResolvedValueOnce({ stdout: "\"explorer.exe\",\"1\",\"Console\",\"1\",\"1 K\"\n" });
  await expect(requireGameClosed(game)).resolves.toBeUndefined();
  expect(String(exec.mock.calls[1]?.[0])).toBe("tasklist");

  exec.mockResolvedValueOnce({ stdout: "" }).mockResolvedValueOnce({ stdout: "\"MGS4.exe\",\"7\",\"Console\",\"1\",\"1 K\"\n" });
  await expect(requireGameClosed(game)).rejects.toThrow("Close MGS4.exe");

  // Nothing at all to go on still fails closed.
  exec.mockResolvedValueOnce({ stdout: "" }).mockResolvedValueOnce({ stdout: "" });
  await expect(requireGameClosed(game)).rejects.toThrow("Could not verify");
});
