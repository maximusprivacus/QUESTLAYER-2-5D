"use client";

import type { PropsWithChildren } from "react";

import { EmptyState } from "../../../components/EmptyState";
import { LoadingState } from "../../../components/LoadingState";

import type { GhostResourceStatus, GhostSourceMode } from "../models";

interface GhostScreenScaffoldProps extends PropsWithChildren {
  title: string;
  subtitle: string;
  routeKey: string;
  status: GhostResourceStatus;
  mode: GhostSourceMode;
  disabledMessage: string;
  emptyMessage: string;
  errorMessage?: string;
}

function modeLabel(mode: GhostSourceMode) {
  switch (mode) {
    case "live-ready":
      return "Live-ready";
    case "source-backed":
      return "Source-backed";
    default:
      return "Mock";
  }
}

export function GhostScreenScaffold({
  title,
  subtitle,
  routeKey,
  status,
  mode,
  disabledMessage,
  emptyMessage,
  errorMessage,
  children
}: GhostScreenScaffoldProps) {
  return (
    <section className="rounded-2xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)] p-4 shadow-[0_18px_48px_rgba(32,16,56,0.22)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[color:var(--ghost-accent)]">
            {routeKey}
          </p>
          <h3 className="mt-1 text-base font-semibold text-[color:var(--quest-text)]">{title}</h3>
          <p className="mt-1 text-sm leading-6 text-[color:var(--quest-muted)]">{subtitle}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2 text-[10px] font-semibold uppercase tracking-[0.16em]">
          <span className="rounded-full border border-[color:var(--ghost-border)] bg-white/5 px-2.5 py-1 text-[color:var(--ghost-accent)]">
            {modeLabel(mode)}
          </span>
          <span className="rounded-full border border-[color:var(--ghost-border)] bg-white/5 px-2.5 py-1 text-[color:var(--quest-text)]/80">
            {status}
          </span>
        </div>
      </div>

      <div className="mt-4 min-h-[180px] rounded-2xl border border-[color:var(--ghost-border)]/80 bg-[color:var(--quest-sheet-inner-bg)]/70 p-3">
        {status === "loading" ? (
          <LoadingState className="min-h-[150px]" />
        ) : status === "disabled" ? (
          <EmptyState message={disabledMessage} className="min-h-[150px]" />
        ) : status === "empty" ? (
          <EmptyState message={emptyMessage} className="min-h-[150px]" />
        ) : status === "error" ? (
          <EmptyState message={errorMessage ?? "Something went wrong while loading this ghost screen."} className="min-h-[150px]" />
        ) : (
          children
        )}
      </div>
    </section>
  );
}
