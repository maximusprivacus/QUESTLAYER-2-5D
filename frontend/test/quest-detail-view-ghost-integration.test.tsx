import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

function readQuestDetailView() {
  return readFileSync(
    resolve(process.cwd(), "frontend/src/components/QuestDetailView.tsx"),
    "utf8"
  );
}

test("QuestDetailView keeps ghost metadata injection optional and additive", () => {
  const source = readQuestDetailView();

  assert.match(source, /ghostCompatibility\?: GhostQuestCompatibility \| null;/);
  assert.match(source, /ghostAvatar\?: GhostAvatarRenderState \| null;/);
  assert.match(source, /ghostRarityScore\?: number;/);
  assert.match(source, /<GhostQuestInlineSummary/);
});

test("QuestDetailView keeps ghost messaging advisory instead of blocking completion", () => {
  const source = readQuestDetailView();

  assert.match(source, /Ghost advisory:/);
  assert.doesNotMatch(source, /Ghost gating:/);
});
