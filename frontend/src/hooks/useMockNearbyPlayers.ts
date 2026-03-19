import { useEffect, useRef, useState } from "react";

import { DEMO_PLAYERS } from "../game/demoPlayers";
import type { MapPlayerPresence, ZoneSummary } from "../game/types";
import { isGhostLayer } from "../layers/registry";
import { avatarPlaceholderUrl } from "../utils/placeholders";
import { offsetCoordinates } from "../utils/geo";

interface MockPlayerState extends MapPlayerPresence {
  avatarImageUrl?: string | null;
  anchorLatitude: number;
  anchorLongitude: number;
  orbitRadiusMeters: number;
  angularVelocity: number;
  phaseOffset: number;
}

function seededValue(seed: number) {
  const x = Math.sin(seed) * 10_000;
  return x - Math.floor(x);
}

function buildMockPlayers(zones: ZoneSummary[], activeLayerId: string): MockPlayerState[] {
  if (!zones.length) {
    return [];
  }

  const candidates = [...zones]
    .sort(
      (left, right) =>
        (left.distanceMeters ?? Number.POSITIVE_INFINITY) -
        (right.distanceMeters ?? Number.POSITIVE_INFINITY)
    )
    .slice(0, Math.min(10, zones.length));

  const count = Math.min(isGhostLayer(activeLayerId) ? 8 : 6, candidates.length);

  return Array.from({ length: count }, (_, index) => {
    const zone = candidates[index % candidates.length];
    const seed = (zone.shapeSeed ?? 0) + index * 97;
    const phaseOffset = seededValue(seed) * Math.PI * 2;
    const orbitRadiusMeters = 20 + seededValue(seed + 31) * 36;
    const angularVelocity = 0.12 + seededValue(seed + 53) * 0.2;
    const start = offsetCoordinates(
      { latitude: zone.latitude, longitude: zone.longitude },
      Math.cos(phaseOffset) * orbitRadiusMeters,
      Math.sin(phaseOffset) * orbitRadiusMeters
    );

    return {
      playerId: `${activeLayerId}-mock-${index + 1}`,
      walletAddress: DEMO_PLAYERS[index % DEMO_PLAYERS.length]?.walletAddress ?? null,
      nickname: DEMO_PLAYERS[index % DEMO_PLAYERS.length]?.nickname ?? `Wanderer ${index + 1}`,
      latitude: start.latitude,
      longitude: start.longitude,
      heading: ((phaseOffset * 180) / Math.PI + 360) % 360,
      pulse: 0.55,
      avatarImageUrl:
        DEMO_PLAYERS[index % DEMO_PLAYERS.length]?.walletAddress != null
          ? avatarPlaceholderUrl(DEMO_PLAYERS[index % DEMO_PLAYERS.length].walletAddress)
          : null,
      anchorLatitude: zone.latitude,
      anchorLongitude: zone.longitude,
      orbitRadiusMeters,
      angularVelocity,
      phaseOffset
    };
  });
}

export function useMockNearbyPlayers(zones: ZoneSummary[], activeLayerId: string) {
  const [players, setPlayers] = useState<MockPlayerState[]>([]);
  const startTimeRef = useRef<number>(Date.now());

  useEffect(() => {
    startTimeRef.current = Date.now();
    setPlayers(buildMockPlayers(zones, activeLayerId));
  }, [activeLayerId, zones]);

  useEffect(() => {
    if (!players.length) {
      return;
    }

    const intervalId = window.setInterval(() => {
      const elapsedSeconds = (Date.now() - startTimeRef.current) / 1000;
      setPlayers((current) =>
        current.map((player) => {
          const angle = player.phaseOffset + elapsedSeconds * player.angularVelocity;
          const east = Math.cos(angle) * player.orbitRadiusMeters;
          const north = Math.sin(angle) * player.orbitRadiusMeters;
          const nextPosition = offsetCoordinates(
            { latitude: player.anchorLatitude, longitude: player.anchorLongitude },
            east,
            north
          );

          return {
            ...player,
            latitude: nextPosition.latitude,
            longitude: nextPosition.longitude,
            heading: ((angle * 180) / Math.PI + 90 + 360) % 360,
            pulse: 0.45 + (Math.sin(angle * 2.7) + 1) * 0.27
          };
        })
      );
    }, 900);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [players.length]);

  return players.map<MapPlayerPresence>((player) => ({
    playerId: player.playerId,
    walletAddress: player.walletAddress,
    nickname: player.nickname,
    latitude: player.latitude,
    longitude: player.longitude,
    heading: player.heading,
    pulse: player.pulse,
    avatarImageUrl: player.avatarImageUrl
  }));
}

