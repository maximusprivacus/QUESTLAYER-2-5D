"use client";

import type { PropsWithChildren } from "react";

export function FullscreenSheet({
  title,
  onClose,
  onBack,
  backLabel = "Back",
  children
}: PropsWithChildren<{
  title: string;
  onClose: () => void;
  onBack?: () => void;
  backLabel?: string;
}>) {
  return (
    <div
      className="fixed inset-0 z-[38] flex flex-col bg-[color:var(--quest-fullscreen-bg)]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <header className="flex shrink-0 items-center gap-2 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="quest-fullscreen-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--quest-accent)]"
            aria-label={backLabel}
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18 9 12l6-6" />
            </svg>
          </button>
        ) : null}
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight text-[color:var(--quest-text)]">
          {title}
        </h1>
        <button
          type="button"
          onClick={onClose}
          className="quest-fullscreen-header-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--quest-accent)]"
          aria-label="Close"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </header>
      <div className="quest-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-3">
        {children}
      </div>
    </div>
  );
}
