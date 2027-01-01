import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const target = process.argv[2] === "firefox" ? "firefox" : "chrome";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "dist", target);

process.env.FULLSNAP_TARGET = target;
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

await build({ configFile: join(root, "vite.pages.config.ts") });
await build({ configFile: join(root, "vite.background.config.ts") });
await build({ configFile: join(root, "vite.content.config.ts") });

const manifest = JSON.parse(readFileSync(join(root, "manifests", `${target}.json`), "utf8"));
writeFileSync(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
cpSync(join(root, "public"), outDir, { recursive: true });

// pdf-lib and the packages it brings in are bundled, and their licenses require these notices.
const bundled = ["pdf-lib", "@pdf-lib/standard-fonts", "@pdf-lib/upng", "pako", "tslib"];
const notices = bundled.map((name) => {
  const directory = join(root, "node_modules", name);
  const { version, license } = JSON.parse(readFileSync(join(directory, "package.json"), "utf8"));
  const file = readdirSync(directory).find((entry) => /^licen[cs]e/i.test(entry));
  if (!file) throw new Error(`No license file found for ${name}.`);
  return `${name} ${version} (${license})\n\n${readFileSync(join(directory, file), "utf8").trim()}\n`;
});
writeFileSync(join(outDir, "THIRD-PARTY-LICENSES.txt"), notices.join(`\n${"-".repeat(72)}\n\n`));
cpSync(join(root, "LICENSE"), join(outDir, "LICENSE.txt"));

console.log(`Built FullSnap for ${target} -> ${outDir}`);
