import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

function readPage(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("core route shells still point at their expected default panels", () => {
  assert.match(readPage("frontend/src/pages/index.tsx"), /defaultPanel="map"/);
  assert.match(readPage("frontend/src/pages/profile.tsx"), /defaultPanel="profile"/);
  assert.match(readPage("frontend/src/pages/settings.tsx"), /defaultPanel="settings"/);
});

test("legacy dock routes still redirect into the main shell", () => {
  assert.match(readPage("frontend/src/pages/messages.tsx"), /router\.replace\("\/\?open=messages"\)/);
  assert.match(readPage("frontend/src/pages/stake.tsx"), /router\.replace\("\/\?open=staking"\)/);
  assert.match(readPage("frontend/src/pages/create-quest.tsx"), /router\.replace\("\/\?open=create"\)/);
});

test("standalone quest detail route remains present for deep links", () => {
  const source = readPage("frontend/src/pages/quest/[questId].tsx");

  assert.match(source, /export default function QuestDetailPage/);
  assert.match(source, /fetchV2QuestDetail\(/);
  assert.match(source, /apiRequest<QuestDetailsResponse>/);
  assert.match(source, /layer_id: layerId/);
  assert.match(source, /sanitizeSelectableLayerId/);
});
