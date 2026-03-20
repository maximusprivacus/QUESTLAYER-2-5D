import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

function readSource(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("useSelectionState owns shell entity selection identifiers and reset transitions", () => {
  const source = readSource("frontend/src/runtime/useSelectionState.ts");

  assert.match(source, /selectedZoneId/);
  assert.match(source, /selectedQuestId/);
  assert.match(source, /selectedEncounterId/);
  assert.match(source, /selectedPlaceId/);
  assert.match(source, /selectZone:/);
  assert.match(source, /selectQuest:/);
  assert.match(source, /selectEncounter:/);
  assert.match(source, /backFromExploreZoneDetail/);
  assert.match(source, /clearAllSelections/);
});

test("useDetailSurfaceState centralizes shell open close and back transitions", () => {
  const source = readSource("frontend/src/runtime/useDetailSurfaceState.ts");

  assert.match(source, /closePanel/);
  assert.match(source, /showPanel/);
  assert.match(source, /openZoneFromExplore/);
  assert.match(source, /openQuestFromList/);
  assert.match(source, /openEncounter/);
  assert.match(source, /closeQuestModal/);
  assert.match(source, /closeEncounterModal/);
  assert.match(source, /detailSurface: "zone" \| "quest" \| "encounter" \| null/);
});

test("entity detail and encounter interaction hooks keep v2 primary read and action orchestration out of QuestLayerPage", () => {
  const page = readSource("frontend/src/components/QuestLayerPage.tsx");
  const detailHook = readSource("frontend/src/runtime/useEntityDetailState.ts");
  const interactionHook = readSource("frontend/src/runtime/useEncounterInteractionState.ts");

  assert.match(page, /useSelectionState\(/);
  assert.match(page, /useDetailSurfaceState\(/);
  assert.match(page, /useEntityDetailState\(/);
  assert.match(page, /useEncounterInteractionState\(/);

  assert.match(detailHook, /fetchV2ZoneDetail\(/);
  assert.match(detailHook, /fetchV2QuestDetail\(/);
  assert.match(detailHook, /fetchV2EncounterDetail\(/);
  assert.match(detailHook, /fetchV2EncounterList\(/);
  assert.match(detailHook, /fetchV2PlaceDetail\(/);
  assert.match(detailHook, /apiRequest<ZoneDetails>/);
  assert.match(detailHook, /apiRequest<QuestDetailsResponse>/);

  assert.match(interactionHook, /engageV2Encounter\(/);
  assert.match(interactionHook, /resolveV2Encounter\(/);
  assert.match(interactionHook, /requireActiveProfile/);
  assert.doesNotMatch(page, /async function handleEncounterEngage/);
  assert.doesNotMatch(page, /async function handleEncounterResolve/);
});
