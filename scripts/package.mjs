// Builds the store packages and the manual-install zip for the version in package.json.
// Run `npm run build` first.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

mkdirSync("store", { recursive: true });
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
// Windows' own tar writes zip files with forward slashes. Git's tar may come first on PATH and cannot.
const tar = process.platform === "win32" ? join(process.env.SystemRoot, "System32", "tar.exe") : "bsdtar";

function zip(directory, name) {
  const output = resolve("store", name);
  rmSync(output, { force: true });
  execFileSync(tar, ["-a", "-cf", output, "-C", directory, ...readdirSync(directory)]);
  console.log(`Packaged store/${name}`);
}

for (const target of ["chrome", "firefox"]) {
  const manifest = JSON.parse(readFileSync(join("dist", target, "manifest.json"), "utf8"));
  if (manifest.version !== version) {
    throw new Error(`dist/${target} is version ${manifest.version}, expected ${version}. Run npm run build.`);
  }
  zip(join("dist", target), `fullsnap-${target}-${version}.zip`);
}

// The name has no version so that the releases/latest/download link always works.
const manualZip = "FullSnap-Chrome-Edge.zip";
const manual = mkdtempSync(join(tmpdir(), "fullsnap-manual-"));
try {
  const folder = join(manual, "FullSnap");
  cpSync(join("dist", "chrome"), folder, { recursive: true });
  // The store's public key gives this copy the store's extension ID, so history and options survive
  // updates and folder moves. The store sets the key itself, so it is left out of the store package.
  const key = readFileSync("manifests/chrome-store-key.txt", "utf8").trim();
  const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
  writeFileSync(join(folder, "manifest.json"), `${JSON.stringify({ ...manifest, key }, null, 2)}\n`);
  const steps = readFileSync("scripts/manual-install.txt", "utf8").replace("{version}", version);
  writeFileSync(join(manual, "INSTALL.txt"), steps.replace(/\r?\n/g, "\r\n"));
  zip(manual, manualZip);
  const hash = createHash("sha256").update(readFileSync(join("store", manualZip))).digest("hex");
  writeFileSync(join("store", "SHA256SUMS.txt"), `${hash}  ${manualZip}\n`);
} finally {
  rmSync(manual, { recursive: true, force: true });
}

const staging = mkdtempSync(join(tmpdir(), "fullsnap-sources-"));
try {
  for (const path of ["src", "manifests", "public", "scripts", "test"]) {
    cpSync(path, join(staging, path), { recursive: true });
  }
  const files = readdirSync(".").filter((name) =>
    /^(package(-lock)?|tsconfig)\.json$|^vite\..*\.ts$|\.html$|^LICENSE$/.test(name),
  );
  for (const file of files) cpSync(file, join(staging, file));
  cpSync("BUILD.md", join(staging, "README.md"));
  cpSync("README.md", join(staging, "PROJECT_README.md"));
  zip(staging, `fullsnap-firefox-${version}-sources.zip`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
