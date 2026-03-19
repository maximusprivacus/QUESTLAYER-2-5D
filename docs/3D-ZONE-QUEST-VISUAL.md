# 3D Zone & Quest Visual Specification

This document specifies the behavior of floating 3D objects rendered above zone centers and quest pin locations in the QuestLayer map. The implementation lives in `frontend/src/map/ZoneThreeLayer.ts` and is rendered as a MapLibre custom layer synchronized with the map camera.

## Overview

Two categories of 3D markers float above the map:

| Marker type | Position | Visual | Purpose |
|-------------|----------|--------|---------|
| **Zone beacon** | Zone center (`zone.latitude`, `zone.longitude`) | Large primitive + glyph texture + torus ring on ground | Marks zone hub |
| **Quest pin** | Quest location or zone center fallback | Small floating diamond + purple tint | Marks individual quest objective |

Both marker types rotate continuously and are only rendered within a configurable radius of the player to keep GPU usage bounded.

## Zone beacons

### Geometry

Each zone gets one of four primitive shapes, selected deterministically from `hashId(zone.zoneId + "shape") % 4`:

| Kind | Shape | Parameters |
|------|-------|------------|
| 0 | Box | 9 x 9 x 9 |
| 1 | Cylinder | radius 5.5, height 1.8, 40 segments |
| 2 | Sphere | radius 6.2, 20x16 segments |
| 3 | Tetrahedron | radius 7.5 |

### Height

Floating height `h` is derived from zone radius:

```
h = clamp(zone.radius * 0.18 + 12, 14, 26)
```

Zones with `sizeTier === "XL"` get `+4` additional height. Zones with `sizeTier === "S"` get `-2`.

### Texture

A 256x256 canvas texture with a radial gradient background and an emoji glyph:
- Glyph comes from `zone.poiGlyph` (trimmed, max 4 chars) or a default set.
- Event zones (`zoneKind === "event"`) use a warm gold gradient instead of the blue default.
- Staker gate zones (`zoneKind === "staker_gate"`) use a purple gradient.

### Rotation

Per-frame continuous rotation:
- `rotation.x = t * rx + phase`
- `rotation.y = t * ry + phase * 1.7`
- `rotation.z = t * 0.08 * rx`

Where `rx`, `ry`, `phase` are derived from zone ID hashes for visual variety.

### Torus ring (ground indicator)

A flat torus ring sits at ground level (z=0) below each zone beacon:
- Inner radius: 6m, outer radius: 9m, segments: 32x4.
- Color matches zone status: teal for `inside`, blue for `nearby`, green for `completed`, red-pink for `available`.
- Semi-transparent (`opacity: 0.35`), no rotation.

## Quest pins (3D)

### When to show

Quest pins render as 3D markers when:
1. The quest has explicit `locationLatitude`/`locationLongitude` (standalone pin quest).
2. OR the quest is a non-default quest inside a zone.

Default quests that share the zone center position are NOT rendered as separate 3D objects (the zone beacon represents them).

### Deduplication

If a quest pin is within 5 meters of a zone center, it is skipped to avoid overlap with the zone beacon.

### Geometry

All quest pins use an **OctahedronGeometry** (diamond shape) with radius 3.0 — visually smaller than zone beacons.

### Height

Quest pins float at `h = 10` meters (below zone beacons to create visual hierarchy).

### Material

- Purple-tinted gradient texture (`#a78bfa` primary, `#7c3aed` dark).
- Money quests (`questCategory === "money"`) use a gold gradient (`#f5b341` primary).
- Slightly more transparent than zone beacons (`opacity: 0.88`).

### Rotation

Slower, single-axis Y rotation for a gentle spin effect:
- `rotation.y = t * 0.6 + phase`

No X or Z rotation — quest pins should feel calm, like collectible pickups.

## Performance limits

| Constant | Value | Description |
|----------|-------|-------------|
| `NEAR_RADIUS_M` | 5500 | Only render markers within this distance from player |
| `MAX_NEAR_ZONES` | 48 | Maximum zone beacons rendered |
| `MAX_NEAR_QUEST_PINS` | 32 | Maximum quest pin markers rendered |
| `REBUILD_GRID` | 0.004 | Lat/lng grid granularity for rebuild key (avoids rebuilding every frame) |

Meshes are rebuilt only when the player moves to a new grid cell or the zone/quest list changes. The rebuild key includes both zone IDs and quest IDs to detect changes.

## Lighting

Shared Three.js scene lighting for both marker types:
- HemisphereLight: sky `#a8d8ff`, ground `#0a0c14`, intensity 1.05
- DirectionalLight: white, intensity 0.85, position (80, 120, 140)
- PointLight: teal `#6af0d2`, intensity 1.4, range 420m, position (0, 0, 95)

## Data flow

```
QuestMap component
  ├── zones: ZoneSummary[] (each zone has .quests[])
  ├── standaloneQuests: QuestSummary[]
  └── ZoneThreeLayer.setData(zones, standaloneQuests, playerPosition)
        ├── pickNearZones() → zone beacons
        ├── pickNearQuestPins() → quest pin markers
        └── buildDetailMeshes() → Three.js scene
```

## File locations

| File | Role |
|------|------|
| `frontend/src/map/ZoneThreeLayer.ts` | Three.js custom layer implementation |
| `frontend/src/map/QuestMap.tsx` | MapLibre map component, passes data to ZoneThreeLayer |
| `frontend/src/game/constants.ts` | Shared constants (radii, limits) |
| `frontend/src/game/types.ts` | `ZoneSummary`, `QuestSummary` type definitions |
