// Fails when the built ./react export is incomplete or reaches for the site's own proxy.
// The editor ships without a proxy of its own: a host passes one in, so "/api/" must not be in the build.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "dist-core/react";

const { exports } = JSON.parse(readFileSync("package.json", "utf8"));
const component = exports["./react"];
const targets = [
  ["./react types", component?.types],
  ["./react default", component?.default],
  ["./react/style.css", exports["./react/style.css"]],
];

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else yield path;
  }
}

const problems = [];
for (const [name, target] of targets) {
  if (typeof target !== "string") problems.push(`${name} is not in exports`);
  else if (!existsSync(target)) problems.push(`${name}: ${target} is missing`);
}

if (existsSync(OUT)) {
  for (const path of files(OUT)) {
    if (readFileSync(path, "latin1").includes("/api/"))
      problems.push(`${path} contains "/api/"`);
  }
} else {
  problems.push(`${OUT}/ is missing (run "pnpm build:core" first)`);
}

if (problems.length > 0) {
  console.error(`React export check failed:\n${problems.join("\n")}`);
  process.exit(1);
}
console.log("React export check passed: targets exist, no /api/ in the build.");
