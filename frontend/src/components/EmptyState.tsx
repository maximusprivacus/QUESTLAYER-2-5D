"use client";

interface EmptyStateProps {
  message: string;
  className?: string;
}

export function EmptyState({ message, className = "" }: EmptyStateProps) {
  return (
    <div
      className={`flex flex-1 flex-col items-center justify-center p-8 text-center ${className}`}
    >
      <p className="text-sm text-[color:var(--quest-muted)]">{message}</p>
    </div>
  );
}
