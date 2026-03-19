import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

test("QuestMap stays decoupled from ghost modules", () => {
  const source = readFileSync(
    resolve(process.cwd(), "frontend/src/map/QuestMap.tsx"),
    "utf8"
  );

  assert.doesNotMatch(source, /layers\/ghost/);
  assert.match(source, /import type \{ QuestMapExtension \} from "\.\/extensions";/);
  assert.match(source, /extensions\?: QuestMapExtension\[\];/);
});
