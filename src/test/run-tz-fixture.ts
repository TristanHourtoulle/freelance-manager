import { execFileSync } from "node:child_process"
import path from "node:path"

/**
 * Runs a tsx fixture script in a fresh child process whose `TZ` is forced.
 *
 * A child process is the only reliable way to exercise a non-UTC timezone:
 * `vi.setSystemTime` only fakes `Date.now()`, and Node caches the resolved
 * timezone, so mutating `process.env.TZ` in a running test is unreliable.
 *
 * @param scriptPath - Absolute path of the fixture script to run with tsx.
 * @param tz - IANA timezone name set as `TZ` (e.g. "Europe/Paris").
 * @param extraEnv - Extra environment variables for the child process.
 * @returns The parsed JSON the fixture wrote to stdout.
 * @throws {Error} When the child process exits with a non-zero code or its stdout is not valid JSON.
 */
export function runTzFixture(
  scriptPath: string,
  tz: string,
  extraEnv: Readonly<Record<string, string>> = {},
): unknown {
  const tsxBin = path.resolve(process.cwd(), "node_modules/.bin/tsx")
  const stdout = execFileSync(tsxBin, [scriptPath], {
    env: { ...process.env, ...extraEnv, TZ: tz },
    encoding: "utf8",
  })
  return JSON.parse(stdout)
}
