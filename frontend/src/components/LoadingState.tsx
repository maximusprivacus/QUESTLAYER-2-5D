"use client";

interface LoadingStateProps {
  className?: string;
}

export function LoadingState({ className = "" }: LoadingStateProps) {
  return (
    <div
      className={`flex flex-1 flex-col items-center justify-center p-8 ${className}`}
      role="status"
      aria-live="polite"
    >
      <p className="text-sm text-[color:var(--quest-muted)]">Loading…</p>
    </div>
  );
}
