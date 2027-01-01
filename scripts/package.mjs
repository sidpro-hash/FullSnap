// Builds the store packages for the version in package.json. Run `npm run build` first.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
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
