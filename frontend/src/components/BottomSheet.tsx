"use client";

import clsx from "clsx";
import { useCallback, useEffect, useRef, useState, type PropsWithChildren } from "react";

const SWIPE_THRESHOLD_PX = 60;

/** Viewport minus bottom dock (~5.5rem) and safe area — reliable flex height for scroll */
const FULL_SHEET_HEIGHT =
  "calc(100dvh - env(safe-area-inset-bottom, 0px) - 5.5rem)";

export function BottomSheet({
  isOpen,
  onClose,
  title,
  onBack,
  backLabel = "Back",
  children,
  className,
  maxHeight = "72vh",
  /** Fixed height above dock so inner flex-1 scroll works; use for Zones/Quest panels */
  fillAboveDock = false
}: PropsWithChildren<{
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  onBack?: () => void;
  backLabel?: string;
  className?: string;
  maxHeight?: string;
  fillAboveDock?: boolean;
}>) {
  const [dragOffset, setDragOffset] = useState(0);
  const [entered, setEntered] = useState(false);
  const startYRef = useRef(0);
  const dragOffsetRef = useRef(0);
  const contentRef = useRef<HTMLDivElement>(null);

  dragOffsetRef.current = dragOffset;

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent) => {
      if (event.target === event.currentTarget) {
        onClose();
      }
    },
    [onClose]
  );

  const handleTouchStart = useCallback((event: React.TouchEvent) => {
    startYRef.current = event.touches[0].clientY;
  }, []);

  const handleTouchMove = useCallback((event: React.TouchEvent) => {
    const currentY = event.touches[0].clientY;
    const deltaY = currentY - startYRef.current;
    if (deltaY > 0) {
      dragOffsetRef.current = deltaY;
      setDragOffset(deltaY);
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (dragOffsetRef.current > SWIPE_THRESHOLD_PX) {
      onClose();
    }
    dragOffsetRef.current = 0;
    setDragOffset(0);
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    setEntered(false);
    const frame = window.requestAnimationFrame(() => setEntered(true));

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const translateY = dragOffset + (entered ? 0 : 80);

  const sheetStyle = fillAboveDock
    ? {
        transform: `translateY(${translateY}px)` as const,
        height: "100dvh",
        maxHeight: "100dvh"
      }
    : {
        transform: `translateY(${translateY}px)` as const,
        maxHeight: `min(${maxHeight}, 680px)`
      };

  return (
    <div className="pointer-events-auto fixed inset-0 z-[70] flex min-h-0 flex-col justify-end px-4 pt-4">
      <div
        role="button"
        tabIndex={0}
        aria-label="Close"
        className="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity"
        onClick={handleBackdropClick}
        onKeyDown={(e) => e.key === "Enter" && onClose()}
      />

      <div
        className={clsx(
          "pointer-events-auto relative z-10 mx-auto flex min-h-0 w-full max-w-[800px] flex-col rounded-t-[28px] rounded-b-none bg-[color:var(--quest-surface-strong)] shadow-2xl transition-transform duration-150 ease-out",
          "border border-b-0 border-[color:var(--quest-border)]",
          className
        )}
        style={sheetStyle}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="flex shrink-0 cursor-grab touch-pan-y select-none"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={() => setDragOffset(0)}
        >
          <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-[color:var(--quest-muted)]/40" />
        </div>

        {title || onBack ? (
          <div className="shrink-0 px-4 pb-3 pt-1">
            <div className="flex items-center gap-2">
              {onBack ? (
                <button
                  type="button"
                  onClick={onBack}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--quest-accent)]"
                  aria-label={backLabel}
                >
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M15.7 5.3a1 1 0 0 1 0 1.4L10.41 12l5.3 5.3a1 1 0 1 1-1.42 1.4l-6-6a1 1 0 0 1 0-1.4l6-6a1 1 0 0 1 1.41 0Z" />
                  </svg>
                </button>
              ) : null}
              <p className="quest-kicker min-w-0 flex-1 truncate">{title}</p>
              <button
                type="button"
                onClick={onClose}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--quest-accent)]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.3 5.3a1 1 0 0 1 1.4 1.4L13.41 12l5.3 5.3a1 1 0 0 1-1.42 1.4L12 13.41l-5.3 5.3a1 1 0 1 1-1.4-1.42L10.59 12l-5.3-5.3a1 1 0 0 1 1.42-1.4L12 10.59l5.3-5.3Z" />
                </svg>
              </button>
            </div>
          </div>
        ) : (
          <div className="shrink-0 px-4 pb-3 pt-1">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--quest-accent)]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.3 5.3a1 1 0 0 1 1.4 1.4L13.41 12l5.3 5.3a1 1 0 0 1-1.42 1.4L12 13.41l-5.3 5.3a1 1 0 1 1-1.4-1.42L10.59 12l-5.3-5.3a1 1 0 0 1 1.42-1.4L12 10.59l5.3-5.3Z" />
                </svg>
              </button>
            </div>
          </div>
        )}

        <div className="quest-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden" ref={contentRef}>
          {children}
        </div>
      </div>
    </div>
  );
}
