import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// Image names from `tasklist /FO CSV /NH` output, one per process.
//
// Windows prints "INFO: No tasks are running which match the specified criteria." when a
// filter matches nothing; Wine's tasklist prints nothing at all in that case. Only quoted CSV
// rows are counted, so both mean "no processes" instead of relying on the INFO text.
export function parseTasklistCsv(stdout: string): string[] {
  const names: string[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const match = /^"((?:[^"]|"")*)",/.exec(line.trim());
    if (match?.[1]) names.push(match[1].replace(/""/g, "\""));
  }
  return names;
}

// Runs `tasklist /FO CSV /NH` with optional `/FI` clauses (e.g. `PID eq 1234`,
// `IMAGENAME eq mgs4.exe`; both are supported by Wine's tasklist too) and returns the
// matching image names.
export async function tasklistNames(filters: string[] = []): Promise<string[]> {
  const args = ["/FO", "CSV", "/NH"];
  for (const filter of filters) args.push("/FI", filter);
  const { stdout } = await execFileAsync("tasklist", args, { windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024 });
  return parseTasklistCsv(String(stdout));
}
