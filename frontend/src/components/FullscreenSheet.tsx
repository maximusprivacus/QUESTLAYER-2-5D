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
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M15.7 5.3a1 1 0 0 1 0 1.4L10.41 12l5.3 5.3a1 1 0 1 1-1.42 1.4l-6-6a1 1 0 0 1 0-1.4l6-6a1 1 0 0 1 1.41 0Z" />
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
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M17.3 5.3a1 1 0 0 1 1.4 1.4L13.41 12l5.3 5.3a1 1 0 0 1-1.42 1.4L12 13.41l-5.3 5.3a1 1 0 1 1-1.4-1.42L10.59 12l-5.3-5.3a1 1 0 0 1 1.42-1.4L12 10.59l5.3-5.3Z" />
          </svg>
        </button>
      </header>
      <div className="quest-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-3">
        {children}
      </div>
    </div>
  );
}
