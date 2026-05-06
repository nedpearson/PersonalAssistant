#!/usr/bin/env node
/**
 * Post-codegen fix: removes entries from the generated types/index.ts
 * that conflict with names already exported from the Zod api.ts, then
 * rewrites lib/api-zod/src/index.ts to a clean two-line barrel.
 */
import { readFileSync, writeFileSync, readdirSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");
const apiZodSrc = resolve(root, "lib/api-zod/src");
const generatedDir = resolve(apiZodSrc, "generated");
const typesDir = resolve(generatedDir, "types");

// 1. Collect all names exported from api.ts (Zod schemas – values+types).
const apiTs = readFileSync(resolve(generatedDir, "api.ts"), "utf8");
const apiExports = new Set(
  [...apiTs.matchAll(/^export (?:const|type|enum|interface) (\w+)/gm)].map(
    (m) => m[1]
  )
);

// 2. Find which files in types/ export a conflicting name.
const typesFiles = readdirSync(typesDir).filter(
  (f) => f.endsWith(".ts") && f !== "index.ts"
);
const conflictingFiles = new Set();

for (const file of typesFiles) {
  const content = readFileSync(resolve(typesDir, file), "utf8");
  const names = [
    ...content.matchAll(/^export (?:type |interface |enum )?(\w+)/gm),
  ].map((m) => m[1]);
  if (names.some((n) => apiExports.has(n))) {
    conflictingFiles.add(file.replace(/\.ts$/, ""));
    console.log(`  Skipping conflicting type: ${file} (exports: ${names.filter(n => apiExports.has(n)).join(", ")})`);
  }
}

// 3. Rewrite types/index.ts, skipping conflicting barrel entries.
const typesIndex = readFileSync(resolve(typesDir, "index.ts"), "utf8");
const fixedTypesIndex = typesIndex
  .split("\n")
  .filter((line) => {
    const m = line.match(/export \* from ['"]\.\/(.+)['"]/);
    return !m || !conflictingFiles.has(m[1]);
  })
  .join("\n");
writeFileSync(resolve(typesDir, "index.ts"), fixedTypesIndex);

// 4. Rewrite lib/api-zod/src/index.ts to a clean barrel without api.schemas.
writeFileSync(
  resolve(apiZodSrc, "index.ts"),
  'export * from "./generated/api";\nexport type * from "./generated/types";\n'
);

console.log("fix-zod-index: done");
