import type { DatabaseAdapter, ZoneSummary } from "../types/domain.js";
import type { VisibilityZoneSummaryDTO } from "../../../shared/dto/index.js";

type ZoneDefaultsSource = Pick<
  ZoneSummary,
  "name" | "zoneKind" | "lootTier" | "radius"
> &
  Partial<Pick<ZoneSummary, "zoneId">>;

type VisibilityDefaultsSource = Pick<
  VisibilityZoneSummaryDTO,
  "name" | "zoneKind" | "lootTier" | "radius"
> &
  Partial<Pick<VisibilityZoneSummaryDTO, "zoneId">>;

export interface EncounterTemplateDefaults {
  templateKey: string;
  encounterKind: "monster" | "anomaly" | "guardian";
  difficultyLabel: "easy" | "medium" | "hard";
  spawnTtlSec: number;
  engagementRadiusM: number;
  promptDefaults: {
    promptKind: "riddle_question";
    promptText: string;
    hintText: string;
    answerFormat: "free_text";
    expectedAnswer: string;
  };
  rewardDefaults: {
    xpReward: number;
    label: string;
  };
  cooldownDefaults: {
    successSec: number;
    failSec: number;
    despawnSec: number;
  };
}

export interface EncounterTemplateRow {
  template_id: string;
  template_key: string;
  layer_id: string | null;
  source_binding_type: "zone_kind_loot_tier";
  source_zone_kind: "standard" | "event" | "staker_gate";
  source_loot_tier: "low" | "medium" | "high";
  encounter_kind: "monster" | "anomaly" | "guardian";
  difficulty_label: "easy" | "medium" | "hard";
  prompt_defaults: {
    promptKind?: "riddle_question";
    promptTextTemplate?: string;
    hintTextTemplate?: string;
    answerFormat?: "free_text";
    expectedAnswer?: string;
  };
  reward_defaults: {
    xpReward?: number;
    label?: string;
  };
  cooldown_defaults: {
    successSec?: number;
    failSec?: number;
    despawnSec?: number;
  };
  spawn_ttl_sec: number | string;
  engagement_radius_ratio: number | string;
  engagement_radius_min_m: number | string;
  engagement_radius_max_m: number | string;
  is_enabled: boolean;
}

export function normalizeEncounterAnswer(answer: string): string {
  return answer.trim().toLowerCase().replace(/\s+/g, " ");
}

export function buildEncounterTemplateKey(input: {
  zoneKind: "standard" | "event" | "staker_gate";
  lootTier: "low" | "medium" | "high";
}) {
  return `zone-default:${input.zoneKind}:${input.lootTier}`;
}

export function deriveEncounterTemplateDefaults(
  zone: ZoneDefaultsSource | VisibilityDefaultsSource
): EncounterTemplateDefaults {
  const encounterKind =
    zone.zoneKind === "event"
      ? "anomaly"
      : zone.zoneKind === "staker_gate"
        ? "guardian"
        : "monster";
  const difficultyLabel =
    zone.lootTier === "high" ? "hard" : zone.lootTier === "medium" ? "medium" : "easy";
  const engagementRadiusM = Math.max(18, Math.min(zone.radius * 0.35, 55));
  const expectedAnswer = normalizeEncounterAnswer(encounterKind);

  return {
    templateKey: buildEncounterTemplateKey({
      zoneKind: zone.zoneKind,
      lootTier: zone.lootTier
    }),
    encounterKind,
    difficultyLabel,
    spawnTtlSec: 300,
    engagementRadiusM,
    promptDefaults: {
      promptKind: "riddle_question",
      promptText:
        encounterKind === "guardian"
          ? `At ${zone.name}, name the guardian type to hold your ground.`
          : encounterKind === "anomaly"
            ? `At ${zone.name}, type the anomaly kind to stabilize it.`
            : `At ${zone.name}, type the monster kind to dispel it.`,
      hintText: `Hint: this ${difficultyLabel} encounter uses its kind name as the answer.`,
      answerFormat: "free_text",
      expectedAnswer
    },
    rewardDefaults: {
      xpReward:
        (difficultyLabel === "hard" ? 3 : difficultyLabel === "medium" ? 2 : 1) +
        (encounterKind === "guardian" ? 1 : 0),
      label: "Encounter XP reward"
    },
    cooldownDefaults: {
      successSec: 180,
      failSec: 60,
      despawnSec: 90
    }
  };
}

function materializeEncounterTemplateDefaults(
  zone: ZoneDefaultsSource | VisibilityDefaultsSource,
  row: EncounterTemplateRow
): EncounterTemplateDefaults {
  const engagementRadiusRatio = Number(row.engagement_radius_ratio);
  const engagementRadiusMin = Number(row.engagement_radius_min_m);
  const engagementRadiusMax = Number(row.engagement_radius_max_m);
  const difficultyLabel = row.difficulty_label;
  const encounterKind = row.encounter_kind;
  const promptTextTemplate =
    row.prompt_defaults.promptTextTemplate ??
    (encounterKind === "guardian"
      ? "At {zoneName}, name the guardian type to hold your ground."
      : encounterKind === "anomaly"
        ? "At {zoneName}, type the anomaly kind to stabilize it."
        : "At {zoneName}, type the monster kind to dispel it.");
  const hintTextTemplate =
    row.prompt_defaults.hintTextTemplate ??
    "Hint: this {difficultyLabel} encounter uses its kind name as the answer.";
  const expectedAnswer = normalizeEncounterAnswer(
    row.prompt_defaults.expectedAnswer ?? encounterKind
  );

  return {
    templateKey: row.template_key,
    encounterKind,
    difficultyLabel,
    spawnTtlSec: Number(row.spawn_ttl_sec),
    engagementRadiusM: Math.max(
      engagementRadiusMin,
      Math.min(zone.radius * engagementRadiusRatio, engagementRadiusMax)
    ),
    promptDefaults: {
      promptKind: row.prompt_defaults.promptKind ?? "riddle_question",
      promptText: promptTextTemplate
        .replaceAll("{zoneName}", zone.name)
        .replaceAll("{difficultyLabel}", difficultyLabel)
        .replaceAll("{encounterKind}", encounterKind),
      hintText: hintTextTemplate
        .replaceAll("{zoneName}", zone.name)
        .replaceAll("{difficultyLabel}", difficultyLabel)
        .replaceAll("{encounterKind}", encounterKind),
      answerFormat: row.prompt_defaults.answerFormat ?? "free_text",
      expectedAnswer
    },
    rewardDefaults: {
      xpReward: Number(row.reward_defaults.xpReward ?? 0),
      label: String(row.reward_defaults.label ?? "Encounter reward")
    },
    cooldownDefaults: {
      successSec: Number(row.cooldown_defaults.successSec ?? 180),
      failSec: Number(row.cooldown_defaults.failSec ?? 60),
      despawnSec: Number(row.cooldown_defaults.despawnSec ?? 90)
    }
  };
}

async function loadEncounterTemplateRow(
  db: DatabaseAdapter,
  input: {
    layerId?: string;
    zoneKind: "standard" | "event" | "staker_gate";
    lootTier: "low" | "medium" | "high";
  }
): Promise<EncounterTemplateRow | null> {
  const result = await db.query<EncounterTemplateRow>(
    `
      SELECT
        template_id,
        template_key,
        layer_id,
        source_binding_type,
        source_zone_kind,
        source_loot_tier,
        encounter_kind,
        difficulty_label,
        prompt_defaults,
        reward_defaults,
        cooldown_defaults,
        spawn_ttl_sec,
        engagement_radius_ratio,
        engagement_radius_min_m,
        engagement_radius_max_m,
        is_enabled
      FROM encounter_templates
      WHERE is_enabled = TRUE
        AND source_binding_type = 'zone_kind_loot_tier'
        AND source_zone_kind = $1
        AND source_loot_tier = $2
        AND (layer_id = $3 OR layer_id IS NULL)
      ORDER BY CASE WHEN layer_id = $3 THEN 0 ELSE 1 END, created_at DESC
      LIMIT 1
    `,
    [input.zoneKind, input.lootTier, input.layerId ?? null]
  );

  return result.rows[0] ?? null;
}

export async function resolveEncounterTemplateDefaults(
  db: DatabaseAdapter,
  input: {
    layerId?: string;
    source: ZoneDefaultsSource | VisibilityDefaultsSource;
  }
): Promise<EncounterTemplateDefaults> {
  const row = await loadEncounterTemplateRow(db, {
    layerId: input.layerId,
    zoneKind: input.source.zoneKind,
    lootTier: input.source.lootTier
  });

  if (!row) {
    return deriveEncounterTemplateDefaults(input.source);
  }

  return materializeEncounterTemplateDefaults(input.source, row);
}
