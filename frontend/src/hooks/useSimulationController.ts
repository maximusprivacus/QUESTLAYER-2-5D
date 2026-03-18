import { useEffect, useRef, useState } from "react";

import type { Coordinates, TrackingMode } from "../game/types";
import { offsetCoordinates } from "../utils/geo";

const MOVEMENT_SPEED_METERS_PER_SECOND = 42;

interface MovementState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

const emptyMovementState = (): MovementState => ({
  up: false,
  down: false,
  left: false,
  right: false
});

export function useSimulationController(initialPosition: Coordinates) {
  const [playerPosition, setPlayerPosition] = useState(initialPosition);
  const [trackingMode, setTrackingMode] = useState<TrackingMode>("simulation");
  const movementRef = useRef<MovementState>(emptyMovementState());
  const geolocationWatchRef = useRef<number | null>(null);

  function moveTo(position: Coordinates) {
    setPlayerPosition(position);
  }

  function step(ms: number) {
    if (trackingMode !== "simulation") {
      return;
    }

    const movement = movementRef.current;
    const east =
      Number(movement.right) * MOVEMENT_SPEED_METERS_PER_SECOND -
      Number(movement.left) * MOVEMENT_SPEED_METERS_PER_SECOND;
    const north =
      Number(movement.up) * MOVEMENT_SPEED_METERS_PER_SECOND -
      Number(movement.down) * MOVEMENT_SPEED_METERS_PER_SECOND;

    if (!east && !north) {
      return;
    }

    setPlayerPosition((current) =>
      offsetCoordinates(current, east * (ms / 1000), north * (ms / 1000))
    );
  }

  useEffect(() => {
    let frameId = 0;
    let previousTimestamp = performance.now();

    const tick = (timestamp: number) => {
      step(timestamp - previousTimestamp);
      previousTimestamp = timestamp;
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [trackingMode]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowUp" || event.key.toLowerCase() === "w") {
        movementRef.current.up = true;
      }
      if (event.key === "ArrowDown" || event.key.toLowerCase() === "s") {
        movementRef.current.down = true;
      }
      if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
        movementRef.current.left = true;
      }
      if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
        movementRef.current.right = true;
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "ArrowUp" || event.key.toLowerCase() === "w") {
        movementRef.current.up = false;
      }
      if (event.key === "ArrowDown" || event.key.toLowerCase() === "s") {
        movementRef.current.down = false;
      }
      if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
        movementRef.current.left = false;
      }
      if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
        movementRef.current.right = false;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useEffect(() => {
    if (trackingMode !== "gps") {
      if (geolocationWatchRef.current !== null) {
        navigator.geolocation.clearWatch(geolocationWatchRef.current);
        geolocationWatchRef.current = null;
      }
      return;
    }

    if (!navigator.geolocation) {
      setTrackingMode("simulation");
      return;
    }

    geolocationWatchRef.current = navigator.geolocation.watchPosition(
      (position) => {
        setPlayerPosition({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        });
      },
      () => {
        setTrackingMode("simulation");
      },
      {
        enableHighAccuracy: true,
        maximumAge: 10_000,
        timeout: 10_000
      }
    );

    return () => {
      if (geolocationWatchRef.current !== null) {
        navigator.geolocation.clearWatch(geolocationWatchRef.current);
        geolocationWatchRef.current = null;
      }
    };
  }, [trackingMode]);

  return {
    playerPosition,
    moveTo,
    step,
    trackingMode,
    setTrackingMode
  };
}
