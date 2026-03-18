# GitHub Handoff Guide

Last updated: 2026-03-14

## 1) Pre-push checklist

Run:

```bash
npm ci
npm run verify
```

Expected:
- backend tests pass,
- frontend/backend build pass,
- no local secrets committed.

## 2) Initialize repository (if this folder is not yet a Git repo)

```bash
git init
git add .
git commit -m "chore: questlayer handoff baseline"
```

## 3) Connect remote and push

```bash
git branch -M main
git remote add origin <YOUR_GITHUB_REPO_URL>
git push -u origin main
```

## 4) CI behavior

The included workflow `.github/workflows/ci.yml` runs:
- `npm ci`
- `npm test`
- `npm run build`

on every push and pull request.

## 5) Recommended repository settings

1. Enable branch protection on `main`:
- require PR,
- require CI pass.
2. Enable Dependabot security updates.
3. Add repository topics:
- `questlayer`
- `maplibre`
- `nextjs`
- `express`

