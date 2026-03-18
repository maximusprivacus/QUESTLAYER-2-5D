# QuestLayer UAT Plan

Last updated: 2026-03-14

## Goal

Validate that a new user can install, launch, understand, and complete the main game loops without assistance.

## Environment options

### Quick local (no Docker)

```bash
npm install
npm run demo
```

Frontend: `http://localhost:3005` (or printed port)  
Backend health: `http://localhost:3013/health`

### Production-like local UAT

```bash
npm install
npm run uat
```

This runs backend (`start`) + frontend (`next start`) after build.

## Core test scenarios

1. First-time onboarding
- Open app.
- Create traveler profile.
- Confirm first mission card appears and can be opened.

2. Map interaction
- Move player (WASD/arrows and marker drag).
- Open zone detail from map.
- Verify quest detail opens and returns without layout overlap.

3. Quest completion
- Complete an AUTO or QUESTION quest.
- Confirm XP increment and success notice.

4. Layer switch
- Switch `CoreLayer -> GhostLayer -> CoreLayer`.
- Confirm no blocking errors and content updates.

5. Staking flow
- Open Stake panel.
- Perform Stake and Unstake.
- Verify totals and tier update.

6. Messaging flow
- Open Chat.
- Send encrypted message to another profile.
- Confirm thread refresh.

7. Create flow
- Open Create panel.
- Submit a quest (if XP allows).
- Confirm quest appears in relevant zone list.

## UX acceptance checks

- No overlapping controls that prevent key actions.
- Primary actions are visible and reachable with one-hand mobile grip.
- Touch targets feel comfortable (no precision tapping needed).
- Notices do not block critical buttons.
- Switching panels preserves map context and orientation.

## Bug report template

```text
Title:
Environment:
Steps to reproduce:
Expected:
Actual:
Screenshot/video:
Severity: (critical/high/medium/low)
```
