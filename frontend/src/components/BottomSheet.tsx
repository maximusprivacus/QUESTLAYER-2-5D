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
  children,
  className,
  maxHeight = "72vh",
  /** Fixed height above dock so inner flex-1 scroll works; use for Zones/Quest panels */
  fillAboveDock = false
}: PropsWithChildren<{
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  className?: string;
  maxHeight?: string;
  fillAboveDock?: boolean;
}>) {
  const [dragOffset, setDragOffset] = useState(0);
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

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sheetStyle = fillAboveDock
    ? {
        transform: `translateY(${dragOffset}px)` as const,
        height: FULL_SHEET_HEIGHT,
        maxHeight: FULL_SHEET_HEIGHT
      }
    : {
        transform: `translateY(${dragOffset}px)` as const,
        maxHeight: `min(${maxHeight}, 680px)`
      };

  return (
    <div className="fixed inset-0 z-30 flex min-h-0 flex-col justify-end">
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
          "relative z-10 flex min-h-0 flex-col rounded-t-[24px] bg-[color:var(--quest-surface-strong)] shadow-2xl transition-transform duration-200",
          "border border-b-0 border-[color:var(--quest-border)]",
          className
        )}
        style={sheetStyle}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => setDragOffset(0)}
      >
        <div className="flex shrink-0 cursor-grab touch-pan-y touch-pan-x select-none">
          <div className="mx-auto mt-3 h-1.5 w-12 rounded-full bg-[color:var(--quest-muted)]/40" />
        </div>

        {title ? (
          <div className="shrink-0 px-4 pb-3 pt-1">
            <p className="quest-kicker">{title}</p>
          </div>
        ) : null}

        <div className="quest-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden" ref={contentRef}>
          {children}
        </div>
      </div>
    </div>
  );
}
