"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProfileOverview, StakingOverview } from "../game/types";
import { apiRequest } from "../utils/api";
import { LoadingState } from "./LoadingState";
import { ScreenLayout } from "./ScreenLayout";

function formatUsd(value: number) {
  return `$${value.toFixed(2)}`;
}

interface StakeScreenProps {
  walletAddress: string | null;
  onBack: () => void;
  className?: string;
}

export function StakeScreen({ walletAddress, onBack, className = "" }: StakeScreenProps) {
  const [overview, setOverview] = useState<ProfileOverview | null>(null);
  const [loading, setLoading] = useState(!!walletAddress);
  const [stakeAmount, setStakeAmount] = useState("");
  const [unstakeAmount, setUnstakeAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!walletAddress) {
      setOverview(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    apiRequest<ProfileOverview>(`/profile?wallet_address=${encodeURIComponent(walletAddress)}`)
      .then((data) => {
        if (!cancelled) setOverview(data);
      })
      .catch(() => {
        if (!cancelled) setOverview(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [walletAddress]);

  const staking: StakingOverview | null = overview?.staking ?? null;

  const estimatedYield = useCallback((amountUsd: number, apy: number) => amountUsd * apy, []);

  const handleStake = useCallback(async () => {
    if (!walletAddress || !staking) return;
    const amount = Number(stakeAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage({ tone: "error", text: "Enter a valid amount." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await apiRequest("/staking/stake", {
        method: "POST",
        body: JSON.stringify({ wallet_address: walletAddress, amount_usd: amount })
      });
      setMessage({ tone: "success", text: `Staked ${formatUsd(amount)}.` });
      setStakeAmount("");
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              staking: {
                ...prev.staking,
                stakedUsd: prev.staking.stakedUsd + amount
              }
            }
          : null
      );
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Stake failed."
      });
    } finally {
      setBusy(false);
    }
  }, [walletAddress, staking, stakeAmount]);

  const handleUnstake = useCallback(async () => {
    if (!walletAddress || !staking) return;
    const amount = Number(unstakeAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage({ tone: "error", text: "Enter a valid amount." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await apiRequest("/staking/unstake", {
        method: "POST",
        body: JSON.stringify({ wallet_address: walletAddress, amount_usd: amount })
      });
      setMessage({ tone: "success", text: `Unstaked ${formatUsd(amount)}.` });
      setUnstakeAmount("");
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              staking: {
                ...prev.staking,
                stakedUsd: Math.max(0, prev.staking.stakedUsd - amount)
              }
            }
          : null
      );
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Unstake failed."
      });
    } finally {
      setBusy(false);
    }
  }, [walletAddress, staking, unstakeAmount]);

  const handleWithdrawYield = useCallback(async () => {
    if (!walletAddress || !staking || staking.pendingYieldUsd <= 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await apiRequest<{ withdrawnUsd: number }>("/staking/withdraw", {
        method: "POST",
        body: JSON.stringify({ wallet_address: walletAddress })
      });
      setMessage({ tone: "success", text: `Withdrawn ${formatUsd(res.withdrawnUsd)}.` });
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              staking: {
                ...prev.staking,
                pendingYieldUsd: 0,
                totalWithdrawnUsd: prev.staking.totalWithdrawnUsd + res.withdrawnUsd
              }
            }
          : null
      );
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "Withdraw failed."
      });
    } finally {
      setBusy(false);
    }
  }, [walletAddress, staking]);

  if (!walletAddress) {
    return (
      <ScreenLayout title="Stake" onBack={onBack} className={className}>
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8">
          <p className="text-center text-xs text-[color:var(--quest-muted)]">
            Sign in on the map to stake and earn from quest rewards.
          </p>
        </div>
      </ScreenLayout>
    );
  }

  if (loading && !overview) {
    return (
      <ScreenLayout title="Stake" onBack={onBack} className={className}>
        <LoadingState />
      </ScreenLayout>
    );
  }

  const s = staking ?? {
    walletAddress,
    apy: 0.03,
    stakedUsd: 0,
    pendingYieldUsd: 0,
    totalWithdrawnUsd: 0,
    totalQuestRewardsUsd: 0,
    tier: "none" as const,
    nextTierUsd: 10,
    updatedAt: new Date().toISOString()
  };

  const calcAmount = Number(stakeAmount) || 0;
  const estimatedYearly = estimatedYield(calcAmount, s.apy);

  return (
    <ScreenLayout title="Stake" onBack={onBack} className={className}>
      <main className="flex flex-1 flex-col gap-4 px-3 py-4 pb-[max(env(safe-area-inset-bottom),1rem)] sm:px-4">
        <section>
          <p className="text-[9px] font-semibold uppercase tracking-wider text-[color:var(--quest-muted)]">
            Staked balance
          </p>
          <p className="mt-0.5 text-2xl font-semibold tracking-tight text-[color:var(--quest-text)]">
            {formatUsd(s.stakedUsd)}
          </p>
          <p className="mt-1 text-[11px] leading-snug text-[color:var(--quest-muted)]">
            Pending {formatUsd(s.pendingYieldUsd)} · {(s.apy * 100).toFixed(1)}% APY
          </p>
        </section>

        <section className="rounded-xl border border-[color:var(--quest-border)] bg-[color:var(--quest-panel-muted)] p-3">
          <p className="text-[9px] font-medium uppercase tracking-wider text-[color:var(--quest-muted)]">
            Calculator
          </p>
          <p className="mt-1 text-[11px] leading-snug text-[color:var(--quest-text)]">
            Stake more for higher tiers & money-quest rewards.
          </p>
          <label className="mt-2 block">
            <span className="text-[10px] text-[color:var(--quest-muted)]">Amount (USD)</span>
            <input
              type="text"
              inputMode="decimal"
              value={stakeAmount}
              onChange={(e) => setStakeAmount(e.target.value)}
              placeholder="0"
              className="quest-input mt-0.5 w-full rounded-xl px-3 py-2 text-sm"
            />
          </label>
          {calcAmount > 0 && (
            <p className="mt-1 text-[10px] text-[color:var(--quest-muted)]">
              Est. yearly: {formatUsd(estimatedYearly)}
            </p>
          )}
          <button
            type="button"
            onClick={handleStake}
            disabled={busy}
            className="quest-primary mt-2 w-full rounded-xl py-2 text-sm"
          >
            Deposit
          </button>
        </section>

        <section>
          <p className="text-[9px] font-medium uppercase tracking-wider text-[color:var(--quest-muted)]">
            Tier
          </p>
          <p className="mt-0.5 text-[11px] text-[color:var(--quest-text)]">
            {s.tier === "tier100" ? "$100+" : s.tier === "tier10" ? "$10+" : "No tier"}
            {s.nextTierUsd != null && s.tier !== "tier100"
              ? ` · Next ${formatUsd(s.nextTierUsd)}`
              : ""}
          </p>
        </section>

        {message && (
          <p
            className={
              message.tone === "error" ? "text-[11px] text-rose-400" : "text-[11px] text-emerald-400"
            }
          >
            {message.text}
          </p>
        )}

        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <label className="min-w-0 flex-1">
              <span className="sr-only">Unstake amount USD</span>
              <input
                type="text"
                inputMode="decimal"
                value={unstakeAmount}
                onChange={(e) => setUnstakeAmount(e.target.value)}
                placeholder="Unstake USD"
                className="quest-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </label>
            <button
              type="button"
              onClick={handleUnstake}
              disabled={busy}
              className="quest-secondary shrink-0 rounded-xl px-4 py-2 text-xs"
            >
              Unstake
            </button>
          </div>
          <button
            type="button"
            onClick={handleWithdrawYield}
            disabled={busy || s.pendingYieldUsd <= 0}
            className="quest-primary w-full rounded-xl py-2 text-sm"
          >
            Claim yield ({formatUsd(s.pendingYieldUsd)})
          </button>
        </div>

        <p className="text-center text-[10px] leading-relaxed text-[color:var(--quest-muted)]">
          Stake → tiers → quest rewards pool.
        </p>
      </main>
    </ScreenLayout>
  );
}
