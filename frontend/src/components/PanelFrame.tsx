import type { PropsWithChildren, ReactNode } from "react";
import clsx from "clsx";

export function PanelFrame({
  title,
  subtitle,
  action,
  onClose,
  closeLabel = "Close",
  className,
  dense = false,
  hideHeader = false,
  bare = false,
  children
}: PropsWithChildren<{
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  className?: string;
  dense?: boolean;
  /** Only body — use with FullscreenSheet title + close */
  hideHeader?: boolean;
  /** No card chrome (fullscreen lists) */
  bare?: boolean;
}>) {
  if (hideHeader) {
    return (
      <section
        className={clsx(
          bare ? "border-0 bg-transparent p-0 shadow-none" : "rounded-2xl bg-[color:var(--quest-panel-muted)]/30 p-3 sm:p-4",
          className
        )}
      >
        {children}
      </section>
    );
  }

  return (
    <section
      className={clsx(
        "quest-glass-strong backdrop-blur-2xl",
        dense ? "rounded-2xl p-3 sm:p-3" : "rounded-3xl p-4 sm:p-5",
        className
      )}
    >
      <div className={clsx("flex items-start justify-between gap-2", dense ? "mb-2" : "mb-4 gap-3")}>
        <div className="min-w-0">
          {title ? <p className={clsx("quest-kicker", dense && "text-[9px]")}>{title}</p> : null}
          {subtitle ? (
            <h2
              className={clsx(
                "text-[color:var(--quest-muted)]",
                dense ? "mt-0.5 text-xs leading-snug" : "mt-2 text-sm leading-6"
              )}
            >
              {subtitle}
            </h2>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[color:var(--quest-border)] bg-white/5 text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--quest-accent)]"
              aria-label={closeLabel}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.3 5.3a1 1 0 0 1 1.4 1.4L13.41 12l5.3 5.3a1 1 0 0 1-1.42 1.4L12 13.41l-5.3 5.3a1 1 0 1 1-1.4-1.42L10.59 12l-5.3-5.3a1 1 0 0 1 1.42-1.4L12 10.59l5.3-5.3Z" />
              </svg>
            </button>
          ) : null}
        </div>
      </div>
      {children}
    </section>
  );
}
