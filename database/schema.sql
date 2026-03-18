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

CREATE TABLE IF NOT EXISTS zones (
  zone_id UUID PRIMARY KEY,
  layer_id TEXT NOT NULL DEFAULT 'core' REFERENCES layers(layer_id) ON DELETE CASCADE,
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
ALTER TABLE zones ADD COLUMN IF NOT EXISTS loot_score INTEGER NOT NULL DEFAULT 0;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS loot_tier TEXT NOT NULL DEFAULT 'low';
ALTER TABLE zones ADD COLUMN IF NOT EXISTS shape_seed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS is_temporary BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS active_from TIMESTAMPTZ;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS active_until TIMESTAMPTZ;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS event_tag TEXT;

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

CREATE INDEX IF NOT EXISTS quests_zone_idx ON quests(zone_id);
CREATE INDEX IF NOT EXISTS zones_layer_idx ON zones(layer_id);
CREATE INDEX IF NOT EXISTS quests_layer_idx ON quests(layer_id);
CREATE INDEX IF NOT EXISTS zones_temporary_idx ON zones(is_temporary, active_from, active_until);
CREATE INDEX IF NOT EXISTS quests_category_idx ON quests(quest_category);
CREATE INDEX IF NOT EXISTS quest_completions_wallet_idx ON quest_completions(wallet_address);
CREATE INDEX IF NOT EXISTS messages_thread_idx ON messages(from_address, to_address, created_at DESC);
CREATE INDEX IF NOT EXISTS xp_logs_wallet_idx ON xp_logs(wallet_address, created_at DESC);
CREATE INDEX IF NOT EXISTS reward_events_wallet_idx ON reward_events(wallet_address, created_at DESC);

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT '';
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS badges JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS valid_on_date DATE;
CREATE INDEX IF NOT EXISTS zones_valid_on_date_idx ON zones(valid_on_date);
ALTER TABLE zones ADD COLUMN IF NOT EXISTS is_daily_pool BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS size_tier TEXT NOT NULL DEFAULT 'M';
ALTER TABLE zones ADD COLUMN IF NOT EXISTS drop_rate_pct INTEGER NOT NULL DEFAULT 50;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS min_stake_usd INTEGER NOT NULL DEFAULT 0;
ALTER TABLE zones ADD COLUMN IF NOT EXISTS zone_kind TEXT NOT NULL DEFAULT 'standard';
