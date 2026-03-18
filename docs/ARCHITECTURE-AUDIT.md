# QuestLayer 2.5D Architecture Audit

Last updated: 2026-03-14

## 1) Repository structure

```text
backend/   -> Express API + domain services + DB adapter + tests
database/  -> SQL schema + deterministic seed generator
frontend/  -> Next.js UI + MapLibre map + gameplay shell
docs/      -> handoff and testing documentation
```

## 2) Module map

- `backend/src/controllers/*`: REST endpoint boundaries.
- `backend/src/services/*`: domain logic (zones, quests, profile, staking, messaging, layers, grid).
- `backend/src/db/*`: runtime DB adapter (`pg` and in-memory `pg-mem`) and initialization.
- `database/schema.sql`: canonical DB structure.
- `database/seed.ts`: deterministic world generation + seed apply helpers used by backend init/tests.
- `frontend/src/components/QuestLayerPage.tsx`: app shell/orchestration (state, panels, request flow, mission guidance).
- `frontend/src/map/QuestMap.tsx`: MapLibre rendering, layer setup, selection mechanics, player marker.
- `frontend/src/hooks/*`: simulation input and mock nearby players.
- `frontend/src/utils/api.ts`: frontend API transport + error normalization.

## 3) Findings (with action)

### High

1. GitHub portability issue in docs
- Symptom: local absolute file links in README are not portable to GitHub.
- Action: moved to repository-relative references and added dedicated handoff docs.
- Status: fixed.

2. Missing GitHub verification pipeline
- Symptom: no CI guardrails for regressions before merge.
- Action: added `.github/workflows/ci.yml` (install, test, build).
- Status: fixed.

3. Transaction safety risk for multi-step economy writes
- Symptom: service methods used `BEGIN/COMMIT` over a pooled adapter without pinning one DB client.
- Risk: in real PostgreSQL pool usage, statements may execute on different connections and lose atomicity.
- Action: added `backend/src/db/transaction.ts` and migrated staking/quest flows to `runInTransaction(...)`.
- Status: fixed.

4. Authentication is wallet-address based without signed challenge verification
- Symptom: API accepts wallet address directly in requests.
- Risk: identity spoofing is possible in non-trusted environments.
- Action: keep as MVP for local testing; require signed nonce challenge before production.
- Status: open (known MVP limitation).

### Medium

5. Request race/stale response risk in frontend
- Symptom: changing layer/zone/quest rapidly could lead to stale fetch completion ordering.
- Action: added `AbortController` cancellation on world/profile/zone/quest/message effects.
- Status: fixed.

6. High request frequency during movement
- Symptom: player movement could trigger frequent world fetches.
- Action: introduced throttled network sync position (`WORLD_SYNC_*`) decoupled from local movement loop.
- Status: fixed.

7. Layer switch stale zone fetch (`404 Zone not found`) noise
- Symptom: stale selected zone from previous layer could produce transient 404.
- Action: layer-consistency checks before zone/quest detail fetch and earlier reset on layer switch.
- Status: fixed.

8. Economy/financial actions have no anti-abuse controls
- Symptom: no rate limit or per-endpoint abuse guard on stake/quest completion paths.
- Risk: noisy clients can stress API in public test deployments.
- Action: recommended middleware rate-limits + request-idempotency for sensitive operations.
- Status: open (recommended before public beta).

### Low

9. Developer UX warning for cross-origin dev origin
- Symptom: Next dev warning about `allowedDevOrigins`.
- Action: added `allowedDevOrigins` in `frontend/next.config.js`.
- Status: fixed.

10. WebGL headless warnings
- Symptom: SwiftShader/ReadPixels warnings in headless browser audits.
- Action: documented as non-blocking for user-facing behavior in local dev/prod browser.
- Status: accepted (non-functional warning in headless environment).

## 4) Residual risks

- Map-heavy rendering still depends on client GPU/browser quality; lower-end devices may need additional adaptive quality controls.
- In-memory demo mode is intentionally not production parity (good for UAT onboarding, not for release economics/security behavior).

## 5) Recommended next hardening

1. Add backend integration tests for all staking edge cases (concurrency and precision).
2. Add a dedicated Playwright smoke script to CI for one deterministic flow (login -> quest open -> layer switch).
3. Add production runbook checks (health endpoint, seed behavior, DB migration order).
