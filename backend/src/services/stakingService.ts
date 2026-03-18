import { randomUUID } from "node:crypto";

import type {
  DatabaseAdapter,
  RewardEvent,
  StakingOverview
} from "../types/domain.js";
import { runInTransaction } from "../db/transaction.js";
import { ApiError } from "./errors.js";
import { ensureProfile } from "./profileService.js";

const APY = 0.03;
const SECONDS_PER_YEAR = 365 * 24 * 60 * 60;

interface StakingPositionRow {
  wallet_address: string;
  staked_usd: string | number;
  pending_yield_usd: string | number;
  total_withdrawn_usd: string | number;
  total_quest_rewards_usd: string | number;
  last_yield_at: string;
  updated_at: string;
}

function toNumber(value: string | number) {
  return typeof value === "number" ? value : Number(value);
}

function resolveTier(stakedUsd: number): "none" | "tier10" | "tier100" {
  if (stakedUsd >= 100) {
    return "tier100";
  }
  if (stakedUsd >= 10) {
    return "tier10";
  }
  return "none";
}

function resolveNextTier(stakedUsd: number) {
  if (stakedUsd < 10) {
    return 10;
  }
  if (stakedUsd < 100) {
    return 100;
  }
  return null;
}

function buildOverview(row: StakingPositionRow): StakingOverview {
  const stakedUsd = Number(toNumber(row.staked_usd).toFixed(2));
  const pendingYieldUsd = Number(toNumber(row.pending_yield_usd).toFixed(6));
  const totalWithdrawnUsd = Number(toNumber(row.total_withdrawn_usd).toFixed(2));
  const totalQuestRewardsUsd = Number(toNumber(row.total_quest_rewards_usd).toFixed(2));

  return {
    walletAddress: row.wallet_address,
    apy: APY,
    stakedUsd,
    pendingYieldUsd,
    totalWithdrawnUsd,
    totalQuestRewardsUsd,
    tier: resolveTier(stakedUsd),
    nextTierUsd: resolveNextTier(stakedUsd),
    updatedAt: row.updated_at
  };
}

function mapRewardEvent(row: Record<string, unknown>): RewardEvent {
  return {
    rewardEventId: String(row.reward_event_id),
    walletAddress: String(row.wallet_address),
    source: String(row.source),
    questId: row.quest_id ? String(row.quest_id) : null,
    amountUsd: Number(row.amount_usd),
    details: (row.details as Record<string, unknown>) ?? {},
    createdAt: String(row.created_at)
  };
}

async function ensureStakingPosition(db: DatabaseAdapter, walletAddress: string) {
  await ensureProfile(db, walletAddress);
  await db.query(
    `
      INSERT INTO staking_positions (
        wallet_address,
        staked_usd,
        pending_yield_usd,
        total_withdrawn_usd,
        total_quest_rewards_usd,
        last_yield_at,
        updated_at
      )
      VALUES ($1, 0, 0, 0, 0, NOW(), NOW())
      ON CONFLICT (wallet_address) DO NOTHING
    `,
    [walletAddress]
  );
}

async function getRawStakingPosition(
  db: DatabaseAdapter,
  walletAddress: string
): Promise<StakingPositionRow> {
  await ensureStakingPosition(db, walletAddress);
  const result = await db.query(
    `
      SELECT
        wallet_address,
        staked_usd,
        pending_yield_usd,
        total_withdrawn_usd,
        total_quest_rewards_usd,
        last_yield_at,
        updated_at
      FROM staking_positions
      WHERE wallet_address = $1
    `,
    [walletAddress]
  );

  return result.rows[0] as unknown as StakingPositionRow;
}

async function savePendingYield(
  db: DatabaseAdapter,
  walletAddress: string,
  pendingYieldUsd: number
) {
  await db.query(
    `
      UPDATE staking_positions
      SET pending_yield_usd = $2,
          last_yield_at = NOW(),
          updated_at = NOW()
      WHERE wallet_address = $1
    `,
    [walletAddress, pendingYieldUsd]
  );
}

async function accrueYieldInternal(db: DatabaseAdapter, walletAddress: string) {
  const row = await getRawStakingPosition(db, walletAddress);
  const now = Date.now();
  const lastYieldAt = new Date(row.last_yield_at).getTime();
  const elapsedSeconds = Math.max(0, (now - lastYieldAt) / 1000);
  const stakedUsd = toNumber(row.staked_usd);
  const pendingYield = toNumber(row.pending_yield_usd);
  const newYield = stakedUsd * APY * (elapsedSeconds / SECONDS_PER_YEAR);
  const nextPending = Number((pendingYield + newYield).toFixed(6));

  await savePendingYield(db, walletAddress, nextPending);

  return getRawStakingPosition(db, walletAddress);
}

export async function getStakingOverview(db: DatabaseAdapter, walletAddress: string) {
  const row = await accrueYieldInternal(db, walletAddress);
  return buildOverview(row);
}

export async function listRewardEvents(
  db: DatabaseAdapter,
  walletAddress: string,
  limit = 8
) {
  await ensureStakingPosition(db, walletAddress);
  const result = await db.query(
    `
      SELECT
        reward_event_id,
        wallet_address,
        source,
        quest_id,
        amount_usd,
        details,
        created_at
      FROM reward_events
      WHERE wallet_address = $1
      ORDER BY created_at DESC
      LIMIT $2
    `,
    [walletAddress, Math.max(1, Math.min(limit, 30))]
  );

  return result.rows.map((row) => mapRewardEvent(row as Record<string, unknown>));
}

export async function stakeUsd(db: DatabaseAdapter, walletAddress: string, amountUsd: number) {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    throw new ApiError(400, "Stake amount must be greater than zero.");
  }

  await runInTransaction(db, async (transactionDb) => {
    await accrueYieldInternal(transactionDb, walletAddress);
    await transactionDb.query(
      `
        UPDATE staking_positions
        SET staked_usd = staked_usd + $2,
            updated_at = NOW()
        WHERE wallet_address = $1
      `,
      [walletAddress, amountUsd]
    );
  });

  return getStakingOverview(db, walletAddress);
}

export async function unstakeUsd(db: DatabaseAdapter, walletAddress: string, amountUsd: number) {
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    throw new ApiError(400, "Unstake amount must be greater than zero.");
  }

  await runInTransaction(db, async (transactionDb) => {
    await accrueYieldInternal(transactionDb, walletAddress);
    const row = await getRawStakingPosition(transactionDb, walletAddress);
    const stakedUsd = toNumber(row.staked_usd);
    if (amountUsd > stakedUsd) {
      throw new ApiError(400, "Cannot unstake more than current staked amount.");
    }

    await transactionDb.query(
      `
        UPDATE staking_positions
        SET staked_usd = staked_usd - $2,
            updated_at = NOW()
        WHERE wallet_address = $1
      `,
      [walletAddress, amountUsd]
    );
  });

  return getStakingOverview(db, walletAddress);
}

export async function withdrawYield(db: DatabaseAdapter, walletAddress: string) {
  const withdrawnUsd = await runInTransaction(db, async (transactionDb) => {
    const accrued = await accrueYieldInternal(transactionDb, walletAddress);
    const pending = toNumber(accrued.pending_yield_usd);
    if (pending <= 0) {
      throw new ApiError(400, "No pending yield to withdraw.");
    }

    await transactionDb.query(
      `
        UPDATE staking_positions
        SET pending_yield_usd = 0,
            total_withdrawn_usd = total_withdrawn_usd + $2,
            updated_at = NOW()
        WHERE wallet_address = $1
      `,
      [walletAddress, pending]
    );

    await transactionDb.query(
      `
        INSERT INTO reward_events (
          reward_event_id,
          wallet_address,
          source,
          quest_id,
          amount_usd,
          details
        )
        VALUES ($1, $2, 'staking_yield_withdraw', NULL, $3, $4::jsonb)
      `,
      [
        randomUUID(),
        walletAddress,
        Number(pending.toFixed(2)),
        JSON.stringify({ apy: APY })
      ]
    );

    return Number(pending.toFixed(2));
  });

  return {
    withdrawnUsd,
    staking: await getStakingOverview(db, walletAddress)
  };
}

export async function registerQuestMoneyReward(
  db: DatabaseAdapter,
  input: {
    walletAddress: string;
    questId: string;
    amountUsd: number;
    tier: "none" | "tier10" | "tier100";
  }
) {
  if (input.amountUsd <= 0) {
    return;
  }

  await ensureStakingPosition(db, input.walletAddress);
  await db.query(
    `
      UPDATE staking_positions
      SET total_quest_rewards_usd = total_quest_rewards_usd + $2,
          updated_at = NOW()
      WHERE wallet_address = $1
    `,
    [input.walletAddress, input.amountUsd]
  );

  await db.query(
    `
      INSERT INTO reward_events (
        reward_event_id,
        wallet_address,
        source,
        quest_id,
        amount_usd,
        details
      )
      VALUES ($1, $2, 'money_quest', $3, $4, $5::jsonb)
    `,
    [
      randomUUID(),
      input.walletAddress,
      input.questId,
      Number(input.amountUsd.toFixed(2)),
      JSON.stringify({ tier: input.tier })
    ]
  );
}
