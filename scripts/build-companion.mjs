import { build } from "esbuild";
import { cp, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const output = resolve(process.argv[2] ?? "build/fjg-vault-center-companion");
await mkdir(output, { recursive: true });
await build({
  entryPoints: ["src/companion-plugin.ts"],
  bundle: true,
  external: ["obsidian"],
  format: "cjs",
  target: "es2018",
  minify: true,
  outfile: resolve(output, "main.js"),
});
for (const file of ["styles.css", "manifest.json"]) await cp("companion/" + file, resolve(output, file));
