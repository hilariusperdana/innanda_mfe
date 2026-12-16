import { cpSync, existsSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docs = resolve(root, "docs");
const templates = resolve(root, "templates");

if (existsSync(templates)) {
  cpSync(templates, resolve(docs, "templates"), { recursive: true });
}
writeFileSync(resolve(docs, ".nojekyll"), "");
console.log("Postbuild: templates copied + .nojekyll written to docs/");
