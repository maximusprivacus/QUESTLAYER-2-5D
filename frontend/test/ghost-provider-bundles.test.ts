import assert from "node:assert/strict";
import test from "node:test";

import type { GhostFeatureFlags } from "../src/layers/ghost/featureFlags";
import { GHOST_FEATURE_FLAGS } from "../src/layers/ghost/featureFlags";
import { resolveGhostProviderBundle } from "../src/layers/ghost/providerBundles";

function buildFlags(overrides: Partial<GhostFeatureFlags>): GhostFeatureFlags {
  return {
    ...GHOST_FEATURE_FLAGS,
    ...overrides
  };
}

test("provider resolver selects the source-backed bundle when official asset adapters are enabled", () => {
  const bundle = resolveGhostProviderBundle(
    buildFlags({
      enableGhostMockData: true,
      enableGhostLiveAavegotchiProviders: false,
      enableGhostSvgRendering: true,
      enableGhostContractReads: true
    })
  );

  assert.equal(bundle.mode, "source-backed");
  assert.equal(bundle.composition, "fallback-composed");
  assert.equal(bundle.label, "Mock data + official asset renderers");
  assert.equal(bundle.capabilities.sourceBackedAssets, true);
});

test("provider resolver can fall back to a pure mock bundle", () => {
  const bundle = resolveGhostProviderBundle(
    buildFlags({
      enableGhostMockData: true,
      enableGhostLiveAavegotchiProviders: false,
      enableGhostSvgRendering: false,
      enableGhostContractReads: false
    })
  );

  assert.equal(bundle.mode, "mock");
  assert.equal(bundle.composition, "mock");
  assert.equal(bundle.capabilities.sourceBackedAssets, false);
});

test("provider resolver exposes live-ready bundle with subgraph when enabled", () => {
  const bundle = resolveGhostProviderBundle(
    buildFlags({
      enableGhostLiveAavegotchiProviders: true,
      enableGhostSubgraphReads: true
    })
  );

  assert.equal(bundle.mode, "live-ready");
  assert.equal(bundle.composition, "source-backed");
  assert.equal(bundle.capabilities.liveDomainData, true);
  assert.ok(bundle.notes.some((entry) => entry.includes("subgraph")));
});

test("provider resolver exposes live-ready fallback when subgraph is disabled", () => {
  const bundle = resolveGhostProviderBundle(
    buildFlags({
      enableGhostLiveAavegotchiProviders: true,
      enableGhostSubgraphReads: false
    })
  );

  assert.equal(bundle.mode, "live-ready");
  assert.equal(bundle.composition, "fallback-composed");
  assert.equal(bundle.capabilities.liveDomainData, false);
  assert.ok(bundle.notes.some((entry) => entry.includes("Subgraph") || entry.includes("enableGhostSubgraphReads")));
});
