export const PLZEN_CENTER = {
  latitude: 49.7475,
  longitude: 13.3776
};

export const DEFAULT_ZOOM = 13.2;
export const DEFAULT_BEARING = -20;
export const DEFAULT_PITCH = 62;

export const FOLLOW_PITCH = 50;
export const FOLLOW_ZOOM = 15;
export const TOP_PITCH = 0;
export const TOP_ZOOM = 12.5;

export const THREELAYER_NEAR_RADIUS_M = 5500;
export const THREELAYER_MAX_NEAR_ZONES = 48;
export const THREELAYER_MAX_NEAR_QUEST_PINS = 32;
export const THREELAYER_REBUILD_GRID = 0.004;

export const PANEL_ROUTES = {
  map: "/",
  profile: "/profile",
  messages: "/messages",
  create: "/create-quest",
  settings: "/settings"
} as const;
