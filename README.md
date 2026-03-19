# QuestLayer

QuestLayer is a playable MVP for a geo-based exploration game set around Plzen, Czech Republic. The app combines a Next.js map client, an Express API, seeded PostgreSQL world data, and a lightweight 2.5D Three.js layer rendered on top of MapLibre GL.

## What is included

- 200 seeded exploration zones inside a 10 km radius of central Plzen
- 200 seeded quests, one default quest per zone
- Layer foundation with `core` and `ghost` definitions plus layer-bound world payload endpoint
- Zone entry, quest validation, XP rewards, reputation, reviews, and community quest creation
- Encrypted-message placeholder flow where the server stores only encrypted payloads
- Map-focused UI with dedicated map, profile, messages, create-quest, and settings screens
- Docker Compose PostgreSQL setup, SQL schema, TypeScript seed generator, and automated tests

## Tech stack

- Frontend: Next.js, React, TypeScript, Tailwind CSS, MapLibre GL, Three.js
- Backend: Node.js, Express, TypeScript, PostgreSQL via `pg`
- Database: PostgreSQL schema in [`database/schema.sql`](database/schema.sql), deterministic seed generator in [`database/seed.ts`](database/seed.ts)

## Quick start

1. Copy environment defaults if you want a local `.env`:

   ```bash
   cp .env.example .env
   ```

2. Start PostgreSQL:

   ```bash
   docker compose up -d
   ```

   **Úplný restart DB + nový seed + aplikace** (smaže všechna data v Postgres svazku):

   ```bash
   npm run restart:fresh
   ```

   (Skript: `scripts/full-restart.sh` — uvolní porty 3012/3013, `docker compose down -v`, znovu `up`, `npm run db:seed`, pak `npm run dev`.)

3. Install dependencies:

   ```bash
   npm install
   ```

4. Start the frontend and backend:

   ```bash
   npm run dev
   ```

   The root scripts now launch each workspace from its own folder, which avoids flaky Next.js manifest issues during browser refreshes and automated testing.

   For the fast no-Docker demo mode, you can now start both services with one command too:

   ```bash
   npm run demo
   ```

5. Open:

   - Frontend: [http://localhost:3012](http://localhost:3012)
   - Backend health: [http://localhost:3013/health](http://localhost:3013/health)

The backend applies the SQL schema on boot and seeds the world automatically when the `zones` table is empty.
The frontend now talks to the backend through a built-in Next.js proxy route, so the browser no longer needs to call `localhost:3013` directly.

## Optional no-Docker demo mode

If Docker is unavailable, the backend also supports an in-memory Postgres-compatible mode for local demos:

```bash
npm run demo
```

This mode is only a local fallback. The default workflow still targets PostgreSQL.

## Gameplay loop

1. Open the map centered on Plzen.
2. Create a traveler profile with a simple display name. A local wallet is generated automatically for the MVP.
3. Move with `WASD` or arrow keys, or drag the player marker to simulate location changes.
4. Enter a zone radius to unlock the zone state.
5. Open a quest and complete its confirmation step.
6. Earn `+1 XP` and reputation for completion.
7. Spend `10 XP` to create a community quest.
8. Earn `+1 XP` if another player completes your community quest.

Three demo traveler profiles are seeded so you can switch identities in Settings and test creator rewards or encrypted messaging quickly.

## Map and 2.5D system

- The frontend uses MapLibre GL with light and dark raster basemaps centered on `49.7475, 13.3776`.
- A custom map layer in [`frontend/src/map/ZoneThreeLayer.ts`](frontend/src/map/ZoneThreeLayer.ts) synchronizes a Three.js camera with the map camera.
- **Zone beacons** render as floating primitive meshes (box, cylinder, sphere, tetrahedron) with emoji glyph textures, plus a torus ring at ground level colored by zone status.
- **Quest pins** render as small floating diamond (octahedron) meshes above quest locations, with purple tint for standard quests and gold for money quests.
- Quest pins are deduplicated against zone centers — default quests at the zone hub share the zone beacon instead of spawning a separate 3D object.
- Both marker types rotate continuously and are only rendered within a configurable radius of the player (see [`docs/3D-ZONE-QUEST-VISUAL.md`](docs/3D-ZONE-QUEST-VISUAL.md) for the full spec).
- If WebGL is unavailable, the client falls back to a lightweight radar-style zone surface so onboarding, zone clicks, and quest flow remain playable instead of crashing.
- Marker color reflects zone state:
  - `inside`: teal
  - `nearby`: amber
  - `completed`: blue
  - `available`: crimson
- The player marker is draggable, and the UI also exposes simulation controls for testing.

## Quest validation modes

- `AUTO`: completes automatically once the traveler is inside the zone and opens the quest.
- `QUESTION`: requires the expected answer.
- `SCAN_QR`: uses a demo token entry flow.
- `PHOTO`: accepts an uploaded file reference while inside the zone.

For MVP speed, PHOTO validation checks file presence rather than parsing EXIF geo metadata.

## Messaging

- The client performs a deterministic placeholder encryption step before sending.
- The server stores only `encrypted_content`.
- Threads are fetched through `GET /messages/thread` and decrypted client-side.

## API summary

- `GET /layers`
- `GET /layers/:layerId`
- `GET /layers/:layerId/world`
- `GET /layers/:layerId/grid`
- `GET /zones` (supports optional `layer_id`, `latitude`, `longitude`)
- `GET /zones/:id` (supports optional `layer_id`, `latitude`, `longitude`)
- `GET /zones/quest/:questId` (supports optional `layer_id`)
- `POST /quests/complete`
- `POST /quests/create`
- `GET /profile`
- `POST /messages/send`
- `GET /messages/thread`
- `POST /reviews`

## Testing and verification

Run the backend behavior tests:

```bash
npm test
```

Run a full production-style build:

```bash
npm run build
```

Run all checks before GitHub push:

```bash
npm run verify
```

Run user-testing package in production-like mode:

```bash
npm run uat
```

Create a clean transfer bundle (without caches/artifacts):

```bash
npm run pack:github
```

The automated tests cover:

- seeded zone discovery
- quest completion and XP updates
- creator reward flow
- encrypted message storage and retrieval

## Project layout

```text
questlayer/
  README.md
  docker-compose.yml
  frontend/
  backend/
  database/
```

## Notes

- No access token is required for the included MapLibre raster basemap setup.
- If you need a custom backend host, set `QUESTLAYER_SERVER_API_BASE_URL` for the frontend proxy.
- New auto-created profiles start with starter XP so the quest-creation loop is immediately testable in local demos.

## Handoff docs

- Architecture audit: [`docs/ARCHITECTURE-AUDIT.md`](docs/ARCHITECTURE-AUDIT.md)
- User-testing plan: [`docs/UAT-PLAN.md`](docs/UAT-PLAN.md)
- GitHub handoff steps: [`docs/GITHUB-HANDOFF.md`](docs/GITHUB-HANDOFF.md)
