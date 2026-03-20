CREATE TABLE IF NOT EXISTS user_profiles (
  wallet_address TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  reputation_score INTEGER NOT NULL DEFAULT 0 CHECK (reputation_score >= 0),
  messages_public_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS layers (
  layer_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  typography_family TEXT NOT NULL DEFAULT 'Manrope',
  primary_hex TEXT NOT NULL DEFAULT '#168A4C',
  accent_hex TEXT NOT NULL DEFAULT '#34B86B',
  map_tone TEXT NOT NULL DEFAULT 'light',
  zone_style_hint TEXT NOT NULL DEFAULT 'natural-geofence',
  quest_style_hint TEXT NOT NULL DEFAULT 'exploration',
  avatar_image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  reward_image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS places (
  place_id UUID PRIMARY KEY,
  place_key TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  place_kind TEXT NOT NULL
    CHECK (place_kind IN ('poi', 'landmark', 'venue', 'district_anchor', 'synthetic_anchor')),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  locality_label TEXT,
  region_label TEXT,
  description TEXT,
  display_geometry_geojson JSONB,
  followable_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  followable_slug TEXT,
  sync_origin TEXT,
  external_refs_json JSONB,
  cover_image_url TEXT,
  activity_summary_json JSONB,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE places ADD COLUMN IF NOT EXISTS followable_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE places ADD COLUMN IF NOT EXISTS followable_slug TEXT;
ALTER TABLE places ADD COLUMN IF NOT EXISTS sync_origin TEXT;
ALTER TABLE places ADD COLUMN IF NOT EXISTS external_refs_json JSONB;
ALTER TABLE places ADD COLUMN IF NOT EXISTS cover_image_url TEXT;
ALTER TABLE places ADD COLUMN IF NOT EXISTS activity_summary_json JSONB;

CREATE TABLE IF NOT EXISTS external_place_overlay_snapshots (
  snapshot_id UUID PRIMARY KEY,
  place_id UUID REFERENCES places(place_id) ON DELETE CASCADE,
  place_key TEXT,
  followable_enabled BOOLEAN,
  followable_slug TEXT,
  follower_count INTEGER,
  recent_activity_at TIMESTAMPTZ,
  post_count INTEGER,
  collection_count INTEGER,
  latest_media_preview_json JSONB,
  curator_refs_json JSONB,
  has_external_feed BOOLEAN,
  external_surface_hints JSONB,
  source TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS external_place_overlay_refresh_checkpoints (
  source_name TEXT PRIMARY KEY,
  last_successful_max_updated_at TIMESTAMPTZ,
  last_refresh_attempted_at TIMESTAMPTZ,
  last_refresh_completed_at TIMESTAMPTZ,
  last_generated_at TIMESTAMPTZ,
  last_result_status TEXT
    CHECK (last_result_status IS NULL OR last_result_status IN ('success', 'partial', 'failed')),
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS zones (
  zone_id UUID PRIMARY KEY,
  layer_id TEXT NOT NULL DEFAULT 'core' REFERENCES layers(layer_id) ON DELETE CASCADE,
  place_id UUID REFERENCES places(place_id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  radius INTEGER NOT NULL CHECK (radius BETWEEN 40 AND 1200),
  loot_score INTEGER NOT NULL DEFAULT 0,
  loot_tier TEXT NOT NULL DEFAULT 'low' CHECK (loot_tier IN ('low', 'medium', 'high')),
  loot_table JSONB NOT NULL DEFAULT '[]'::jsonb,
  shape_seed INTEGER NOT NULL DEFAULT 0,
  is_temporary BOOLEAN NOT NULL DEFAULT FALSE,
  active_from TIMESTAMPTZ,
  active_until TIMESTAMPTZ,
  event_tag TEXT,
  district TEXT,
  size_tier TEXT NOT NULL DEFAULT 'M' CHECK (size_tier IN ('S', 'M', 'L', 'XL')),
  drop_rate_pct INTEGER NOT NULL DEFAULT 50 CHECK (drop_rate_pct BETWEEN 1 AND 100),
  min_stake_usd INTEGER NOT NULL DEFAULT 0 CHECK (min_stake_usd >= 0),
  zone_kind TEXT NOT NULL DEFAULT 'standard' CHECK (zone_kind IN ('standard', 'event', 'staker_gate')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE zones ADD COLUMN IF NOT EXISTS layer_id TEXT;
ALTER TABLE zones ALTER COLUMN layer_id SET DEFAULT 'core';
UPDATE zones SET layer_id = 'core' WHERE layer_id IS NULL;
ALTER TABLE zones ALTER COLUMN layer_id SET NOT NULL;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS place_id UUID REFERENCES places(place_id) ON DELETE SET NULL;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS loot_score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS loot_tier TEXT NOT NULL DEFAULT 'low';
ALTER TABLE zones ADD COLUMN IF NOT EXISTS shape_seed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS is_temporary BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS active_from TIMESTAMPTZ;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS active_until TIMESTAMPTZ;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS event_tag TEXT;

CREATE TABLE IF NOT EXISTS routes (
  route_id UUID PRIMARY KEY,
  layer_id TEXT NOT NULL DEFAULT 'core' REFERENCES layers(layer_id) ON DELETE CASCADE,
  place_id UUID REFERENCES places(place_id) ON DELETE SET NULL,
  zone_id UUID REFERENCES zones(zone_id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  route_kind TEXT NOT NULL CHECK (route_kind IN ('linear', 'loop', 'tour')),
  estimated_duration_min INTEGER CHECK (estimated_duration_min IS NULL OR estimated_duration_min > 0),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS route_checkpoints (
  checkpoint_id UUID PRIMARY KEY,
  route_id UUID NOT NULL REFERENCES routes(route_id) ON DELETE CASCADE,
  checkpoint_order INTEGER NOT NULL CHECK (checkpoint_order > 0),
  name TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  radius_meters INTEGER NOT NULL DEFAULT 35 CHECK (radius_meters BETWEEN 5 AND 500),
  place_id UUID REFERENCES places(place_id) ON DELETE SET NULL,
  zone_id UUID REFERENCES zones(zone_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (route_id, checkpoint_order)
);

CREATE TABLE IF NOT EXISTS route_progress (
  route_progress_id UUID PRIMARY KEY,
  route_id UUID NOT NULL REFERENCES routes(route_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'idle'
    CHECK (status IN ('idle', 'active', 'completed', 'abandoned', 'invalidated')),
  completed_checkpoint_count INTEGER NOT NULL DEFAULT 0 CHECK (completed_checkpoint_count >= 0),
  active_checkpoint_id UUID REFERENCES route_checkpoints(checkpoint_id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ,
  last_checkpoint_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (route_id, wallet_address)
);

CREATE TABLE IF NOT EXISTS route_checkpoint_reaches (
  route_checkpoint_reach_id UUID PRIMARY KEY,
  route_id UUID NOT NULL REFERENCES routes(route_id) ON DELETE CASCADE,
  checkpoint_id UUID NOT NULL REFERENCES route_checkpoints(checkpoint_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  checkpoint_order INTEGER NOT NULL CHECK (checkpoint_order > 0),
  reached_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (route_id, checkpoint_id, wallet_address)
);

CREATE TABLE IF NOT EXISTS quests (
  quest_id UUID PRIMARY KEY,
  layer_id TEXT NOT NULL DEFAULT 'core' REFERENCES layers(layer_id) ON DELETE CASCADE,
  zone_id UUID NOT NULL REFERENCES zones(zone_id) ON DELETE CASCADE,
  creator_wallet_address TEXT REFERENCES user_profiles(wallet_address) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  xp_reward INTEGER NOT NULL DEFAULT 1 CHECK (xp_reward > 0),
  required_confirmation TEXT NOT NULL CHECK (required_confirmation IN ('AUTO', 'QUESTION', 'SCAN_QR', 'PHOTO')),
  validation_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  quest_category TEXT NOT NULL DEFAULT 'standard' CHECK (quest_category IN ('standard', 'money')),
  reward_usd_tier0 NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reward_usd_tier0 >= 0),
  reward_usd_tier10 NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reward_usd_tier10 >= 0),
  reward_usd_tier100 NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reward_usd_tier100 >= 0),
  location_latitude DOUBLE PRECISION,
  location_longitude DOUBLE PRECISION,
  location_radius_meters INTEGER,
  image_url TEXT,
  require_checkpoint_order BOOLEAN NOT NULL DEFAULT FALSE,
  max_checkpoint_gap_sec INTEGER,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE quests ADD COLUMN IF NOT EXISTS layer_id TEXT;
ALTER TABLE quests ALTER COLUMN layer_id SET DEFAULT 'core';
UPDATE quests SET layer_id = 'core' WHERE layer_id IS NULL;
ALTER TABLE quests ALTER COLUMN layer_id SET NOT NULL;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS quest_category TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE quests ADD COLUMN IF NOT EXISTS reward_usd_tier0 NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS reward_usd_tier10 NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS reward_usd_tier100 NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS location_latitude DOUBLE PRECISION;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS location_longitude DOUBLE PRECISION;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS location_radius_meters INTEGER;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS require_checkpoint_order BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE quests ADD COLUMN IF NOT EXISTS max_checkpoint_gap_sec INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS quests_default_per_zone_idx
  ON quests (zone_id)
  WHERE is_default = TRUE;

CREATE TABLE IF NOT EXISTS zone_geometries (
  geometry_id UUID PRIMARY KEY,
  zone_id UUID NOT NULL REFERENCES zones(zone_id) ON DELETE CASCADE,
  geometry_kind TEXT NOT NULL CHECK (geometry_kind IN ('rounded_seed', 'polygon')),
  shape_seed INTEGER,
  polygon_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS grid_cells (
  grid_cell_id UUID PRIMARY KEY,
  layer_id TEXT NOT NULL REFERENCES layers(layer_id) ON DELETE CASCADE,
  grid_x INTEGER NOT NULL,
  grid_y INTEGER NOT NULL,
  center_latitude DOUBLE PRECISION NOT NULL,
  center_longitude DOUBLE PRECISION NOT NULL,
  size_meters INTEGER NOT NULL CHECK (size_meters > 0),
  cell_code TEXT NOT NULL,
  generated_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (layer_id, grid_x, grid_y),
  UNIQUE (layer_id, cell_code)
);

CREATE TABLE IF NOT EXISTS quest_completions (
  quest_completion_id UUID PRIMARY KEY,
  quest_id UUID NOT NULL REFERENCES quests(quest_id) ON DELETE CASCADE,
  zone_id UUID NOT NULL REFERENCES zones(zone_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  proof_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (quest_id, wallet_address)
);

CREATE TABLE IF NOT EXISTS reviews (
  review_id UUID PRIMARY KEY,
  quest_id UUID REFERENCES quests(quest_id) ON DELETE SET NULL,
  zone_id UUID REFERENCES zones(zone_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  message_id UUID PRIMARY KEY,
  from_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  to_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  encrypted_content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS xp_logs (
  xp_log_id UUID PRIMARY KEY,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  quest_id UUID REFERENCES quests(quest_id) ON DELETE SET NULL,
  related_wallet_address TEXT REFERENCES user_profiles(wallet_address) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS staking_positions (
  wallet_address TEXT PRIMARY KEY REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  staked_usd NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (staked_usd >= 0),
  pending_yield_usd NUMERIC(14, 6) NOT NULL DEFAULT 0 CHECK (pending_yield_usd >= 0),
  total_withdrawn_usd NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_withdrawn_usd >= 0),
  total_quest_rewards_usd NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_quest_rewards_usd >= 0),
  last_yield_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reward_events (
  reward_event_id UUID PRIMARY KEY,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  source TEXT NOT NULL,
  quest_id UUID REFERENCES quests(quest_id) ON DELETE SET NULL,
  amount_usd NUMERIC(14, 2) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quest_runtime_completions (
  runtime_completion_id UUID PRIMARY KEY,
  quest_id UUID NOT NULL REFERENCES quests(quest_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  completion_source TEXT NOT NULL CHECK (completion_source IN ('manual', 'evaluate_auto')),
  completion_dedup_key TEXT,
  proof_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  legacy_quest_completion_id UUID REFERENCES quest_completions(quest_completion_id) ON DELETE SET NULL,
  xp_granted INTEGER NOT NULL DEFAULT 0,
  reputation_delta INTEGER NOT NULL DEFAULT 0,
  money_reward_usd NUMERIC(14, 2) NOT NULL DEFAULT 0,
  creator_reward_granted BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (quest_id, wallet_address, completion_dedup_key)
);

CREATE TABLE IF NOT EXISTS quest_reward_claims (
  claim_id UUID PRIMARY KEY,
  runtime_completion_id UUID NOT NULL UNIQUE REFERENCES quest_runtime_completions(runtime_completion_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  quest_id UUID NOT NULL REFERENCES quests(quest_id) ON DELETE CASCADE,
  claim_kind TEXT NOT NULL CHECK (claim_kind IN ('reward_bundle')),
  status TEXT NOT NULL CHECK (status IN ('reserved', 'granted', 'voided')),
  reward_preview JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  granted_at TIMESTAMPTZ,
  voided_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS quest_cooldowns (
  cooldown_id UUID PRIMARY KEY,
  quest_id UUID NOT NULL REFERENCES quests(quest_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  runtime_completion_id UUID UNIQUE REFERENCES quest_runtime_completions(runtime_completion_id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cooldown_until_at TIMESTAMPTZ NOT NULL,
  reason_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cleared'))
);

CREATE TABLE IF NOT EXISTS encounter_templates (
  template_id UUID PRIMARY KEY,
  template_key TEXT NOT NULL UNIQUE,
  layer_id TEXT REFERENCES layers(layer_id) ON DELETE CASCADE,
  source_binding_type TEXT NOT NULL DEFAULT 'zone_kind_loot_tier'
    CHECK (source_binding_type IN ('zone_kind_loot_tier')),
  source_zone_kind TEXT NOT NULL CHECK (source_zone_kind IN ('standard', 'event', 'staker_gate')),
  source_loot_tier TEXT NOT NULL CHECK (source_loot_tier IN ('low', 'medium', 'high')),
  encounter_kind TEXT NOT NULL CHECK (encounter_kind IN ('monster', 'anomaly', 'guardian')),
  difficulty_label TEXT NOT NULL CHECK (difficulty_label IN ('easy', 'medium', 'hard')),
  prompt_defaults JSONB NOT NULL DEFAULT '{}'::jsonb,
  reward_defaults JSONB NOT NULL DEFAULT '{}'::jsonb,
  cooldown_defaults JSONB NOT NULL DEFAULT '{}'::jsonb,
  spawn_ttl_sec INTEGER NOT NULL DEFAULT 300,
  engagement_radius_ratio NUMERIC(6, 3) NOT NULL DEFAULT 0.350,
  engagement_radius_min_m NUMERIC(8, 2) NOT NULL DEFAULT 18,
  engagement_radius_max_m NUMERIC(8, 2) NOT NULL DEFAULT 55,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS encounter_runtime_spawns (
  encounter_spawn_id UUID PRIMARY KEY,
  encounter_id UUID NOT NULL UNIQUE,
  encounter_key TEXT NOT NULL,
  layer_id TEXT NOT NULL REFERENCES layers(layer_id) ON DELETE CASCADE,
  source_zone_id UUID NOT NULL REFERENCES zones(zone_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  encounter_kind TEXT NOT NULL CHECK (encounter_kind IN ('monster', 'anomaly', 'guardian')),
  difficulty_label TEXT,
  anchor_latitude NUMERIC(10, 7) NOT NULL,
  anchor_longitude NUMERIC(10, 7) NOT NULL,
  spawn_cell_code TEXT NOT NULL,
  spawn_dedup_key TEXT,
  spawned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  visible_until_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  despawned_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'engaged', 'resolved_success', 'resolved_fail', 'despawned', 'expired'))
);

CREATE TABLE IF NOT EXISTS encounter_runtime_cooldowns (
  cooldown_id UUID PRIMARY KEY,
  encounter_key TEXT NOT NULL,
  layer_id TEXT NOT NULL REFERENCES layers(layer_id) ON DELETE CASCADE,
  source_zone_id UUID NOT NULL REFERENCES zones(zone_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  source_spawn_id UUID REFERENCES encounter_runtime_spawns(encounter_spawn_id) ON DELETE CASCADE,
  reason_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cooldown_until_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'cleared'))
);

CREATE TABLE IF NOT EXISTS encounter_engagements (
  engagement_id UUID PRIMARY KEY,
  encounter_id UUID NOT NULL REFERENCES encounter_runtime_spawns(encounter_id) ON DELETE CASCADE,
  layer_id TEXT NOT NULL REFERENCES layers(layer_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  client_request_id TEXT,
  engagement_revision TEXT NOT NULL,
  prompt_kind TEXT NOT NULL DEFAULT 'riddle_question',
  prompt_text TEXT NOT NULL DEFAULT '',
  hint_text TEXT,
  expected_answer TEXT NOT NULL DEFAULT '',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  answer_submitted TEXT,
  outcome_status TEXT NOT NULL DEFAULT 'pending' CHECK (outcome_status IN ('pending', 'success', 'fail')),
  fail_count INTEGER NOT NULL DEFAULT 0,
  reward_committed BOOLEAN NOT NULL DEFAULT FALSE,
  last_resolve_request_id TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'closed'))
);

CREATE TABLE IF NOT EXISTS encounter_reward_claims (
  claim_id UUID PRIMARY KEY,
  engagement_id UUID NOT NULL UNIQUE REFERENCES encounter_engagements(engagement_id) ON DELETE CASCADE,
  encounter_id UUID NOT NULL REFERENCES encounter_runtime_spawns(encounter_id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL REFERENCES user_profiles(wallet_address) ON DELETE CASCADE,
  claim_kind TEXT NOT NULL DEFAULT 'reward_bundle',
  status TEXT NOT NULL DEFAULT 'granted' CHECK (status IN ('reserved', 'granted', 'voided')),
  reward_preview JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  granted_at TIMESTAMPTZ,
  voided_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS quests_zone_idx ON quests(zone_id);
CREATE INDEX IF NOT EXISTS places_slug_idx ON places(slug);
CREATE INDEX IF NOT EXISTS places_enabled_idx ON places(is_enabled, place_kind);
CREATE INDEX IF NOT EXISTS external_place_overlay_place_idx
  ON external_place_overlay_snapshots(place_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS external_place_overlay_place_key_idx
  ON external_place_overlay_snapshots(place_key, updated_at DESC);
CREATE INDEX IF NOT EXISTS zones_layer_idx ON zones(layer_id);
CREATE INDEX IF NOT EXISTS zones_place_idx ON zones(place_id, layer_id);
CREATE INDEX IF NOT EXISTS quests_layer_idx ON quests(layer_id);
CREATE INDEX IF NOT EXISTS zones_temporary_idx ON zones(is_temporary, active_from, active_until);
CREATE INDEX IF NOT EXISTS quests_category_idx ON quests(quest_category);
CREATE INDEX IF NOT EXISTS quest_completions_wallet_idx ON quest_completions(wallet_address);
CREATE INDEX IF NOT EXISTS messages_thread_idx ON messages(from_address, to_address, created_at DESC);
CREATE INDEX IF NOT EXISTS xp_logs_wallet_idx ON xp_logs(wallet_address, created_at DESC);
CREATE INDEX IF NOT EXISTS reward_events_wallet_idx ON reward_events(wallet_address, created_at DESC);
CREATE INDEX IF NOT EXISTS quest_runtime_completions_wallet_idx
  ON quest_runtime_completions(wallet_address, occurred_at DESC);
CREATE INDEX IF NOT EXISTS quest_runtime_completions_dedup_idx
  ON quest_runtime_completions(quest_id, wallet_address, completion_dedup_key);
CREATE INDEX IF NOT EXISTS quest_reward_claims_wallet_idx
  ON quest_reward_claims(wallet_address, created_at DESC);
CREATE INDEX IF NOT EXISTS quest_cooldowns_wallet_idx
  ON quest_cooldowns(wallet_address, status, cooldown_until_at DESC);
CREATE INDEX IF NOT EXISTS quest_cooldowns_quest_wallet_idx
  ON quest_cooldowns(quest_id, wallet_address, status, cooldown_until_at DESC);
CREATE INDEX IF NOT EXISTS encounter_templates_lookup_idx
  ON encounter_templates(layer_id, source_binding_type, source_zone_kind, source_loot_tier, is_enabled);
CREATE UNIQUE INDEX IF NOT EXISTS encounter_runtime_spawns_dedup_idx
  ON encounter_runtime_spawns(spawn_dedup_key)
  WHERE spawn_dedup_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS encounter_runtime_spawns_wallet_layer_idx
  ON encounter_runtime_spawns(wallet_address, layer_id, status, visible_until_at DESC);
CREATE INDEX IF NOT EXISTS encounter_runtime_spawns_zone_wallet_idx
  ON encounter_runtime_spawns(source_zone_id, wallet_address, status, visible_until_at DESC);
CREATE INDEX IF NOT EXISTS encounter_runtime_cooldowns_wallet_layer_idx
  ON encounter_runtime_cooldowns(wallet_address, layer_id, status, cooldown_until_at DESC);
CREATE INDEX IF NOT EXISTS encounter_runtime_cooldowns_key_wallet_idx
  ON encounter_runtime_cooldowns(encounter_key, wallet_address, status, cooldown_until_at DESC);
CREATE INDEX IF NOT EXISTS encounter_engagements_encounter_wallet_status_idx
  ON encounter_engagements(encounter_id, wallet_address, status, started_at DESC);
CREATE INDEX IF NOT EXISTS encounter_engagements_wallet_client_request_idx
  ON encounter_engagements(wallet_address, client_request_id);
CREATE INDEX IF NOT EXISTS encounter_reward_claims_encounter_wallet_idx
  ON encounter_reward_claims(encounter_id, wallet_address, created_at DESC);

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS badges JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS valid_on_date DATE;
CREATE INDEX IF NOT EXISTS zones_valid_on_date_idx ON zones(valid_on_date);
ALTER TABLE zones ADD COLUMN IF NOT EXISTS is_daily_pool BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS size_tier TEXT NOT NULL DEFAULT 'M';
ALTER TABLE zones ADD COLUMN IF NOT EXISTS drop_rate_pct INTEGER NOT NULL DEFAULT 50;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS min_stake_usd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS zone_kind TEXT NOT NULL DEFAULT 'standard';

-- Ghostlayer: ritual check-ins for kinship persistence
CREATE TABLE IF NOT EXISTS ghost_ritual_check_ins (
  check_in_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_address TEXT NOT NULL,
  node_id TEXT NOT NULL,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  kinship_delta INTEGER NOT NULL DEFAULT 5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ghost_ritual_check_ins_wallet_idx
  ON ghost_ritual_check_ins(wallet_address, checked_in_at DESC);
CREATE INDEX IF NOT EXISTS ghost_ritual_check_ins_node_idx
  ON ghost_ritual_check_ins(node_id, checked_in_at DESC);
