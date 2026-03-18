import { useCallback, useRef, useState } from "react";

const SWIPE_THRESHOLD_PX = 60;
const VELOCITY_THRESHOLD = 0.3;

export function useSwipeGesture(onSwipeDown: () => void) {
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const [dragOffset, setDragOffset] = useState(0);

  const handleTouchStart = useCallback((event: React.TouchEvent) => {
    startYRef.current = event.touches[0].clientY;
    startTimeRef.current = Date.now();
  }, []);

  const handleTouchMove = useCallback(
    (event: React.TouchEvent) => {
      const currentY = event.touches[0].clientY;
      const deltaY = currentY - startYRef.current;
      if (deltaY > 0) {
        setDragOffset(deltaY);
      }
    },
    []
  );

  const handleTouchEnd = useCallback(() => {
    const deltaY = dragOffset;
    const elapsed = Date.now() - startTimeRef.current;
    const velocity = elapsed > 0 ? deltaY / elapsed : 0;

    if (deltaY > SWIPE_THRESHOLD_PX || velocity > VELOCITY_THRESHOLD) {
      onSwipeDown();
    }
    setDragOffset(0);
  }, [dragOffset, onSwipeDown]);

  const handleTouchEndCleanup = useCallback(() => {
    setDragOffset(0);
  }, []);

  return {
    dragOffset,
    handlers: {
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      onTouchCancel: handleTouchEndCleanup
    }
  };
}
