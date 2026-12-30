// Chromium on a dev machine. With CI set (pull requests and the release run), every browser,
// under xvfb because headless Firefox has no WebGL without a display.
// Plain Node, so the same command runs under sh and cmd.exe.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const test = [cli, "test"];
const args = process.argv.slice(2);

const [command, commandArgs] = process.env.CI
  ? ["xvfb-run", ["--auto-servernum", process.execPath, ...test, ...args]]
  : [process.execPath, [...test, "--project=chromium", ...args]];

const { status, error } = spawnSync(command, commandArgs, { stdio: "inherit" });
if (error) console.error(error);
// `status` is null when the child never started or was killed by a signal.
process.exit(status ?? 1);
