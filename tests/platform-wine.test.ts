import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { isWine, shouldDisableGpu } from "../electron/main/platform/wine";

const platform = process.platform;
afterEach(() => Object.defineProperty(process, "platform", { value: platform }));

function fakeSystemRoot(header: string): string {
  const root = mkdtempSync(join(tmpdir(), "sysroot-"));
  mkdirSync(join(root, "System32"));
  const dll = Buffer.alloc(1024);
  dll.write("MZ", 0, "latin1");
  dll.write(header, 64, "latin1");
  writeFileSync(join(root, "System32", "ntdll.dll"), dll);
  return root;
}

it("detects Wine from the builtin marker in ntdll.dll", () => {
  Object.defineProperty(process, "platform", { value: "win32" });
  expect(isWine(fakeSystemRoot("Wine builtin DLL"))).toBe(true);
  expect(isWine(fakeSystemRoot("This program cannot be run in DOS mode."))).toBe(false);
  expect(isWine(join(tmpdir(), "no-such-windows-dir"))).toBe(false);
});

it("is never Wine off Windows", () => {
  Object.defineProperty(process, "platform", { value: "linux" });
  expect(isWine(fakeSystemRoot("Wine builtin DLL"))).toBe(false);
});

it("turns the GPU off under Wine, with env overrides", () => {
  expect(shouldDisableGpu({}, () => true)).toBe(true);
  expect(shouldDisableGpu({}, () => false)).toBe(false);
  expect(shouldDisableGpu({ HUB_GPU: "1" }, () => true)).toBe(false);
  expect(shouldDisableGpu({ HUB_DISABLE_GPU: "1" }, () => false)).toBe(true);
});
