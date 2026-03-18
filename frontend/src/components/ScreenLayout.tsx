"use client";

import type { ReactNode } from "react";

interface ScreenLayoutProps {
  title: string;
  onBack: () => void;
  children: ReactNode;
  headerRight?: ReactNode;
  className?: string;
}

export function ScreenLayout({ title, onBack, children, headerRight, className = "" }: ScreenLayoutProps) {
  return (
    <div className={`flex min-h-screen flex-col bg-[color:var(--quest-bg)] ${className}`}>
      <header className="flex shrink-0 items-center justify-between border-b border-[color:var(--quest-border)] px-4 pb-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
        <button
          type="button"
          onClick={onBack}
          className="flex h-11 min-h-[44px] w-11 min-w-[44px] items-center justify-center rounded-2xl border border-[color:var(--quest-border)] text-[color:var(--quest-text)] transition hover:bg-white/5"
          aria-label="Back"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        </button>
        <span className="text-sm font-medium text-[color:var(--quest-text)]">{title}</span>
        {headerRight ?? <div className="h-11 w-11" />}
      </header>
      {children}
    </div>
  );
}
