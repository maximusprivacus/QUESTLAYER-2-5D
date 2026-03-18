-- Run once on existing DBs that still have radius capped at 140 m (S/M/L/XL demo needs up to 1000 m).
ALTER TABLE zones DROP CONSTRAINT IF EXISTS zones_radius_check;
ALTER TABLE zones ADD CONSTRAINT zones_radius_check CHECK (radius >= 40 AND radius <= 1200);
