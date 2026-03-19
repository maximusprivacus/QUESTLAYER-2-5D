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
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
            <path d="M19.5 11H7.41l4.3-4.3a1 1 0 1 0-1.42-1.4l-6 6a1 1 0 0 0 0 1.4l6 6a1 1 0 1 0 1.42-1.4L7.41 13H19.5a1 1 0 1 0 0-2Z" />
          </svg>
        </button>
        <span className="text-sm font-medium text-[color:var(--quest-text)]">{title}</span>
        {headerRight ?? <div className="h-11 w-11" />}
      </header>
      {children}
    </div>
  );
}
