import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/d1-migrate.yml", import.meta.url), "utf8");
assert.match(
  workflow,
  /migrate:[\s\S]*?if:\s*github\.ref == ['"]refs\/heads\/main['"]/,
  "Production D1 migration job must be restricted to main"
);
assert.match(
  workflow,
  /workflow_dispatch/,
  "Manual migration workflow must remain available, but its job must be guarded"
);
console.log("Production D1 migration branch guard: PASS");
