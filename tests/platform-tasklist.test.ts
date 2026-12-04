import { describe, expect, it } from "vitest";
import { parseTasklistCsv } from "../electron/main/platform/tasklist";

describe("tasklist CSV parsing", () => {
  it("returns image names from CSV rows", () => {
    const out = "\"mgs4.exe\",\"1234\",\"Console\",\"1\",\"812,004 K\"\r\n\"Metal Gear Launcher.exe\",\"88\",\"Console\",\"1\",\"9 K\"\r\n";
    expect(parseTasklistCsv(out)).toEqual(["mgs4.exe", "Metal Gear Launcher.exe"]);
  });
  it("treats Windows' no-match INFO line as no processes", () => {
    expect(parseTasklistCsv("INFO: No tasks are running which match the specified criteria.\r\n")).toEqual([]);
  });
  it("treats Wine's empty output as no processes", () => {
    expect(parseTasklistCsv("")).toEqual([]);
    expect(parseTasklistCsv("\n")).toEqual([]);
  });
  it("unescapes doubled quotes", () => {
    expect(parseTasklistCsv("\"odd\"\"name.exe\",\"1\"\n")).toEqual(["odd\"name.exe"]);
  });
});
