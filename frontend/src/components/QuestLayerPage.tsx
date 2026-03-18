import clsx from "clsx";
import { useRouter } from "next/router";
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type PropsWithChildren,
  type SVGProps
} from "react";

import { DEMO_PLAYERS } from "../game/demoPlayers";
import { PLZEN_CENTER } from "../game/constants";
import type {
  ConfirmationType,
  Coordinates,
  LayerDefinition,
  LayerWorldResponse,
  MessageRecord,
  MessageThreadResponse,
  PanelId,
  ProfileOverview,
  QuestDetailsResponse,
  QuestSummary,
  UserProfile,
  ZoneDetails,
  ZoneGeometryRecord,
  ZoneSummary
} from "../game/types";
import { useSimulationController } from "../hooks/useSimulationController";
import { useMockNearbyPlayers } from "../hooks/useMockNearbyPlayers";
import { QuestMap } from "../map/QuestMap";
import type { QuestLayerTheme } from "../map/mapStyle";
import { apiRequest } from "../utils/api";
import { avatarPlaceholderUrl, questThumbPlaceholderUrl, zoneCoverPlaceholderUrl } from "../utils/placeholders";
import { distanceMeters } from "../utils/geo";
import { decryptMessage, encryptMessage } from "../utils/messageCrypto";
import { generateWalletAddress } from "../utils/wallet";
import { BottomSheet } from "./BottomSheet";
import { FullscreenSheet } from "./FullscreenSheet";
import { PanelFrame } from "./PanelFrame";
import { QuestDetailView } from "./QuestDetailView";
import { StatChip } from "./StatChip";

const confirmationStyleCopy: Record<ConfirmationType, string> = {
  AUTO: "Quest resolves automatically once you are inside the live zone boundary.",
  QUESTION: "Answer a local prompt to prove you reached the right place.",
  SCAN_QR: "Enter the token printed on-site or in the demo overlay.",
  PHOTO: "Attach a quick proof shot while standing in the zone."
};

const fieldClass =
  "quest-input mt-2 w-full rounded-[18px] px-3.5 py-3 text-sm outline-none placeholder:text-[color:var(--quest-muted)]/75";

const sheetSection =
  "rounded-2xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] p-3.5 shadow-[var(--quest-sheet-shadow)]";
const sheetHero = "quest-sheet-hero p-5";
const sheetLabel =
  "mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--quest-muted)]";
const fieldCreate =
  "quest-input w-full rounded-2xl px-3.5 py-3 text-sm outline-none placeholder:text-[color:var(--quest-muted)]/75";

const primaryDock = [
  { id: "explore" as const, label: "Explore", icon: BeaconIcon },
  { id: "staking" as const, label: "Stake", icon: StakeIcon },
  { id: "profile" as const, label: "My Profile", icon: ProfileIcon },
  { id: "messages" as const, label: "Chat", icon: MessageIcon },
  { id: "create" as const, label: "Create", icon: CreateIcon }
];

const panelLabels: Record<PanelId, string> = {
  map: "Map",
  explore: "Explore",
  zone: "Zone",
  quest: "Quest",
  staking: "Staking",
  profile: "Profile",
  messages: "Messages",
  create: "Create Quest",
  settings: "Settings"
};

const WORLD_SYNC_MIN_DISTANCE_METERS = 6;
const WORLD_SYNC_INTERVAL_MS = 380;

function BeaconIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <circle cx="12" cy="10" r="2.75" />
      <path d="M12 4.5c4 0 7.25 3.25 7.25 7.25 0 5-7.25 10.75-7.25 10.75S4.75 16.75 4.75 11.75C4.75 7.75 8 4.5 12 4.5Z" />
    </svg>
  );
}

function MessageIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <path d="M5 6.5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 17.5H9l-4.5 3v-3H5A1.5 1.5 0 0 1 3.5 16V8A1.5 1.5 0 0 1 5 6.5Z" />
      <path d="m7.5 10.5 4.2 2.8a.55.55 0 0 0 .6 0l4.2-2.8" />
    </svg>
  );
}

function CreateIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <path d="M12 5v14M5 12h14" />
      <circle cx="12" cy="12" r="8.5" />
    </svg>
  );
}

function StakeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <path d="M12 4.5v15" />
      <path d="M7 8.5c0-1.66 2.24-3 5-3s5 1.34 5 3-2.24 3-5 3-5 1.34-5 3 2.24 3 5 3 5-1.34 5-3" />
    </svg>
  );
}

function ProfileIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <circle cx="12" cy="8.25" r="3.25" />
      <path d="M5.5 19a6.5 6.5 0 0 1 13 0" />
    </svg>
  );
}

function SettingsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <path d="m12 4 1.55 2.22 2.65.43-.98 2.49 1.68 2.02-2.28 1.4.28 2.66-2.9-.5L9.1 17.2l.28-2.66-2.28-1.4 1.68-2.02-.98-2.49 2.65-.43Z" />
      <circle cx="12" cy="12" r="2.55" />
    </svg>
  );
}

function CameraIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <path d="M7 7.5 8.4 5h7.2L17 7.5h1.5A2.5 2.5 0 0 1 21 10v7a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17v-7a2.5 2.5 0 0 1 2.5-2.5Z" />
      <circle cx="12" cy="13" r="3.25" />
    </svg>
  );
}

function GridIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
    </svg>
  );
}

function SunIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.75v2.5M12 18.75v2.5M21.25 12h-2.5M5.25 12h-2.5M18.54 5.46l-1.77 1.77M7.23 16.77l-1.77 1.77M18.54 18.54l-1.77-1.77M7.23 7.23 5.46 5.46" />
    </svg>
  );
}

function ResetViewIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" {...props}>
      <path d="M18.2 14.2a6.95 6.95 0 0 1-8.4-8.4 8.2 8.2 0 1 0 8.4 8.4Z" />
    </svg>
  );
}

function Disclosure({
  title,
  subtitle,
  defaultOpen = false,
  children
}: PropsWithChildren<{
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
}>) {
  return (
    <details
      open={defaultOpen}
      className="border-b border-[color:var(--quest-border)]/40 py-3 last:border-0"
    >
      <summary className="cursor-pointer list-none">
        <p className="text-sm font-semibold text-[color:var(--quest-text)]">{title}</p>
        {subtitle ? (
          <p className="mt-1 text-xs leading-5 text-[color:var(--quest-muted)]">{subtitle}</p>
        ) : null}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

function formatMeters(value?: number) {
  if (value === undefined) {
    return "unknown";
  }

  return value > 1000 ? `${(value / 1000).toFixed(1)} km` : `${Math.round(value)} m`;
}

function formatUsd(value: number) {
  return `$${value.toFixed(2)}`;
}

function formatDuration(seconds: number | null | undefined) {
  if (seconds === null || seconds === undefined) {
    return "n/a";
  }
  if (seconds <= 0) {
    return "0m";
  }
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function zoneStatusTone(status?: ZoneSummary["status"]) {
  switch (status) {
    case "inside":
      return "text-teal";
    case "nearby":
      return "text-cyan";
    case "completed":
      return "text-emerald-400";
    default:
      return "text-rose-300";
  }
}

function buildQuery(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === "") {
      return;
    }

    search.set(key, String(value));
  });

  const query = search.toString();
  return query ? `?${query}` : "";
}

export function QuestLayerPage({
  defaultPanel = "map"
}: {
  defaultPanel?: PanelId;
}) {
  const [walletAddress, setWalletAddress] = useState("");
  const [activePanel, setActivePanel] = useState<PanelId>(defaultPanel);
  const [panelOpen, setPanelOpen] = useState(defaultPanel !== "map");
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(null);
  const [activeLayerId, setActiveLayerId] = useState("core");
  const [layers, setLayers] = useState<LayerDefinition[]>([]);
  const [zones, setZones] = useState<ZoneSummary[]>([]);
  const [standaloneQuests, setStandaloneQuests] = useState<QuestSummary[]>([]);
  const [zoneGeometries, setZoneGeometries] = useState<ZoneGeometryRecord[]>([]);
  const [layerWorldMeta, setLayerWorldMeta] = useState<{
    generatedAt: string;
    zoneCount: number;
    questCount: number;
    gridCellSizeMeters: number;
    gridPreviewCount: number;
    focusCellCode: string | null;
    focusCellName: string | null;
  } | null>(null);
  const [zoneDetails, setZoneDetails] = useState<ZoneDetails | null>(null);
  const [questDetails, setQuestDetails] = useState<QuestDetailsResponse | null>(null);
  const [profileOverview, setProfileOverview] = useState<ProfileOverview | null>(null);
  const [messageThread, setMessageThread] = useState<MessageRecord[]>([]);
  const [messageDraft, setMessageDraft] = useState("");
  const [selectedPeer, setSelectedPeer] = useState(DEMO_PLAYERS[1].walletAddress);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [questionAnswer, setQuestionAnswer] = useState("");
  const [scanToken, setScanToken] = useState("");
  const [photoReference, setPhotoReference] = useState("");
  const [themeMode, setThemeMode] = useState<QuestLayerTheme>("dark");
  const [sessionReady, setSessionReady] = useState(false);
  const [hasActiveProfile, setHasActiveProfile] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [loginNickname, setLoginNickname] = useState("");
  const [loginDismissed, setLoginDismissed] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    tone: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [createQuestForm, setCreateQuestForm] = useState({
    zoneId: "",
    title: "",
    description: "",
    requiredConfirmation: "QUESTION" as ConfirmationType,
    questionPrompt: "What local signal defines this stop?",
    answer: "plzen",
    token: "",
    prompt: "Upload a proof photo beside the landmark."
  });
  const [stakeAmountDraft, setStakeAmountDraft] = useState("10");
  const [unstakeAmountDraft, setUnstakeAmountDraft] = useState("5");
  const [stakingBusy, setStakingBusy] = useState(false);
  const [stakeYieldGamePct, setStakeYieldGamePct] = useState(40);
  const [chatSubView, setChatSubView] = useState<"list" | "thread">("list");
  const [chatTab, setChatTab] = useState<"recent" | "nearby">("recent");
  const [messagePeers, setMessagePeers] = useState<
    { walletAddress: string; nickname: string; lastMessageAt: string }[]
  >([]);
  const [nearbyChatPlayers, setNearbyChatPlayers] = useState<
    { profile: UserProfile; latitude: number; longitude: number }[]
  >([]);
  const [createMapPick, setCreateMapPick] = useState(false);
  const [createPinCoords, setCreatePinCoords] = useState<Coordinates | null>(null);
  const [settingsBioDraft, setSettingsBioDraft] = useState("");
  const [profileSavingBio, setProfileSavingBio] = useState(false);
  const [refreshIndex, setRefreshIndex] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [lastCompletedQuestId, setLastCompletedQuestId] = useState<string | null>(null);
  const [cameraMode, setCameraMode] = useState<"follow" | "top">("follow");
  const [exploreTab, setExploreTab] = useState<"zones" | "quests">("zones");
  const [profileActivityTab, setProfileActivityTab] = useState<"xp" | "quests">("xp");
  const [zoneOpenedFromExplore, setZoneOpenedFromExplore] = useState(false);
  const [zoneListView, setZoneListView] = useState<"list" | "cards">("list");
  const [cameraFlyoutOpen, setCameraFlyoutOpen] = useState(false);
  const [layerPickerOpen, setLayerPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const layerPickerRef = useRef<HTMLDivElement>(null);
  const cameraFlyoutRef = useRef<HTMLDivElement>(null);
  const [questPanelTab, setQuestPanelTab] = useState<"active" | "completed">("active");
  const [zoneFilter, setZoneFilter] = useState<"all" | "reachable" | "money" | "events">("all");
  const [zoneSort, setZoneSort] = useState<"distance" | "name" | "quests" | "xp">("distance");
  const [questFilter, setQuestFilter] = useState<"all" | "money" | "standard" | "pins">("all");
  const [questSort, setQuestSort] = useState<"distance" | "xp" | "newest" | "title">("distance");
  const [exploreSortFlyout, setExploreSortFlyout] = useState<"zone" | "quest" | null>(null);
  const [resetViewTrigger, setResetViewTrigger] = useState(0);
  const [, startUiTransition] = useTransition();
  const router = useRouter();

  const simulation = useSimulationController(PLZEN_CENTER);
  const deferredPlayerPosition = useDeferredValue(simulation.playerPosition);
  const [worldSyncPosition, setWorldSyncPosition] = useState(simulation.playerPosition);
  const lastWorldSyncRef = useRef({
    position: simulation.playerPosition,
    at: Date.now()
  });

  useEffect(() => {
    setActivePanel(defaultPanel);
    setPanelOpen(defaultPanel !== "map");
  }, [defaultPanel]);

  useEffect(() => {
    if (!router.isReady) return;
    const open = router.query.open;
    if (open === "staking") {
      startUiTransition(() => {
        setActivePanel("staking");
        setPanelOpen(true);
      });
      void router.replace("/", undefined, { shallow: true });
    } else if (open === "create") {
      startUiTransition(() => {
        setActivePanel("create");
        setPanelOpen(true);
      });
      void router.replace("/", undefined, { shallow: true });
    } else if (open === "messages" || open === "chat") {
      startUiTransition(() => {
        setActivePanel("messages");
        setPanelOpen(true);
      });
      void router.replace("/", undefined, { shallow: true });
    }
  }, [router.isReady, router.query.open, router]);

  useEffect(() => {
    if (!exploreSortFlyout) return;
    const close = (e: MouseEvent) => {
      const root = document.querySelector(`[data-explore-sort="${exploreSortFlyout}"]`);
      if (root?.contains(e.target as Node)) return;
      setExploreSortFlyout(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [exploreSortFlyout]);

  useEffect(() => {
    const now = Date.now();
    const distance = distanceMeters(lastWorldSyncRef.current.position, deferredPlayerPosition);
    const elapsed = now - lastWorldSyncRef.current.at;

    if (distance >= WORLD_SYNC_MIN_DISTANCE_METERS || elapsed >= WORLD_SYNC_INTERVAL_MS) {
      setWorldSyncPosition(deferredPlayerPosition);
      lastWorldSyncRef.current = {
        position: deferredPlayerPosition,
        at: now
      };
      return;
    }

    const delay = WORLD_SYNC_INTERVAL_MS - elapsed;
    const timeoutId = window.setTimeout(() => {
      const refreshedAt = Date.now();
      setWorldSyncPosition(deferredPlayerPosition);
      lastWorldSyncRef.current = {
        position: deferredPlayerPosition,
        at: refreshedAt
      };
    }, Math.max(40, delay));

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [deferredPlayerPosition]);

  useEffect(() => {
    const storedWallet = window.localStorage.getItem("questlayer.wallet");
    const storedNickname = window.localStorage.getItem("questlayer.nickname");
    if (storedWallet) {
      setWalletAddress(storedWallet);
      setHasActiveProfile(true);
    }

    if (storedNickname) {
      setLoginNickname(storedNickname);
    }

    const storedTheme = window.localStorage.getItem("questlayer.theme");
    if (storedTheme === "dark" || storedTheme === "light") {
      setThemeMode(storedTheme);
    } else if (window.matchMedia("(prefers-color-scheme: light)").matches) {
      setThemeMode("light");
    }
    const storedLayerId = window.localStorage.getItem("questlayer.layerId");
    if (storedLayerId) {
      setActiveLayerId(storedLayerId);
    }

    const storedCameraMode = window.localStorage.getItem("questlayer.cameraMode");
    if (storedCameraMode === "follow" || storedCameraMode === "top") {
      setCameraMode(storedCameraMode);
    }

    setPreferencesLoaded(true);
    setSessionReady(true);
  }, []);

  useEffect(() => {
    if (!preferencesLoaded || !hasActiveProfile || !walletAddress) {
      return;
    }
    window.localStorage.setItem("questlayer.wallet", walletAddress);
  }, [hasActiveProfile, preferencesLoaded, walletAddress]);

  useEffect(() => {
    if (!preferencesLoaded || hasActiveProfile) {
      return;
    }

    window.localStorage.removeItem("questlayer.wallet");
  }, [hasActiveProfile, preferencesLoaded]);

  useEffect(() => {
    if (!preferencesLoaded) {
      return;
    }
    window.localStorage.setItem("questlayer.cameraMode", cameraMode);
  }, [cameraMode, preferencesLoaded]);

  useEffect(() => {
    if (!preferencesLoaded) {
      return;
    }
    window.localStorage.setItem("questlayer.theme", themeMode);
    document.documentElement.dataset.questTheme = themeMode;
    document.documentElement.style.colorScheme = themeMode;
  }, [preferencesLoaded, themeMode]);

  useEffect(() => {
    if (!preferencesLoaded) {
      return;
    }
    window.localStorage.setItem("questlayer.layerId", activeLayerId);
  }, [activeLayerId, preferencesLoaded]);

  useEffect(() => {
    if (!preferencesLoaded) {
      return;
    }

    if (hasActiveProfile && profileOverview?.profile.nickname) {
      window.localStorage.setItem("questlayer.nickname", profileOverview.profile.nickname);
    }
  }, [hasActiveProfile, preferencesLoaded, profileOverview?.profile.nickname]);

  useEffect(() => {
    if (!preferencesLoaded || hasActiveProfile || loginNickname.trim()) {
      return;
    }

    window.localStorage.removeItem("questlayer.nickname");
  }, [hasActiveProfile, loginNickname, preferencesLoaded]);

  useEffect(() => {
    if (!notice) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setNotice(null);
    }, 4200);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [notice]);

  async function loadLayerCatalog() {
    const response = await apiRequest<{ count: number; items: LayerDefinition[] }>("/layers");
    setLayers(response.items);
  }

  function isAbortError(error: unknown) {
    return error instanceof DOMException && error.name === "AbortError";
  }

  async function loadLayerWorld(signal?: AbortSignal) {
    const response = await apiRequest<LayerWorldResponse>(
      `/layers/${activeLayerId}/world${buildQuery({
        wallet_address: hasActiveProfile ? walletAddress : undefined,
        latitude: worldSyncPosition.latitude,
        longitude: worldSyncPosition.longitude
      })}`,
      { signal }
    );
    const gridPreview = Array.isArray(response.world.grid?.cellsPreview)
      ? response.world.grid.cellsPreview
      : [];
    const focusCell = response.world.grid?.focusCell ?? null;
    setZones(response.world.zones);
    setStandaloneQuests(
      Array.isArray(response.world.standaloneQuests) ? response.world.standaloneQuests : []
    );
    setZoneGeometries(Array.isArray(response.world.zoneGeometries) ? response.world.zoneGeometries : []);
    setLayerWorldMeta({
      generatedAt: response.world.generatedAt,
      zoneCount: response.world.zoneCount,
      questCount: response.world.questCount,
      gridCellSizeMeters: response.world.grid.cellSizeMeters,
      gridPreviewCount: gridPreview.length,
      focusCellCode: focusCell?.cellCode ?? null,
      focusCellName: focusCell?.generatedName ?? null
    });
    setLayers((current) => {
      const hasLayer = current.some((layer) => layer.layerId === response.layer.layerId);
      if (hasLayer) {
        return current.map((layer) =>
          layer.layerId === response.layer.layerId ? response.layer : layer
        );
      }
      return [...current, response.layer];
    });
    setCreateQuestForm((current) => {
      const zoneStillAvailable = response.world.zones.some(
        (zone) => zone.zoneId === current.zoneId
      );
      if (zoneStillAvailable) {
        return current;
      }

      return {
        ...current,
        zoneId: response.world.zones[0]?.zoneId ?? ""
      };
    });
  }

  async function loadProfile(signal?: AbortSignal) {
    if (!hasActiveProfile || !walletAddress) {
      setProfileOverview(null);
      return;
    }

    const profile = await apiRequest<ProfileOverview>(
      `/profile${buildQuery({
        wallet_address: walletAddress
      })}`,
      { signal }
    );
    setProfileOverview(profile);
    const availableContacts = profile.knownPlayers.filter(
      (player) => player.walletAddress !== walletAddress
    );
    if (!availableContacts.find((player) => player.walletAddress === selectedPeer)) {
      setSelectedPeer(availableContacts[0]?.walletAddress ?? DEMO_PLAYERS[1].walletAddress);
    }
  }

  useEffect(() => {
    if (!sessionReady) {
      return;
    }

    async function run() {
      try {
        await loadLayerCatalog();
      } catch (error) {
        setNotice({
          tone: "error",
          message: error instanceof Error ? error.message : "Failed to load layers."
        });
      }
    }

    void run();
  }, [sessionReady]);

  useEffect(() => {
    if (!layers.length) {
      return;
    }

    if (!layers.some((layer) => layer.layerId === activeLayerId)) {
      setActiveLayerId(layers[0].layerId);
    }
  }, [activeLayerId, layers]);

  useEffect(() => {
    const controller = new AbortController();

    async function run() {
      try {
        await Promise.all([
          loadLayerWorld(controller.signal),
          hasActiveProfile && walletAddress ? loadProfile(controller.signal) : Promise.resolve()
        ]);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        setNotice({
          tone: "error",
          message: error instanceof Error ? error.message : "Failed to sync QuestLayer."
        });
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    activeLayerId,
    walletAddress,
    worldSyncPosition.latitude,
    worldSyncPosition.longitude,
    hasActiveProfile,
    refreshIndex
  ]);

  useEffect(() => {
    const selectedZonePreview = zones.find((zone) => zone.zoneId === selectedZoneId);
    if (
      !selectedZoneId ||
      !selectedZonePreview ||
      selectedZonePreview.layerId !== activeLayerId
    ) {
      setZoneDetails(null);
      return;
    }

    const controller = new AbortController();

    async function run() {
      try {
        const details = await apiRequest<ZoneDetails>(
          `/zones/${selectedZoneId}${buildQuery({
            wallet_address: hasActiveProfile ? walletAddress : undefined,
            layer_id: activeLayerId,
            latitude: simulation.playerPosition.latitude,
            longitude: simulation.playerPosition.longitude
          })}`,
          { signal: controller.signal }
        );
        setZoneDetails(details);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        setNotice({
          tone: "error",
          message: error instanceof Error ? error.message : "Failed to load zone details."
        });
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    hasActiveProfile,
    activeLayerId,
    refreshIndex,
    selectedZoneId,
    simulation.playerPosition.latitude,
    simulation.playerPosition.longitude,
    walletAddress
  ]);

  const standaloneQuestIds = useMemo(
    () => new Set(standaloneQuests.map((q) => q.questId)),
    [standaloneQuests]
  );

  useEffect(() => {
    const selectedQuestPreview =
      standaloneQuests.find((quest) => quest.questId === selectedQuestId) ??
      zones.flatMap((zone) => zone.quests).find((quest) => quest.questId === selectedQuestId);
    if (
      !selectedQuestId ||
      !selectedQuestPreview ||
      selectedQuestPreview.layerId !== activeLayerId
    ) {
      setQuestDetails(null);
      return;
    }

    const controller = new AbortController();

    async function run() {
      try {
        const details = await apiRequest<QuestDetailsResponse>(
          `/zones/quest/${selectedQuestId}${buildQuery({
            wallet_address: hasActiveProfile ? walletAddress : undefined,
            layer_id: activeLayerId
          })}`,
          { signal: controller.signal }
        );
        setQuestDetails(details);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        setNotice({
          tone: "error",
          message: error instanceof Error ? error.message : "Failed to load quest."
        });
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    hasActiveProfile,
    activeLayerId,
    refreshIndex,
    selectedQuestId,
    walletAddress,
    standaloneQuests,
    zones
  ]);

  useEffect(() => {
    if (activePanel !== "messages" || !selectedPeer || !hasActiveProfile || !walletAddress) {
      if (!hasActiveProfile) {
        setMessageThread([]);
      }
      return;
    }

    const controller = new AbortController();

    async function run() {
      try {
        const thread = await apiRequest<MessageThreadResponse>(
          `/messages/thread?wallet_address=${walletAddress}&with_address=${selectedPeer}`,
          { signal: controller.signal }
        );
        setMessageThread(thread.messages);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        setNotice({
          tone: "error",
          message: error instanceof Error ? error.message : "Failed to load encrypted thread."
        });
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [activePanel, hasActiveProfile, refreshIndex, selectedPeer, walletAddress]);

  useEffect(() => {
    if (activePanel !== "messages" || !hasActiveProfile || !walletAddress) {
      return;
    }
    const controller = new AbortController();
    async function load() {
      try {
        const peersRes = await apiRequest<{
          peers: { walletAddress: string; nickname: string; lastMessageAt: string }[];
        }>(`/messages/peers?wallet_address=${walletAddress}`, { signal: controller.signal });
        setMessagePeers(peersRes.peers ?? []);
        const nearbyRes = await apiRequest<{
          players: { profile: UserProfile; latitude: number; longitude: number }[];
        }>(
          `/profile/nearby?wallet_address=${walletAddress}&latitude=${simulation.playerPosition.latitude}&longitude=${simulation.playerPosition.longitude}&radius_m=3000`,
          { signal: controller.signal }
        );
        setNearbyChatPlayers(nearbyRes.players ?? []);
      } catch (error) {
        if (isAbortError(error)) return;
        setMessagePeers([]);
        setNearbyChatPlayers([]);
      }
    }
    void load();
    return () => controller.abort();
  }, [
    activePanel,
    hasActiveProfile,
    walletAddress,
    refreshIndex,
    simulation.playerPosition.latitude,
    simulation.playerPosition.longitude
  ]);

  useEffect(() => {
    if (activePanel === "settings" && profileOverview?.profile) {
      setSettingsBioDraft(profileOverview.profile.bio ?? "");
    }
  }, [activePanel, profileOverview?.profile?.bio, profileOverview?.profile?.walletAddress]);

  const selectedZone =
    zoneDetails ?? zones.find((zone) => zone.zoneId === selectedZoneId) ?? null;
  const currentQuest =
    questDetails?.quest ??
    standaloneQuests.find((quest) => quest.questId === selectedQuestId) ??
    selectedZone?.quests.find((quest) => quest.questId === selectedQuestId) ??
    null;
  const activeLayer = layers.find((layer) => layer.layerId === activeLayerId) ?? null;
  const nearestZones = zones.slice(0, 5);
  const allQuestsInLayer = useMemo(() => {
    const byId = new Map<string, QuestSummary>();
    zones.forEach((zone) =>
      zone.quests.forEach((q) => {
        if (!byId.has(q.questId)) byId.set(q.questId, q);
      })
    );
    standaloneQuests.forEach((q) => {
      if (!byId.has(q.questId)) byId.set(q.questId, q);
    });
    return Array.from(byId.values());
  }, [zones, standaloneQuests]);

  const zonePanelList = useMemo(() => {
    let list = zones.length ? [...zones] : [];
    if (zoneFilter === "reachable") {
      list = list.filter(
        (z) =>
          z.status === "inside" ||
          z.status === "nearby" ||
          (z.distanceMeters != null && z.distanceMeters <= 2000)
      );
    } else if (zoneFilter === "money") {
      list = list.filter((z) => z.quests.some((q) => q.questCategory === "money"));
    } else if (zoneFilter === "events") {
      list = list.filter((z) => z.isTemporary);
    }
    switch (zoneSort) {
      case "distance":
        list.sort(
          (a, b) =>
            (a.distanceMeters ?? Number.POSITIVE_INFINITY) -
            (b.distanceMeters ?? Number.POSITIVE_INFINITY)
        );
        break;
      case "name":
        list.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "quests":
        list.sort((a, b) => b.quests.length - a.quests.length);
        break;
      case "xp":
        list.sort(
          (a, b) =>
            b.quests.reduce((s, q) => s + q.xpReward, 0) -
            a.quests.reduce((s, q) => s + q.xpReward, 0)
        );
        break;
      default:
        break;
    }
    return list;
  }, [zones, zoneFilter, zoneSort]);

  const questZoneDistance = useMemo(() => {
    const m = new Map<string, number>();
    zones.forEach((z) => m.set(z.zoneId, z.distanceMeters ?? Number.POSITIVE_INFINITY));
    return m;
  }, [zones]);

  const questPinDistanceMeters = useMemo(() => {
    const m = new Map<string, number>();
    const pos = worldSyncPosition;
    for (const q of standaloneQuests) {
      if (q.locationLatitude != null && q.locationLongitude != null) {
        m.set(
          q.questId,
          distanceMeters(pos, { latitude: q.locationLatitude, longitude: q.locationLongitude })
        );
      }
    }
    return m;
  }, [standaloneQuests, worldSyncPosition.latitude, worldSyncPosition.longitude]);

  const questPanelList = useMemo(() => {
    const base = allQuestsInLayer.filter((q) =>
      questPanelTab === "active" ? !q.completedByUser : q.completedByUser
    );
    let list = [...base];
    if (questFilter === "money") {
      list = list.filter((q) => q.questCategory === "money");
    } else if (questFilter === "standard") {
      list = list.filter((q) => q.questCategory === "standard");
    } else if (questFilter === "pins") {
      list = list.filter((q) => standaloneQuestIds.has(q.questId));
    }
    const dist = (q: QuestSummary) =>
      questPinDistanceMeters.get(q.questId) ??
      questZoneDistance.get(q.zoneId) ??
      Number.POSITIVE_INFINITY;
    switch (questSort) {
      case "distance":
        list.sort((a, b) => dist(a) - dist(b));
        break;
      case "xp":
        list.sort((a, b) => b.xpReward - a.xpReward || dist(a) - dist(b));
        break;
      case "newest":
        list.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        break;
      case "title":
        list.sort((a, b) => a.title.localeCompare(b.title));
        break;
      default:
        break;
    }
    return list;
  }, [
    allQuestsInLayer,
    questPanelTab,
    questFilter,
    questSort,
    questZoneDistance,
    questPinDistanceMeters,
    standaloneQuestIds
  ]);
  const mockNearbyPlayers = useMockNearbyPlayers(zones, activeLayerId);
  const activeDistance = selectedZone
    ? distanceMeters(simulation.playerPosition, {
        latitude: selectedZone.latitude,
        longitude: selectedZone.longitude
      })
    : undefined;
  const starterZone =
    zones.find(
      (zone) =>
        zone.quests.some((quest) => !quest.completedByUser) &&
        zone.quests.some((quest) =>
          ["AUTO", "QUESTION", "SCAN_QR"].includes(quest.requiredConfirmation)
        )
    ) ??
    zones.find((zone) => zone.quests.some((quest) => !quest.completedByUser)) ??
    zones[0] ??
    null;
  const guidedZone = selectedZone ?? starterZone;
  const guidedQuest =
    (currentQuest && currentQuest.zoneId === guidedZone?.zoneId ? currentQuest : null) ??
    guidedZone?.quests.find((quest) => !quest.completedByUser) ??
    guidedZone?.quests[0] ??
    null;
  const activeDockPanel =
    panelOpen &&
    (activePanel === "explore" ||
      activePanel === "staking" ||
      activePanel === "profile" ||
      activePanel === "messages" ||
      activePanel === "create")
      ? activePanel
      : null;

  const profileVisitedZoneCount = useMemo(() => {
    if (!profileOverview) return 0;
    const zoneIds = new Set<string>();
    profileOverview.completedQuestIds.forEach((qid) => {
      const q = allQuestsInLayer.find((x) => x.questId === qid);
      if (q) zoneIds.add(q.zoneId);
    });
    return zoneIds.size;
  }, [profileOverview, allQuestsInLayer]);

  const profileRank = useMemo(() => {
    if (!profileOverview) return null;
    const sorted = [...profileOverview.knownPlayers].sort((a, b) => b.xp - a.xp);
    const idx = sorted.findIndex((p) => p.walletAddress === profileOverview.profile.walletAddress);
    return idx >= 0 ? idx + 1 : sorted.length + 1;
  }, [profileOverview]);

  useEffect(() => {
    if (!layerPickerOpen && !cameraFlyoutOpen) return;
    function handlePointerDown(event: MouseEvent) {
      const node = event.target as Node;
      if (layerPickerOpen && layerPickerRef.current && !layerPickerRef.current.contains(node)) {
        setLayerPickerOpen(false);
      }
      if (cameraFlyoutOpen && cameraFlyoutRef.current && !cameraFlyoutRef.current.contains(node)) {
        setCameraFlyoutOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [layerPickerOpen, cameraFlyoutOpen]);

  useEffect(() => {
    if (!hasActiveProfile || !starterZone || selectedZoneId) {
      return;
    }

    setSelectedZoneId(starterZone.zoneId);
  }, [hasActiveProfile, selectedZoneId, starterZone]);

  useEffect(() => {
    if (
      !selectedQuestId ||
      !questDetails ||
      questDetails.quest.requiredConfirmation !== "AUTO" ||
      questDetails.quest.completedByUser ||
      questDetails.quest.questId === lastCompletedQuestId ||
      isSubmitting
    ) {
      return;
    }

    const zone = zones.find((entry) => entry.zoneId === questDetails.zone.zoneId);
    if (zone?.status !== "inside") {
      return;
    }

    void handleQuestCompletion();
  }, [selectedQuestId, isSubmitting, lastCompletedQuestId, questDetails, zones]);

  useEffect(() => {
    const statePayload = {
      coordinateSystem:
        "WGS84 latitude/longitude. Positive north/east movement changes latitude/longitude upward.",
      panel: activePanel,
      panelOpen,
      themeMode,
      activeLayerId,
      walletAddress,
      trackingMode: simulation.trackingMode,
      cameraMode,
      player: simulation.playerPosition,
      networkSync: {
        latitude: worldSyncPosition.latitude,
        longitude: worldSyncPosition.longitude,
        lagMeters: Number(
          distanceMeters(simulation.playerPosition, worldSyncPosition).toFixed(2)
        )
      },
      xp: profileOverview?.profile.xp ?? null,
      mockPlayers: mockNearbyPlayers.length,
      world: layerWorldMeta,
      zoneGeometryCount: zoneGeometries.length,
      selectedZoneId,
      selectedQuestId,
      nearbyZones: zones.slice(0, 5).map((zone) => ({
        zoneId: zone.zoneId,
        name: zone.name,
        status: zone.status,
        distanceMeters: zone.distanceMeters,
        radius: zone.radius
      }))
    };

    window.render_game_to_text = () => JSON.stringify(statePayload);
    window.advanceTime = (ms: number) => {
      simulation.step(ms);
    };

    return () => {
      delete window.render_game_to_text;
      delete window.advanceTime;
    };
  }, [
    activePanel,
    activeLayerId,
    cameraMode,
    layerWorldMeta,
    panelOpen,
    profileOverview?.profile.xp,
    mockNearbyPlayers.length,
    selectedQuestId,
    selectedZoneId,
    simulation,
    worldSyncPosition.latitude,
    worldSyncPosition.longitude,
    themeMode,
    zoneGeometries.length,
    walletAddress,
    zones
  ]);

  function closePanel() {
    startUiTransition(() => {
      setZoneOpenedFromExplore(false);
      if (activePanel === "zone" || activePanel === "explore") {
        setSelectedZoneId(null);
      }
      setActivePanel("map");
      setPanelOpen(false);
    });
  }

  function showPanel(panel: PanelId, options?: { open?: boolean; chatThread?: boolean }) {
    startUiTransition(() => {
      if (panel === "messages") {
        setChatSubView(options?.chatThread ? "thread" : "list");
      }
      setActivePanel(panel);
      setPanelOpen(options?.open ?? true);
    });
  }

  function openZone(zoneId: string) {
    startTransition(() => {
      setSelectedZoneId(zoneId);
      setSelectedQuestId(null);
      setZoneOpenedFromExplore(false);
      setActivePanel("zone");
      setPanelOpen(true);
    });
  }

  function openZoneFromExplore(zoneId: string) {
    startTransition(() => {
      setSelectedZoneId(zoneId);
      setSelectedQuestId(null);
      setZoneOpenedFromExplore(true);
      setExploreTab("zones");
      setActivePanel("explore");
      setPanelOpen(true);
    });
  }

  function backFromExploreZoneDetail() {
    startTransition(() => {
      setSelectedZoneId(null);
      setZoneOpenedFromExplore(false);
    });
  }

  function openQuest(questId: string) {
    startTransition(() => {
      setSelectedQuestId(questId);
    });
    setLastCompletedQuestId(null);
  }

  function openQuestFromList(quest: QuestSummary) {
    startTransition(() => {
      setSelectedZoneId(quest.zoneId);
      setSelectedQuestId(quest.questId);
    });
    setLastCompletedQuestId(null);
  }

  function closeQuestModal() {
    setSelectedQuestId(null);
    setQuestionAnswer("");
    setScanToken("");
    setPhotoReference("");
  }

  function openExploreLists() {
    startTransition(() => {
      setSelectedZoneId(null);
      setSelectedQuestId(null);
      setZoneOpenedFromExplore(false);
      setActivePanel("explore");
      setPanelOpen(true);
    });
  }

  function openPrimaryQuestPanel() {
    if (selectedQuestId) {
      return;
    }
    const nextQuest =
      guidedQuest ??
      selectedZone?.quests.find((quest) => !quest.completedByUser) ??
      nearestZones.find((zone) => zone.quests[0])?.quests[0] ??
      null;

    if (!nextQuest) {
      setExploreTab("quests");
      openExploreLists();
      return;
    }

    setSelectedZoneId(nextQuest.zoneId);
    openQuest(nextQuest.questId);
  }

  function handleDockSelect(panel: (typeof primaryDock)[number]["id"]) {
    if (activePanel === panel && panelOpen) {
      closePanel();
      return;
    }

    if (panel === "profile") {
      showPanel("profile", { open: true });
      return;
    }

    if (panel === "explore") {
      startTransition(() => {
        setSelectedZoneId(null);
        setSelectedQuestId(null);
        setZoneOpenedFromExplore(false);
        setExploreTab("zones");
        setActivePanel("explore");
        setPanelOpen(true);
      });
      return;
    }

    if (panel === "staking") {
      showPanel("staking", { open: true });
      return;
    }

    if (panel === "messages") {
      showPanel("messages", { open: true });
      return;
    }

    if (panel === "create") {
      showPanel("create", { open: true });
      return;
    }

    showPanel(panel, { open: true });
  }

  function switchLayer(nextLayerId: string) {
    if (nextLayerId === activeLayerId) {
      return;
    }

    const targetLayer = layers.find((layer) => layer.layerId === nextLayerId);
    setSelectedZoneId(null);
    setSelectedQuestId(null);
    setZoneDetails(null);
    setQuestDetails(null);
    setZoneGeometries([]);
    setActiveLayerId(nextLayerId);
    setCreateQuestForm((current) => ({
      ...current,
      zoneId: ""
    }));

    if (targetLayer) {
      if (targetLayer.mapTone.includes("dark")) {
        setThemeMode("dark");
      } else if (targetLayer.mapTone.includes("light")) {
        setThemeMode("light");
      }
    }
  }

  async function activateProfile(nextWallet: string, nickname: string) {
    setIsAuthenticating(true);
    setAuthError(null);

    try {
      const overview = await apiRequest<ProfileOverview>("/profile", {
        method: "POST",
        body: JSON.stringify({
          wallet_address: nextWallet,
          nickname: nickname.trim()
        })
      });

      setWalletAddress(nextWallet);
      setHasActiveProfile(true);
      setProfileOverview(overview);
      setLoginNickname(overview.profile.nickname);
      setSelectedZoneId(null);
      setSelectedQuestId(null);
      setMessageDraft("");
      setMessageThread([]);
      setLastCompletedQuestId(null);
      setReviewComment("");
      setQuestionAnswer("");
      setScanToken("");
      setPhotoReference("");
      setRefreshIndex((current) => current + 1);
      closePanel();
      setNotice({
        tone: "success",
        message: `Traveler profile ready. Welcome, ${overview.profile.nickname}.`
      });
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : "Could not create your traveler profile."
      );
    } finally {
      setIsAuthenticating(false);
    }
  }

  async function handleProfileCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nickname = loginNickname.trim();
    if (nickname.length < 2) {
      setAuthError("Choose a traveler name with at least 2 characters.");
      return;
    }

    await activateProfile(generateWalletAddress(), nickname);
  }

  function handleSignOut() {
    setHasActiveProfile(false);
    setWalletAddress("");
    setProfileOverview(null);
    setSelectedZoneId(null);
    setSelectedQuestId(null);
    setMessageDraft("");
    setMessageThread([]);
    setLastCompletedQuestId(null);
    setReviewComment("");
    setQuestionAnswer("");
    setScanToken("");
    setPhotoReference("");
    closePanel();
    setNotice({
      tone: "info",
      message: "Traveler signed out. Create a new profile to keep exploring."
    });
  }

  function requireActiveProfile(message: string) {
    if (hasActiveProfile && walletAddress) {
      return true;
    }

    setAuthError(message);
    setLoginDismissed(false);
    setNotice({
      tone: "info",
      message
    });
    closePanel();
    return false;
  }

  async function handleQuestCompletion() {
    if (!currentQuest) {
      return;
    }

    if (!requireActiveProfile("Create a traveler profile before completing quests.")) {
      return;
    }

    setIsSubmitting(true);

    try {
      const completion = await apiRequest<{ moneyRewardUsd?: number }>("/quests/complete", {
        method: "POST",
        body: JSON.stringify({
          quest_id: currentQuest.questId,
          wallet_address: walletAddress,
          player_position: simulation.playerPosition,
          answer: questionAnswer || undefined,
          qr_token: scanToken || undefined,
          photo_reference: photoReference || undefined
        })
      });
      setNotice({
        tone: "success",
        message:
          completion.moneyRewardUsd && completion.moneyRewardUsd > 0
            ? `Quest complete. ${currentQuest.xpReward} XP + ${formatUsd(completion.moneyRewardUsd)} earned.`
            : `Quest complete. ${currentQuest.xpReward} XP secured.`
      });
      setLastCompletedQuestId(currentQuest.questId);
      setQuestionAnswer("");
      setScanToken("");
      setPhotoReference("");
      setRefreshIndex((current) => current + 1);
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Quest completion failed."
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateQuest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requireActiveProfile("Create a traveler profile before publishing community quests.")) {
      return;
    }
    setIsSubmitting(true);

    try {
      if (!createPinCoords && !createQuestForm.zoneId) {
        setNotice({ tone: "error", message: "Choose a zone from the list or tap the map to place a pin." });
        setIsSubmitting(false);
        return;
      }
      const validationPayload =
        createQuestForm.requiredConfirmation === "QUESTION"
          ? {
              prompt: createQuestForm.questionPrompt,
              answer: createQuestForm.answer
            }
          : createQuestForm.requiredConfirmation === "SCAN_QR"
            ? {
                token: createQuestForm.token
              }
            : createQuestForm.requiredConfirmation === "PHOTO"
              ? {
                  prompt: createQuestForm.prompt
                }
              : {
                  requiredWithinMeters: 12
                };

      const payload: Record<string, unknown> = {
        creator_wallet_address: walletAddress,
        title: createQuestForm.title,
        description: createQuestForm.description,
        required_confirmation: createQuestForm.requiredConfirmation,
        validation_payload: validationPayload
      };
      if (createPinCoords) {
        payload.layer_id = activeLayerId;
        payload.location_latitude = createPinCoords.latitude;
        payload.location_longitude = createPinCoords.longitude;
      } else {
        payload.zone_id = createQuestForm.zoneId;
      }

      const response = await apiRequest<{
        quest: QuestSummary;
      }>("/quests/create", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      setNotice({
        tone: "success",
        message: "Community quest published."
      });
      setCreatePinCoords(null);
      setCreateMapPick(false);
      setCreateQuestForm((current) => ({
        ...current,
        title: "",
        description: "",
        token: ""
      }));
      startUiTransition(() => {
        setSelectedQuestId(response.quest.questId);
        setSelectedZoneId(response.quest.zoneId);
        setActivePanel("quest");
        setPanelOpen(true);
      });
      setRefreshIndex((current) => current + 1);
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Quest creation failed."
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedPeer || !messageDraft.trim()) {
      return;
    }

    if (!requireActiveProfile("Create a traveler profile before sending encrypted messages.")) {
      return;
    }

    setIsSubmitting(true);

    try {
      await apiRequest("/messages/send", {
        method: "POST",
        body: JSON.stringify({
          from_address: walletAddress,
          to_address: selectedPeer,
          encrypted_content: encryptMessage(messageDraft.trim(), walletAddress, selectedPeer)
        })
      });
      setMessageDraft("");
      setNotice({
        tone: "success",
        message: "Encrypted signal delivered."
      });
      setRefreshIndex((current) => current + 1);
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Message delivery failed."
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedZone) {
      return;
    }

    if (!requireActiveProfile("Create a traveler profile before posting reviews.")) {
      return;
    }

    setIsSubmitting(true);

    try {
      await apiRequest("/reviews", {
        method: "POST",
        body: JSON.stringify({
          wallet_address: walletAddress,
          zone_id: selectedZone.zoneId,
          quest_id: currentQuest?.questId,
          rating: reviewRating,
          comment: reviewComment || undefined
        })
      });
      setNotice({
        tone: "success",
        message: "Zone review posted."
      });
      setReviewComment("");
      setRefreshIndex((current) => current + 1);
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Review submission failed."
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleStakeUsd() {
    if (!requireActiveProfile("Create a traveler profile before staking.")) {
      return;
    }

    const amount = Number(stakeAmountDraft);
    if (!Number.isFinite(amount) || amount <= 0) {
      setNotice({
        tone: "error",
        message: "Enter a valid stake amount in USD."
      });
      return;
    }

    setStakingBusy(true);
    try {
      await apiRequest("/staking/stake", {
        method: "POST",
        body: JSON.stringify({
          wallet_address: walletAddress,
          amount_usd: amount
        })
      });
      setNotice({
        tone: "success",
        message: `Staked ${formatUsd(amount)}.`
      });
      setRefreshIndex((current) => current + 1);
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Stake action failed."
      });
    } finally {
      setStakingBusy(false);
    }
  }

  async function handleUnstakeUsd() {
    if (!requireActiveProfile("Create a traveler profile before unstaking.")) {
      return;
    }

    const amount = Number(unstakeAmountDraft);
    if (!Number.isFinite(amount) || amount <= 0) {
      setNotice({
        tone: "error",
        message: "Enter a valid unstake amount in USD."
      });
      return;
    }

    setStakingBusy(true);
    try {
      await apiRequest("/staking/unstake", {
        method: "POST",
        body: JSON.stringify({
          wallet_address: walletAddress,
          amount_usd: amount
        })
      });
      setNotice({
        tone: "success",
        message: `Unstaked ${formatUsd(amount)}.`
      });
      setRefreshIndex((current) => current + 1);
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Unstake action failed."
      });
    } finally {
      setStakingBusy(false);
    }
  }

  async function handleWithdrawYield() {
    if (!requireActiveProfile("Create a traveler profile before withdrawing yield.")) {
      return;
    }

    setStakingBusy(true);
    try {
      const response = await apiRequest<{ withdrawnUsd: number }>("/staking/withdraw", {
        method: "POST",
        body: JSON.stringify({
          wallet_address: walletAddress
        })
      });
      setNotice({
        tone: "success",
        message: `Yield withdrawn: ${formatUsd(response.withdrawnUsd)}.`
      });
      setRefreshIndex((current) => current + 1);
    } catch (error) {
      setNotice({
        tone: "error",
        message: error instanceof Error ? error.message : "Yield withdraw failed."
      });
    } finally {
      setStakingBusy(false);
    }
  }

  function switchWallet(nextWallet: string, nickname?: string) {
    setHasActiveProfile(true);
    setWalletAddress(nextWallet);
    if (nickname) {
      setLoginNickname(nickname);
    }
    setSelectedQuestId(null);
    setSelectedZoneId(null);
    setMessageDraft("");
    setLastCompletedQuestId(null);
    setAuthError(null);
    setRefreshIndex((current) => current + 1);
  }

  function createFreshWallet() {
    const nextWallet = generateWalletAddress();
    const nextNickname = `Scout ${nextWallet.slice(-4).toUpperCase()}`;
    void activateProfile(nextWallet, nextNickname);
  }

  function renderLockedPanel(
    title: string,
    subtitle: string,
    detail: string,
    options?: { embedded?: boolean }
  ) {
    if (options?.embedded) {
      return (
        <>
          <p className="text-xs font-medium uppercase tracking-wider text-[color:var(--quest-muted)]">
            {subtitle}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[color:var(--quest-muted)]">{detail}</p>
          <button
            type="button"
            onClick={() => {
              closePanel();
              setLoginDismissed(false);
            }}
            className="quest-primary mt-6 w-full min-h-[44px]"
          >
            Create profile to unlock
          </button>
        </>
      );
    }
    return (
      <PanelFrame title={title} subtitle={subtitle} className="panel-rise" onClose={closePanel}>
        <p className="text-sm leading-6 text-[color:var(--quest-muted)]">{detail}</p>
        <button
          type="button"
          onClick={() => setLoginDismissed(false)}
          className="quest-primary mt-4 w-full min-h-[44px]"
        >
          Create profile to unlock
        </button>
      </PanelFrame>
    );
  }

  function renderExplorePanel() {
    if (zoneOpenedFromExplore && selectedZone) {
      return renderZoneLocationProfile();
    }
    const sq = searchQuery.trim().toLowerCase();
    const zonesForExplore = sq
      ? zonePanelList.filter(
          (z) =>
            z.name.toLowerCase().includes(sq) ||
            z.slug.toLowerCase().includes(sq) ||
            (z.district?.toLowerCase().includes(sq) ?? false)
        )
      : zonePanelList;
    const questsForExplore = sq
      ? questPanelList.filter(
          (q) =>
            q.title.toLowerCase().includes(sq) ||
            q.description.toLowerCase().includes(sq) ||
            (zones.find((z) => z.zoneId === q.zoneId)?.name.toLowerCase().includes(sq) ?? false)
        )
      : questPanelList;

    const exploreIconBtn = (active: boolean) =>
      clsx(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition",
        active
          ? "border-[color:var(--quest-accent)] bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]"
          : "border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] text-[color:var(--quest-muted)] hover:text-[color:var(--quest-text)]"
      );
    const zoneSortLabels: Record<typeof zoneSort, string> = {
      distance: "Distance",
      name: "Name",
      quests: "Most quests",
      xp: "Most XP"
    };
    const questSortLabels: Record<typeof questSort, string> = {
      distance: "Nearest",
      xp: "XP",
      newest: "Newest",
      title: "A–Z"
    };
    const zoneRowShell = (status: ZoneSummary["status"]) =>
      clsx(
        "group flex w-full items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-left transition active:scale-[0.992]",
        "border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] shadow-[var(--quest-sheet-shadow)]",
        "hover:border-[color:var(--quest-accent-muted)]",
        status === "inside" && "ring-1 ring-teal/35 border-teal/30",
        status === "nearby" && "ring-1 ring-cyan/25 border-cyan/20"
      );
    const confirmationShort: Record<QuestSummary["requiredConfirmation"], string> = {
      AUTO: "Auto",
      QUESTION: "Quiz",
      SCAN_QR: "QR",
      PHOTO: "Photo"
    };
    return (
      <>
        <div className="mb-4 flex rounded-2xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] p-1">
          <button
            type="button"
            onClick={() => setExploreTab("zones")}
            className={clsx(
              "min-h-[44px] flex-1 rounded-xl text-sm font-semibold transition",
              exploreTab === "zones"
                ? "bg-[color:var(--quest-accent)] text-[color:var(--quest-bg)] shadow-sm"
                : "text-[color:var(--quest-muted)] hover:text-[color:var(--quest-text)]"
            )}
          >
            Zones
          </button>
          <button
            type="button"
            onClick={() => setExploreTab("quests")}
            className={clsx(
              "min-h-[44px] flex-1 rounded-xl text-sm font-semibold transition",
              exploreTab === "quests"
                ? "bg-[color:var(--quest-accent)] text-[color:var(--quest-bg)] shadow-sm"
                : "text-[color:var(--quest-muted)] hover:text-[color:var(--quest-text)]"
            )}
          >
            Quests
          </button>
        </div>
        {exploreTab === "zones" ? (
        <PanelFrame hideHeader bare>
          <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] px-2 py-1.5">
            <div className="flex items-center gap-0.5 border-r border-[color:var(--quest-sheet-card-border)] pr-1.5">
              <button
                type="button"
                aria-label="List view"
                title="List"
                onClick={() => setZoneListView("list")}
                className={exploreIconBtn(zoneListView === "list")}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Cards view"
                title="Cards"
                onClick={() => setZoneListView("cards")}
                className={exploreIconBtn(zoneListView === "cards")}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="7" height="7" rx="1" />
                  <rect x="14" y="3" width="7" height="7" rx="1" />
                  <rect x="3" y="14" width="7" height="7" rx="1" />
                  <rect x="14" y="14" width="7" height="7" rx="1" />
                </svg>
              </button>
            </div>
            <div className="flex flex-1 flex-wrap items-center justify-center gap-0.5 sm:justify-start">
              {(
                [
                  ["all", "All places", "M4 12a8 8 0 1 0 16 0 8 8 0 0 0-16 0Zm8-4v8m-4-4h8"],
                  [
                    "reachable",
                    "Nearby",
                    "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5Z"
                  ],
                  ["money", "Paid quests", "M12 2v20M17 7H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"],
                  ["events", "Events", "M4 4h16v4H4V4Zm0 8h10v8H4v-8Zm12 0h8v8h-8v-8Z"]
                ] as const
              ).map(([id, aria, d]) => (
                <button
                  key={id}
                  type="button"
                  aria-label={aria}
                  title={aria}
                  onClick={() => setZoneFilter(id)}
                  className={exploreIconBtn(zoneFilter === id)}
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                    <path d={d} />
                  </svg>
                </button>
              ))}
            </div>
            <div className="relative ml-auto shrink-0" data-explore-sort="zone">
              <button
                type="button"
                onClick={() => setExploreSortFlyout((x) => (x === "zone" ? null : "zone"))}
                className="flex h-8 items-center gap-1 rounded-lg border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] px-2 text-[11px] font-semibold text-[color:var(--quest-text)]"
              >
                {zoneSortLabels[zoneSort]}
                <svg className="h-3.5 w-3.5 opacity-70" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {exploreSortFlyout === "zone" ? (
                <ul className="absolute right-0 top-full z-[60] mt-1 min-w-[9.5rem] rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] py-1 shadow-xl">
                  {(["distance", "name", "quests", "xp"] as const).map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        className={clsx(
                          "w-full px-3 py-2 text-left text-xs font-medium",
                          zoneSort === id
                            ? "bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]"
                            : "text-[color:var(--quest-text)] hover:bg-[color:var(--quest-sheet-inner-bg)]"
                        )}
                        onClick={() => {
                          setZoneSort(id);
                          setExploreSortFlyout(null);
                        }}
                      >
                        {zoneSortLabels[id]}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          <div
            className={clsx(
              "min-h-0 flex-1 overflow-y-auto lg:overflow-visible",
              zoneListView === "cards"
                ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
                : "flex flex-col gap-2.5"
            )}
          >
            {zonesForExplore.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[color:var(--quest-sheet-card-border)] py-10 text-center text-sm text-[color:var(--quest-muted)]">
                No places match. Adjust filters or search.
              </p>
            ) : null}
            {zonesForExplore.map((zone) => {
              const standardCount = zone.quests.filter((q) => q.questCategory === "standard").length;
              const moneyCount = zone.quests.filter((q) => q.questCategory === "money").length;
              const totalXp = zone.quests.reduce((sum, q) => sum + q.xpReward, 0);
              const timeLabel = zone.isTemporary
                ? zone.lifecycle === "scheduled"
                  ? `Starts ${formatDuration(zone.startsInSeconds)}`
                  : zone.lifecycle === "expired"
                    ? "Ended"
                    : zone.endsInSeconds != null
                      ? `${formatDuration(zone.endsInSeconds)} left`
                      : "Live now"
                : null;
              const district = zone.district ?? zone.eventTag;
              const cover = zoneCoverPlaceholderUrl(zone.zoneId);
              const statusLabel =
                zone.status === "inside"
                  ? "Here"
                  : zone.status === "nearby"
                    ? "Near"
                    : zone.status === "completed"
                      ? "Done"
                      : "";
              const showStatus = zone.status === "inside" || zone.status === "nearby" || zone.status === "completed";

              if (zoneListView === "cards") {
                return (
                  <button
                    key={zone.zoneId}
                    type="button"
                    onClick={() => openZoneFromExplore(zone.zoneId)}
                    className={clsx(
                      "flex flex-col overflow-hidden rounded-2xl border text-left transition active:scale-[0.99]",
                      "border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] shadow-[var(--quest-sheet-shadow)]",
                      zone.status === "inside" && "ring-1 ring-teal/30",
                      zone.status === "nearby" && "ring-1 ring-cyan/20"
                    )}
                  >
                    <div className="relative h-[5.25rem] w-full overflow-hidden">
                      <img src={cover} alt="" className="h-full w-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                      <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between gap-2">
                        {showStatus ? (
                          <span
                            className={clsx(
                              "rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider backdrop-blur-sm",
                              zone.status === "inside"
                                ? "bg-teal/90 text-white"
                                : zone.status === "nearby"
                                  ? "bg-cyan/80 text-[color:var(--quest-bg)]"
                                  : "bg-emerald-600/85 text-white"
                            )}
                          >
                            {statusLabel}
                          </span>
                        ) : (
                          <span />
                        )}
                        <span className="rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white backdrop-blur-sm">
                          {formatMeters(zone.distanceMeters)}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 px-2.5 pb-2.5 pt-1.5">
                      <p className="line-clamp-1 text-sm font-semibold leading-tight text-[color:var(--quest-text)]">
                        {zone.name}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        <span className="rounded-md bg-[color:var(--quest-sheet-inner-bg)] px-1.5 py-0.5 text-[9px] font-medium text-[color:var(--quest-text)]">
                          {zone.quests.length}q
                        </span>
                        <span className="rounded-md bg-[color:var(--quest-accent-muted)] px-1.5 py-0.5 text-[9px] font-bold text-[color:var(--quest-accent)]">
                          {totalXp} XP
                        </span>
                        {(zone.pinXpTotal ?? 0) > 0 ? (
                          <span className="rounded-md bg-violet-500/25 px-1.5 py-0.5 text-[9px] font-bold text-violet-200">
                            Pins {zone.pinXpTotal} XP
                          </span>
                        ) : null}
                        {moneyCount > 0 ? (
                          <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                            ${moneyCount}
                          </span>
                        ) : null}
                        {timeLabel ? (
                          <span className="rounded-md bg-[color:var(--quest-sheet-inner-bg)] px-1.5 py-0.5 text-[9px] text-[color:var(--quest-muted)]">
                            {timeLabel}
                          </span>
                        ) : null}
                      </div>
                      {district ? (
                        <p className="line-clamp-1 text-[10px] text-[color:var(--quest-muted)]">{district}</p>
                      ) : null}
                    </div>
                  </button>
                );
              }

              return (
                <button
                  key={zone.zoneId}
                  type="button"
                  onClick={() => openZoneFromExplore(zone.zoneId)}
                  className={zoneRowShell(zone.status)}
                >
                  <img
                    src={cover}
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-xl object-cover ring-1 ring-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="line-clamp-1 text-left text-sm font-semibold text-[color:var(--quest-text)]">
                        {zone.name}
                      </p>
                      <div className="flex shrink-0 items-center gap-1">
                        {showStatus ? (
                          <span className={clsx("text-[9px] font-bold uppercase", zoneStatusTone(zone.status))}>
                            {statusLabel}
                          </span>
                        ) : null}
                        <span className="rounded-md bg-[color:var(--quest-sheet-inner-bg)] px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[color:var(--quest-text)]">
                          {formatMeters(zone.distanceMeters)}
                        </span>
                      </div>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <span className="rounded bg-[color:var(--quest-sheet-inner-bg)] px-1.5 py-0.5 text-[9px] font-medium text-[color:var(--quest-text)]">
                        {zone.quests.length} quests
                      </span>
                      <span className="rounded bg-[color:var(--quest-accent-muted)]/80 px-1.5 py-0.5 text-[9px] font-bold text-[color:var(--quest-accent)]">
                        +{totalXp} XP
                        {(zone.pinXpTotal ?? 0) > 0 ? (
                          <span className="text-violet-300"> · pins {zone.pinXpTotal}</span>
                        ) : null}
                      </span>
                      {moneyCount > 0 ? (
                        <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200/90">
                          {moneyCount} $
                        </span>
                      ) : null}
                    </div>
                    {(district || timeLabel) && (
                      <p className="mt-0.5 line-clamp-1 text-left text-[10px] text-[color:var(--quest-muted)]">
                        {[district, timeLabel].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        
        </PanelFrame>
        ) : (
        <PanelFrame hideHeader bare>
          <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] px-2 py-1.5">
            <div className="flex items-center gap-0.5 border-r border-[color:var(--quest-sheet-card-border)] pr-1.5">
              <button
                type="button"
                aria-label="To do"
                title="To do"
                onClick={() => setQuestPanelTab("active")}
                className={exploreIconBtn(questPanelTab === "active")}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Completed"
                title="Completed"
                onClick={() => setQuestPanelTab("completed")}
                className={exploreIconBtn(questPanelTab === "completed")}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                  <path d="M22 4 12 14.01l-3-3" />
                </svg>
              </button>
            </div>
            <div className="flex flex-1 flex-wrap items-center justify-center gap-0.5 sm:justify-start">
              <button
                type="button"
                aria-label="All types"
                title="All"
                onClick={() => setQuestFilter("all")}
                className={exploreIconBtn(questFilter === "all")}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M4 6h16M4 12h10M4 18h14" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Paid quests"
                title="Paid"
                onClick={() => setQuestFilter("money")}
                className={exploreIconBtn(questFilter === "money")}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Standard quests"
                title="Standard"
                onClick={() => setQuestFilter("standard")}
                className={exploreIconBtn(questFilter === "standard")}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 8v8m-4-4h8" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="World pin quests"
                title="World pins"
                onClick={() => setQuestFilter("pins")}
                className={exploreIconBtn(questFilter === "pins")}
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
                  <path d="M12 21s7-4.5 7-11a7 7 0 1 0-14 0c0 6.5 7 11 7 11Z" />
                  <circle cx="12" cy="10" r="2.5" />
                </svg>
              </button>
            </div>
            <div className="relative ml-auto shrink-0" data-explore-sort="quest">
              <button
                type="button"
                onClick={() => setExploreSortFlyout((x) => (x === "quest" ? null : "quest"))}
                className="flex h-8 items-center gap-1 rounded-lg border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] px-2 text-[11px] font-semibold text-[color:var(--quest-text)]"
              >
                {questSortLabels[questSort]}
                <svg className="h-3.5 w-3.5 opacity-70" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {exploreSortFlyout === "quest" ? (
                <ul className="absolute right-0 top-full z-[60] mt-1 min-w-[9rem] rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] py-1 shadow-xl">
                  {(["distance", "xp", "newest", "title"] as const).map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        className={clsx(
                          "w-full px-3 py-2 text-left text-xs font-medium",
                          questSort === id
                            ? "bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]"
                            : "text-[color:var(--quest-text)] hover:bg-[color:var(--quest-sheet-inner-bg)]"
                        )}
                        onClick={() => {
                          setQuestSort(id);
                          setExploreSortFlyout(null);
                        }}
                      >
                        {questSortLabels[id]}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
          <div className="max-h-[55vh] space-y-2 overflow-y-auto">
            {questsForExplore.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[color:var(--quest-sheet-card-border)] py-10 text-center text-sm text-[color:var(--quest-muted)]">
                No quests match. Try another filter.
              </p>
            ) : (
              questsForExplore.map((quest) => {
                const thumb = quest.imageUrl ?? questThumbPlaceholderUrl(quest.questId);
                const z = zones.find((zz) => zz.zoneId === quest.zoneId);
                const zname = z?.name ?? "Zone";
                const isWorldPin = standaloneQuestIds.has(quest.questId);
                const qDist = isWorldPin
                  ? questPinDistanceMeters.get(quest.questId)
                  : z?.distanceMeters;
                const conf = confirmationShort[quest.requiredConfirmation];
                return (
                  <button
                    key={quest.questId}
                    type="button"
                    onClick={() => openQuestFromList(quest)}
                    className={clsx(
                      "group flex w-full items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-left transition active:scale-[0.992]",
                      "border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] shadow-[var(--quest-sheet-shadow)] hover:border-[color:var(--quest-accent-muted)]",
                      quest.completedByUser && "opacity-85"
                    )}
                  >
                    <div className="relative shrink-0">
                      <img
                        src={thumb}
                        alt=""
                        className="h-14 w-14 rounded-xl object-cover ring-1 ring-white/10"
                      />
                      {quest.completedByUser ? (
                        <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white shadow-md ring-2 ring-[color:var(--quest-bg)]">
                          ✓
                        </span>
                      ) : (
                        <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white/25 bg-black/40 text-[10px] text-white/70 ring-2 ring-[color:var(--quest-bg)]">
                          ○
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={clsx(
                            "line-clamp-2 text-left text-sm font-semibold leading-tight text-[color:var(--quest-text)]",
                            quest.completedByUser && "line-through decoration-[color:var(--quest-muted)]"
                          )}
                        >
                          {quest.title}
                        </p>
                        <span className="shrink-0 rounded-md bg-[color:var(--quest-accent-muted)] px-1.5 py-0.5 text-xs font-bold text-[color:var(--quest-accent)]">
                          +{quest.xpReward}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-left text-[10px] text-[color:var(--quest-muted)]">
                        {zname}
                        {isWorldPin ? " · World pin" : ""}
                        {qDist != null ? ` · ${formatMeters(qDist)}` : ""}
                      </p>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {isWorldPin ? (
                          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-violet-200">
                            Pin
                          </span>
                        ) : null}
                        <span className="rounded bg-[color:var(--quest-sheet-inner-bg)] px-1.5 py-0.5 text-[9px] font-medium text-[color:var(--quest-muted)]">
                          {conf}
                        </span>
                        {quest.questCategory === "money" ? (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                            {formatUsd(quest.resolvedRewardUsd)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </PanelFrame>
        )}
      </>
    );
  }

  function renderZoneLocationProfile() {
    if (!selectedZone) return null;
    return (
      <PanelFrame hideHeader bare>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2 border-b border-[color:var(--quest-border)]/40 pb-2">
          <div>
            <h2 className="text-lg font-semibold leading-tight text-[color:var(--quest-text)]">
              {selectedZone.name}
            </h2>
            <p className="mt-0.5 text-xs text-[color:var(--quest-muted)]">
              {selectedZone.radius} m · {formatMeters(activeDistance)} · {selectedZone.quests.length} quests
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              simulation.moveTo({
                latitude: selectedZone.latitude,
                longitude: selectedZone.longitude
              })
            }
            className="shrink-0 text-xs font-medium text-[color:var(--quest-accent)]"
          >
            Go on map
          </button>
        </div>
        <img
          src={zoneCoverPlaceholderUrl(selectedZone.zoneId)}
          alt=""
          className="mb-3 h-24 w-full rounded-lg object-cover"
        />
        <div className="grid grid-cols-3 gap-1.5 text-center text-xs">
          <StatChip label="Radius" value={`${selectedZone.radius} m`} accent="amber" />
          <StatChip label="Distance" value={formatMeters(activeDistance)} accent="cyan" />
          <StatChip
            label="Reviews"
            value={zoneDetails?.reviewStats.reviewCount ?? 0}
            accent="teal"
          />
        </div>

        {selectedZone.isTemporary ? (
          <div className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-[color:var(--quest-text)]">
            <p className="text-xs uppercase tracking-[0.24em] text-cyan/70">
              Temporary Zone • {selectedZone.lifecycle}
            </p>
            <p className="mt-2 text-sm text-[color:var(--quest-text)]">
              {selectedZone.lifecycle === "scheduled"
                ? `Starts in ${formatDuration(selectedZone.startsInSeconds)}`
                : selectedZone.lifecycle === "expired"
                  ? "This event window has expired."
                  : selectedZone.endsInSeconds !== null
                    ? `Ends in ${formatDuration(selectedZone.endsInSeconds)}`
                    : "Event is currently active."}
            </p>
          </div>
        ) : null}

        <div className="mt-3 space-y-0 divide-y divide-[color:var(--quest-border)]/30">
          {selectedZone.quests.map((quest) => (
            <button
              key={quest.questId}
              type="button"
              onClick={() => openQuest(quest.questId)}
              className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-white/[0.03] first:pt-0"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[color:var(--quest-text)]">{quest.title}</p>
                  <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
                    {quest.isDefault ? "Seed quest" : "Community quest"} • {quest.requiredConfirmation}
                    {quest.questCategory === "money"
                      ? ` • Money ${formatUsd(quest.resolvedRewardUsd)}`
                      : ""}
                  </p>
                </div>
                <span
                  className={clsx(
                    "rounded-[14px] px-3 py-1 text-[10px] uppercase tracking-[0.24em]",
                    quest.completedByUser
                      ? "bg-emerald-500/10 text-emerald-400"
                      : "bg-cyan/12 text-cyan"
                  )}
                >
                  {quest.completedByUser ? "Done" : "Open"}
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-3">
          <Disclosure
            title="Loot Table"
            subtitle="Minimal beacon rewards and collectible tags inside this area."
            defaultOpen
          >
            <div className="flex flex-wrap gap-1.5">
              {selectedZone.lootTable.map((item) => (
                <span key={item} className="text-xs text-[color:var(--quest-muted)]">
                  {item}
                </span>
              ))}
            </div>
          </Disclosure>

          <Disclosure
            title="Reviews"
            subtitle={`${zoneDetails?.reviewStats.reviewCount ?? 0} local impressions`}
          >
            <div className="space-y-3">
              <div className="space-y-2">
                {(zoneDetails?.reviews.slice(0, 3) ?? []).map((review) => (
                  <div key={review.reviewId} className="border-b border-[color:var(--quest-border)]/30 py-2 last:border-0">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-[color:var(--quest-text)]">
                        {review.nickname ?? review.walletAddress.slice(0, 8)}
                      </p>
                      <p className="text-xs uppercase tracking-[0.2em] text-cyan">
                        {review.rating}/5
                      </p>
                    </div>
                    {review.comment ? (
                      <p className="mt-2 text-sm leading-6 text-[color:var(--quest-muted)]">
                        {review.comment}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>

              <form onSubmit={handleSubmitReview} className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setReviewRating(value)}
                      className={clsx(
                        "rounded-[14px] px-3 py-2 text-xs transition",
                        reviewRating === value
                          ? "bg-cyan/12 text-cyan"
                          : "bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)]"
                      )}
                    >
                      {value}
                    </button>
                  ))}
                </div>
                <textarea
                  value={reviewComment}
                  onChange={(event) => setReviewComment(event.target.value)}
                  placeholder="Share a quick impression of this location."
                  className={`${fieldClass} h-24 resize-none`}
                />
                <button type="submit" disabled={isSubmitting} className="quest-primary">
                  Drop Review
                </button>
              </form>
            </div>
          </Disclosure>
        </div>
      </PanelFrame>
    );
  }

  function renderZonePanel() {
    if (!selectedZone) {
      return (
        <p className="py-10 text-center text-sm text-[color:var(--quest-muted)]">
          Tap the map to open a zone.
        </p>
      );
    }
    return renderZoneLocationProfile();
  }


  function renderProfilePanel() {
    if (!profileOverview) {
      return renderLockedPanel(
        "My Profile",
        "Sign in to track quests, loot, and rank.",
        "Create a traveler profile to unlock XP, staking, chat, and your personal dashboard.",
        { embedded: true }
      );
    }

    const p = profileOverview.profile;
    const rankTitle =
      p.xp >= 50 ? "Pathfinder" : p.xp >= 35 ? "Vanguard" : p.xp >= 20 ? "Rover" : "Rookie";
    const lootFromQuests = profileOverview.completedQuestIds
      .map((id) => allQuestsInLayer.find((q) => q.questId === id))
      .filter((q): q is QuestSummary => Boolean(q));

    const staking = profileOverview.staking;

    return (
      <PanelFrame hideHeader bare>
        <div className={clsx(sheetHero, "relative text-left")}>
          <button
            type="button"
            onClick={() => showPanel("settings", { open: true })}
            className="absolute right-2 top-2 rounded-full p-2 text-[color:var(--quest-accent)] transition hover:bg-white/10"
            aria-label="Open settings"
          >
            <SettingsIcon className="h-6 w-6" />
          </button>
          <div className="flex gap-4 pr-8">
            <img
              src={avatarPlaceholderUrl(p.walletAddress)}
              alt=""
              className="h-[4.75rem] w-[4.75rem] shrink-0 rounded-full object-cover ring-2 ring-[color:var(--quest-accent)]/35"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold tracking-tight text-[color:var(--quest-text)]">{p.nickname}</h2>
              <p className="mt-0.5 text-xs font-semibold text-teal">
                {rankTitle}
                {profileRank != null ? ` · Board #${profileRank}` : ""}
              </p>
              <p className="mt-2 text-sm leading-snug text-[color:var(--quest-text)]/90">
                {p.bio?.trim() ? p.bio : "Tap the pencil to add a short bio."}
              </p>
              <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(p.badges ?? []).length ? (
                  (p.badges ?? []).map((b) => (
                    <span
                      key={b}
                      className="shrink-0 rounded-full border border-[color:var(--quest-accent-muted)]/40 bg-[color:var(--quest-accent-muted)]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[color:var(--quest-accent)]"
                    >
                      {b}
                    </span>
                  ))
                ) : (
                  <span className="text-[10px] text-[color:var(--quest-muted)]">No badges yet</span>
                )}
              </div>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-1 border-t border-white/10 pt-3 sm:gap-2">
            <div className="text-center">
              <p className="text-base font-black tabular-nums text-cyan sm:text-lg">{p.xp}</p>
              <p className="text-[8px] uppercase tracking-wider text-[color:var(--quest-muted)] sm:text-[9px]">
                XP
              </p>
            </div>
            <div className="text-center">
              <p className="text-base font-black tabular-nums text-amber sm:text-lg">{p.reputationScore}</p>
              <p className="text-[8px] uppercase tracking-wider text-[color:var(--quest-muted)] sm:text-[9px]">
                Rep
              </p>
            </div>
            <div className="text-center">
              <p className="text-base font-black tabular-nums text-teal sm:text-lg">
                {profileOverview.completedQuestIds.length}
              </p>
              <p className="text-[8px] uppercase tracking-wider text-[color:var(--quest-muted)] sm:text-[9px]">
                Quests
              </p>
            </div>
            <div className="text-center">
              <p className="text-base font-black tabular-nums text-cyan sm:text-lg">
                {profileVisitedZoneCount}
              </p>
              <p className="text-[8px] uppercase tracking-wider text-[color:var(--quest-muted)] sm:text-[9px]">
                Zones
              </p>
            </div>
          </div>
          <p className="mt-2 font-mono text-[10px] text-[color:var(--quest-muted)]">
            {p.walletAddress.slice(0, 10)}…{p.walletAddress.slice(-6)}
          </p>
        </div>

        <div className={`mt-3 ${sheetSection}`}>
          <p className={sheetLabel}>Loot & pack</p>
          <p className="mb-3 text-[11px] leading-snug text-[color:var(--quest-muted)]">
            Bonus scraps earned alongside quest XP — one item per completed route (demo mapping).
          </p>
          {lootFromQuests.length ? (
            <ul className="space-y-2">
              {lootFromQuests.slice(0, 10).map((q) => (
                <li
                  key={q.questId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] px-3 py-2"
                >
                  <span className="min-w-0 truncate text-sm font-medium text-[color:var(--quest-text)]">
                    {q.title}
                  </span>
                  <span className="shrink-0 text-[10px] text-[color:var(--quest-muted)]">+XP loot</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-center text-sm text-[color:var(--quest-muted)]">
              Complete quests to populate loot from those routes.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => showPanel("staking", { open: true })}
          className="mt-3 flex w-full items-center justify-between gap-3 rounded-2xl border border-teal/25 bg-gradient-to-r from-teal/10 to-cyan/5 px-4 py-3.5 text-left transition active:scale-[0.99] hover:border-teal/35"
        >
          <div className="min-w-0">
            <p className="text-sm font-bold text-[color:var(--quest-text)]">Staking</p>
            <p className="mt-0.5 text-xs text-[color:var(--quest-muted)]">
              {formatUsd(staking.stakedUsd)} staked
              {staking.pendingYieldUsd > 0
                ? ` · ${formatUsd(staking.pendingYieldUsd)} pending`
                : ""}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-[color:var(--quest-accent)] px-4 py-2 text-sm font-bold text-[color:var(--quest-bg)]">
            Open
          </span>
        </button>

        <div className={`mt-4 ${sheetSection}`}>
          <p className={sheetLabel}>Explorers · tap to chat</p>
          <div className="flex max-h-[220px] flex-col gap-2 overflow-y-auto pr-0.5">
            {profileOverview.knownPlayers.map((player, index) => (
                <button
                  key={player.walletAddress}
                  type="button"
                  onClick={() => {
                    if (player.walletAddress === walletAddress) return;
                    setSelectedPeer(player.walletAddress);
                    showPanel("messages", { open: true, chatThread: true });
                  }}
                  disabled={player.walletAddress === walletAddress}
                  className={clsx(
                    "group flex w-full items-center gap-3 rounded-2xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] px-3 py-2.5 text-left shadow-[var(--quest-sheet-shadow)] transition hover:border-[color:var(--quest-accent-muted)]",
                    player.walletAddress === walletAddress && "opacity-50"
                  )}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[color:var(--quest-sheet-inner-bg)] text-xs font-black text-[color:var(--quest-accent)]">
                    {index + 1}
                  </span>
                  <img
                    src={avatarPlaceholderUrl(player.walletAddress)}
                    alt=""
                    className="h-11 w-11 shrink-0 rounded-2xl object-cover ring-1 ring-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-[color:var(--quest-text)]">
                      {player.nickname}
                    </p>
                    <p className="truncate text-[11px] text-[color:var(--quest-muted)]">
                      {player.walletAddress.slice(0, 6)}…{player.walletAddress.slice(-4)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[color:var(--quest-accent-muted)] px-2 py-1 text-sm font-bold text-[color:var(--quest-accent)]">
                    {player.xp}
                  </span>
                  {player.walletAddress !== walletAddress ? (
                    <span className="text-[color:var(--quest-muted)]/40 group-hover:text-[color:var(--quest-accent)]">
                      ›
                    </span>
                  ) : (
                    <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-[color:var(--quest-muted)]">
                      You
                    </span>
                  )}
                </button>
              ))}
            {profileOverview.knownPlayers.length === 0 ? (
              <p className="py-4 text-center text-sm text-[color:var(--quest-muted)]">No leaderboard data.</p>
            ) : null}
          </div>
        </div>

        <div className={`mt-4 ${sheetSection}`}>
          <p className={sheetLabel}>Activity</p>
          <div className="mb-3 flex rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] p-1">
            <button
              type="button"
              onClick={() => setProfileActivityTab("xp")}
              className={clsx(
                "min-h-[40px] flex-1 rounded-lg text-sm font-semibold transition",
                profileActivityTab === "xp"
                  ? "bg-[color:var(--quest-accent)] text-[color:var(--quest-bg)]"
                  : "text-[color:var(--quest-muted)]"
              )}
            >
              XP log
            </button>
            <button
              type="button"
              onClick={() => setProfileActivityTab("quests")}
              className={clsx(
                "min-h-[40px] flex-1 rounded-lg text-sm font-semibold transition",
                profileActivityTab === "quests"
                  ? "bg-[color:var(--quest-accent)] text-[color:var(--quest-bg)]"
                  : "text-[color:var(--quest-muted)]"
              )}
            >
              Published ({profileOverview.activeCreatedQuests.length})
            </button>
          </div>
          {profileActivityTab === "xp" ? (
            <div className="max-h-[240px] space-y-2 overflow-y-auto">
              {profileOverview.recentXpLog.length === 0 ? (
                <p className="py-6 text-center text-sm text-[color:var(--quest-muted)]">No XP entries yet.</p>
              ) : (
                profileOverview.recentXpLog.map((entry) => (
                  <div
                    key={entry.xpLogId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium capitalize text-[color:var(--quest-text)]">
                        {entry.reason.replace(/_/g, " ")}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[color:var(--quest-muted)]">
                        {formatTimestamp(entry.createdAt)}
                      </p>
                    </div>
                    <span
                      className={clsx(
                        "shrink-0 text-base font-bold tabular-nums",
                        entry.amount >= 0 ? "text-teal" : "text-rose-300"
                      )}
                    >
                      {entry.amount >= 0 ? "+" : ""}
                      {entry.amount}
                    </span>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="max-h-[240px] space-y-2 overflow-y-auto">
              {profileOverview.activeCreatedQuests.length === 0 ? (
                <p className="py-6 text-center text-sm text-[color:var(--quest-muted)]">
                  No published quests yet. Use Create in the dock.
                </p>
              ) : (
                profileOverview.activeCreatedQuests.slice(0, 12).map((quest) => (
                  <button
                    key={quest.questId}
                    type="button"
                    onClick={() => {
                      setSelectedZoneId(quest.zoneId);
                      openQuest(quest.questId);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] px-3 py-3 text-left shadow-[var(--quest-sheet-shadow)] transition hover:border-[color:var(--quest-accent-muted)]"
                  >
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm font-semibold text-[color:var(--quest-text)]">
                        {quest.title}
                      </p>
                      <p className="mt-1 text-[11px] text-[color:var(--quest-muted)]">
                        {quest.requiredConfirmation}
                      </p>
                    </div>
                    <span className="shrink-0 text-lg text-[color:var(--quest-muted)]/50">›</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </PanelFrame>
    );
  }

  function renderStakingPanel() {
    if (!profileOverview) {
      return renderLockedPanel(
        "Staking",
        "Stake and yield unlock after sign-in.",
        "Create a traveler profile to unlock staking tiers and money quest rewards.",
        { embedded: true }
      );
    }

    const staking = profileOverview.staking;

    const simStake = 100;
    const simApy = 0.05;
    const grossDay = (simStake * simApy) / 365;
    const grossWeek = grossDay * 7;
    const grossMonth = (simStake * simApy) / 12;
    const toGame = (g: number) => (g * stakeYieldGamePct) / 100;
    const toYou = (g: number) => (g * (100 - stakeYieldGamePct)) / 100;

    return (
      <PanelFrame hideHeader bare className="panel-rise">
        <div className={`mb-4 ${sheetSection}`}>
          <p className={sheetLabel}>Yield split (example)</p>
          <p className="mb-2 text-xs text-[color:var(--quest-muted)]">
            If you stake <strong className="text-[color:var(--quest-text)]">${simStake}</strong> at{" "}
            <strong className="text-[color:var(--quest-text)]">{(simApy * 100).toFixed(0)}% APY</strong>, part of
            the yield can fund the game. Minimum <strong>20%</strong> of yield goes to the game pool.
          </p>
          <div className="mb-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-[color:var(--quest-muted)]">You keep</span>
            <span className="font-bold text-[color:var(--quest-accent)]">{100 - stakeYieldGamePct}%</span>
            <span className="text-[color:var(--quest-muted)]">→ Game</span>
            <span className="font-bold text-teal">{stakeYieldGamePct}%</span>
          </div>
          <input
            type="range"
            min={20}
            max={100}
            value={stakeYieldGamePct}
            onChange={(e) => setStakeYieldGamePct(Number(e.target.value))}
            className="h-2 w-full cursor-pointer accent-[color:var(--quest-accent)]"
            aria-label="Percent of yield to game pool"
          />
          <div className="mt-3 space-y-1.5 rounded-lg border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] p-2 text-[11px]">
            <div className="flex justify-between font-medium text-[color:var(--quest-muted)]">
              <span>Period</span>
              <span>To game</span>
              <span>To you</span>
            </div>
            {[
              ["Day", grossDay],
              ["Week", grossWeek],
              ["Month (~)", grossMonth]
            ].map(([label, g]) => (
              <div key={label} className="flex justify-between tabular-nums text-[color:var(--quest-text)]">
                <span>{label}</span>
                <span className="text-teal">{formatUsd(toGame(g as number))}</span>
                <span className="text-cyan">{formatUsd(toYou(g as number))}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-[color:var(--quest-muted)]">
            Gross yield before split: ~{formatUsd(grossDay)}/day · figures are illustrative; live APY below is
            3%.
          </p>
        </div>
        <p className="mb-3 text-xs text-[color:var(--quest-muted)]">
          APY 3% simulation · tier-based money quest rewards.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <StatChip label="Staked" value={formatUsd(staking.stakedUsd)} accent="teal" />
          <StatChip label="Pending Yield" value={formatUsd(staking.pendingYieldUsd)} accent="cyan" />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <StatChip label="Quest Rewards" value={formatUsd(staking.totalQuestRewardsUsd)} accent="amber" />
          <StatChip label="Withdrawn" value={formatUsd(staking.totalWithdrawnUsd)} accent="teal" />
        </div>

        <div className={`mt-4 ${sheetSection}`}>
          <p className="text-xs uppercase tracking-[0.24em] text-cyan/70">Tier</p>
          <p className="mt-2 text-sm text-[color:var(--quest-text)]">
            {staking.tier === "tier100" ? "Tier $100+" : staking.tier === "tier10" ? "Tier $10+" : "No stake"}
          </p>
          <p className="mt-2 text-xs text-[color:var(--quest-muted)]">
            APY: {(staking.apy * 100).toFixed(1)}% •{" "}
            {staking.nextTierUsd ? `Next tier unlock at ${formatUsd(staking.nextTierUsd)}` : "Max tier unlocked"}
          </p>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-[color:var(--quest-muted)]">
            Stake USD
            <input
              value={stakeAmountDraft}
              onChange={(event) => setStakeAmountDraft(event.target.value)}
              className={fieldClass}
              inputMode="decimal"
              aria-label="Stake amount USD"
            />
            <button
              type="button"
              disabled={stakingBusy}
              onClick={() => void handleStakeUsd()}
              className="quest-primary mt-2"
            >
              Confirm Stake
            </button>
          </label>

          <label className="block text-sm text-[color:var(--quest-muted)]">
            Unstake USD
            <input
              value={unstakeAmountDraft}
              onChange={(event) => setUnstakeAmountDraft(event.target.value)}
              className={fieldClass}
              inputMode="decimal"
              aria-label="Unstake amount USD"
            />
            <button
              type="button"
              disabled={stakingBusy}
              onClick={() => void handleUnstakeUsd()}
              className="quest-secondary mt-2 w-full"
            >
              Confirm Unstake
            </button>
          </label>
        </div>

        <button
          type="button"
          disabled={stakingBusy || staking.pendingYieldUsd <= 0}
          onClick={() => void handleWithdrawYield()}
          className="quest-primary mt-3"
        >
          Withdraw Yield
        </button>

        <Disclosure
          title="Reward Events"
          subtitle="Money quest payouts and withdrawn staking yield."
          defaultOpen
        >
          <div className="space-y-2">
            {(profileOverview.recentRewardEvents ?? []).length ? (
              profileOverview.recentRewardEvents.map((event) => (
                <div
                  key={event.rewardEventId}
                  className="flex items-center justify-between rounded-[18px] border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] px-3.5 py-3"
                >
                  <div>
                    <p className="text-sm text-[color:var(--quest-text)]">{event.source.replace(/_/g, " ")}</p>
                    <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
                      {formatTimestamp(event.createdAt)}
                    </p>
                  </div>
                  <p className="text-sm text-teal">+{formatUsd(event.amountUsd)}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-[color:var(--quest-muted)]">
                No money reward events yet. Complete a money quest or withdraw pending yield.
              </p>
            )}
          </div>
        </Disclosure>
      </PanelFrame>
    );
  }

  function renderMessagesPanel() {
    if (!hasActiveProfile) {
      return renderLockedPanel(
        "Chat",
        "Encrypted messages need a profile.",
        "Sign in to message other explorers.",
        { embedded: true }
      );
    }

    const resolveNickname = (addr: string) =>
      messagePeers.find((x) => x.walletAddress === addr)?.nickname ??
      nearbyChatPlayers.find((x) => x.profile.walletAddress === addr)?.profile.nickname ??
      profileOverview?.knownPlayers.find((x) => x.walletAddress === addr)?.nickname ??
      `Explorer ${addr.slice(-4)}`;

    const activeChatPeerName = resolveNickname(selectedPeer);

    const recentRows = [...messagePeers].sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );

    const threadBlock = (
      <>
        <div className={`mt-2 ${sheetSection} flex max-h-[min(42vh,340px)] flex-col`}>
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-[color:var(--quest-sheet-card-border)] pb-2">
            <p className="truncate text-base font-bold text-[color:var(--quest-text)]">
              {activeChatPeerName}
            </p>
            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[color:var(--quest-muted)]">
              E2E
            </span>
          </div>
          <div className="quest-scroll flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto py-1">
            {messageThread.length ? (
              messageThread.map((message) => {
                const incoming = message.fromAddress !== walletAddress;
                return (
                  <div
                    key={message.messageId}
                    className={clsx(
                      "max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-sm",
                      incoming
                        ? "self-start rounded-tl-md border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] text-[color:var(--quest-text)]"
                        : "self-end rounded-tr-md bg-[color:var(--quest-accent)]/25 text-[color:var(--quest-text)] ring-1 ring-[color:var(--quest-accent)]/30"
                    )}
                  >
                    <p>{decryptMessage(message.encryptedContent, message.fromAddress, message.toAddress)}</p>
                    <p className="mt-1.5 text-[10px] font-medium text-[color:var(--quest-muted)]">
                      {formatTimestamp(message.createdAt)}
                    </p>
                  </div>
                );
              })
            ) : (
              <p className="flex flex-1 items-center justify-center py-8 text-center text-sm text-[color:var(--quest-muted)]">
                No messages yet. Say hi below.
              </p>
            )}
          </div>
        </div>

        <form onSubmit={handleSendMessage} className={`mt-3 ${sheetSection}`}>
          <p className={sheetLabel}>Message</p>
          <textarea
            value={messageDraft}
            onChange={(event) => setMessageDraft(event.target.value)}
            placeholder="Type a message…"
            className={`${fieldClass} mt-0 h-24 resize-none rounded-2xl`}
          />
          <button
            type="submit"
            disabled={isSubmitting}
            className="quest-primary mt-3 w-full min-h-[48px] rounded-2xl text-base font-bold"
          >
            Send
          </button>
        </form>
      </>
    );

    if (chatSubView === "thread") {
      return (
        <PanelFrame hideHeader bare>
          <button
            type="button"
            onClick={() => setChatSubView("list")}
            className="mb-1 flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[color:var(--quest-accent)]"
          >
            ← Contacts
          </button>
          {threadBlock}
        </PanelFrame>
      );
    }

    return (
      <PanelFrame hideHeader bare>
        <div className={sheetHero}>
          <p className={sheetLabel}>Contacts</p>
          <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
            Last messaged explorers, or players within ~3 km (demo positions).
          </p>
          <div className="mt-3 flex gap-1 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] p-1">
            <button
              type="button"
              onClick={() => setChatTab("recent")}
              className={clsx(
                "min-h-[40px] flex-1 rounded-lg text-xs font-bold uppercase tracking-wider transition sm:text-sm",
                chatTab === "recent"
                  ? "bg-[color:var(--quest-accent)] text-[color:var(--quest-bg)]"
                  : "text-[color:var(--quest-muted)]"
              )}
            >
              Last contacted
            </button>
            <button
              type="button"
              onClick={() => setChatTab("nearby")}
              className={clsx(
                "min-h-[40px] flex-1 rounded-lg text-xs font-bold uppercase tracking-wider transition sm:text-sm",
                chatTab === "nearby"
                  ? "bg-[color:var(--quest-accent)] text-[color:var(--quest-bg)]"
                  : "text-[color:var(--quest-muted)]"
              )}
            >
              Players close
            </button>
          </div>
        </div>

        <div className={`mt-3 flex max-h-[min(48vh,380px)] flex-col gap-2 overflow-y-auto pr-0.5`}>
          {chatTab === "recent" ? (
            recentRows.length ? (
              recentRows.map((peer) => (
                <button
                  key={peer.walletAddress}
                  type="button"
                  onClick={() => {
                    setSelectedPeer(peer.walletAddress);
                    setChatSubView("thread");
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] px-3 py-2.5 text-left transition hover:border-[color:var(--quest-accent-muted)]"
                >
                  <img
                    src={avatarPlaceholderUrl(peer.walletAddress)}
                    alt=""
                    className="h-11 w-11 shrink-0 rounded-2xl object-cover ring-1 ring-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[color:var(--quest-text)]">{peer.nickname}</p>
                    <p className="truncate text-[10px] text-[color:var(--quest-muted)]">
                      {formatTimestamp(peer.lastMessageAt)}
                    </p>
                  </div>
                </button>
              ))
            ) : (
              <p className="py-10 text-center text-sm text-[color:var(--quest-muted)]">
                No threads yet. Try <strong className="text-[color:var(--quest-accent)]">Players close</strong> or
                message someone from your profile leaderboard.
              </p>
            )
          ) : nearbyChatPlayers.length ? (
            nearbyChatPlayers.map((entry) => {
              const d = Math.round(
                distanceMeters(simulation.playerPosition, {
                  latitude: entry.latitude,
                  longitude: entry.longitude
                })
              );
              return (
                <button
                  key={entry.profile.walletAddress}
                  type="button"
                  onClick={() => {
                    setSelectedPeer(entry.profile.walletAddress);
                    setChatSubView("thread");
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] px-3 py-2.5 text-left transition hover:border-[color:var(--quest-accent-muted)]"
                >
                  <img
                    src={avatarPlaceholderUrl(entry.profile.walletAddress)}
                    alt=""
                    className="h-11 w-11 shrink-0 rounded-2xl object-cover ring-1 ring-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[color:var(--quest-text)]">
                      {entry.profile.nickname}
                    </p>
                    <p className="text-[10px] text-[color:var(--quest-muted)]">~{d} m away · demo</p>
                  </div>
                </button>
              );
            })
          ) : (
            <p className="py-10 text-center text-sm text-[color:var(--quest-muted)]">
              No nearby profiles loaded. Check connection or open Chat again.
            </p>
          )}
        </div>
      </PanelFrame>
    );
  }

  function renderCreatePanel() {
    if (!hasActiveProfile) {
      return renderLockedPanel(
        "Create Quest",
        "Publishing is unlocked after sign-in.",
        "Create a traveler profile first, then spend 10 XP to publish a community quest for other players.",
        { embedded: true }
      );
    }

    const confirmOptions: { id: ConfirmationType; label: string; hint: string }[] = [
      { id: "AUTO", label: "Auto", hint: "Instant check-in in zone" },
      { id: "QUESTION", label: "Quiz", hint: "Answer a question" },
      { id: "SCAN_QR", label: "QR", hint: "Scan a code" },
      { id: "PHOTO", label: "Photo", hint: "Proof snapshot" }
    ];

    return (
      <PanelFrame hideHeader bare>
        <div className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-[color:var(--quest-accent)]/30 bg-gradient-to-br from-[color:var(--quest-accent)]/15 via-black/40 to-black/50 p-4">
          <div className="min-w-0">
            <h3 className="text-lg font-bold tracking-tight text-[color:var(--quest-text)]">Create quest</h3>
            <p className="mt-1 text-sm leading-snug text-[color:var(--quest-muted)]">
              Publish for other players in one zone. One-time cost from your XP.
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-center justify-center rounded-2xl bg-[color:var(--quest-accent)] px-3 py-2 text-center shadow-lg shadow-[color:var(--quest-accent)]/20">
            <span className="text-2xl font-black leading-none text-[color:var(--quest-bg)]">10</span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-[color:var(--quest-bg)]/90">XP</span>
          </div>
        </div>

        <form onSubmit={handleCreateQuest} className="space-y-4">
          <div className={sheetSection}>
            <p className={sheetLabel}>
              <span className="text-[color:var(--quest-accent)]">1</span> Where (zone or map pin)
            </p>
            <div className="mb-2 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setCreateMapPick(false);
                  setCreatePinCoords(null);
                }}
                className={clsx(
                  "min-h-[44px] flex-1 rounded-xl border px-2 text-xs font-bold transition sm:text-sm",
                  !createPinCoords
                    ? "border-[color:var(--quest-accent)] bg-[color:var(--quest-accent)]/15 text-[color:var(--quest-accent)]"
                    : "border-[color:var(--quest-sheet-card-border)] text-[color:var(--quest-muted)]"
                )}
              >
                Zone list
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMapPick(true);
                  setCreatePinCoords(null);
                  setNotice({
                    tone: "info",
                    message: "Tap the map (above the sheet) to drop your quest pin."
                  });
                }}
                className={clsx(
                  "min-h-[44px] flex-1 rounded-xl border px-2 text-xs font-bold transition sm:text-sm",
                  createPinCoords
                    ? "border-[color:var(--quest-accent)] bg-[color:var(--quest-accent)]/15 text-[color:var(--quest-accent)]"
                    : "border-[color:var(--quest-sheet-card-border)] text-[color:var(--quest-muted)]"
                )}
              >
                Map pin
              </button>
            </div>
            {createPinCoords ? (
              <p className="mb-2 rounded-xl bg-[color:var(--quest-sheet-inner-bg)] px-3 py-2 font-mono text-[11px] text-[color:var(--quest-text)]">
                Pin: {createPinCoords.latitude.toFixed(5)}, {createPinCoords.longitude.toFixed(5)}
              </p>
            ) : (
              <select
                value={createQuestForm.zoneId}
                onChange={(event) =>
                  setCreateQuestForm((current) => ({
                    ...current,
                    zoneId: event.target.value
                  }))
                }
                className={fieldCreate}
                aria-label="Quest zone"
              >
                {zones.map((zone) => (
                  <option key={zone.zoneId} value={zone.zoneId}>
                    {zone.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className={sheetSection}>
            <p className={sheetLabel}>
              <span className="text-[color:var(--quest-accent)]">2</span> Title & description
            </p>
            <input
              value={createQuestForm.title}
              onChange={(event) =>
                setCreateQuestForm((current) => ({
                  ...current,
                  title: event.target.value
                }))
              }
              placeholder="Short, catchy title"
              className={fieldCreate}
              aria-label="Quest title"
            />
            <textarea
              value={createQuestForm.description}
              onChange={(event) =>
                setCreateQuestForm((current) => ({
                  ...current,
                  description: event.target.value
                }))
              }
              placeholder="What should players do? Any hints for the spot?"
              className={`${fieldCreate} mt-3 h-28 resize-none`}
              aria-label="Quest description"
            />
          </div>

          <div className={sheetSection}>
            <p className={sheetLabel}>
              <span className="text-[color:var(--quest-accent)]">3</span> Proof type
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {confirmOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setCreateQuestForm((current) => ({
                      ...current,
                      requiredConfirmation: opt.id
                    }))
                  }
                  className={clsx(
                    "flex flex-col rounded-2xl border px-2.5 py-3 text-left transition",
                    createQuestForm.requiredConfirmation === opt.id
                      ? "border-[color:var(--quest-accent)]/50 bg-[color:var(--quest-accent)]/15 ring-1 ring-[color:var(--quest-accent)]/25"
                      : "border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] hover:border-[color:var(--quest-accent-muted)]"
                  )}
                >
                  <span className="text-sm font-bold text-[color:var(--quest-text)]">{opt.label}</span>
                  <span className="mt-1 text-[10px] leading-tight text-[color:var(--quest-muted)]">{opt.hint}</span>
                </button>
              ))}
            </div>

            {createQuestForm.requiredConfirmation === "QUESTION" ? (
              <div className="mt-3 space-y-2 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] p-3">
                <input
                  value={createQuestForm.questionPrompt}
                  onChange={(event) =>
                    setCreateQuestForm((current) => ({
                      ...current,
                      questionPrompt: event.target.value
                    }))
                  }
                  placeholder="Question for players"
                  className={`${fieldCreate} rounded-xl`}
                />
                <input
                  value={createQuestForm.answer}
                  onChange={(event) =>
                    setCreateQuestForm((current) => ({
                      ...current,
                      answer: event.target.value
                    }))
                  }
                  placeholder="Correct answer (case-sensitive)"
                  className={`${fieldCreate} mt-2 rounded-xl`}
                />
              </div>
            ) : null}

            {createQuestForm.requiredConfirmation === "SCAN_QR" ? (
              <div className="mt-3 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] p-3">
                <input
                  value={createQuestForm.token}
                  onChange={(event) =>
                    setCreateQuestForm((current) => ({
                      ...current,
                      token: event.target.value
                    }))
                  }
                  placeholder="Secret token players must enter"
                  className={`${fieldCreate} rounded-xl`}
                />
              </div>
            ) : null}

            {createQuestForm.requiredConfirmation === "PHOTO" ? (
              <div className="mt-3 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-inner-bg)] p-3">
                <input
                  value={createQuestForm.prompt}
                  onChange={(event) =>
                    setCreateQuestForm((current) => ({
                      ...current,
                      prompt: event.target.value
                    }))
                  }
                  placeholder="Instruction on the photo screen"
                  className={`${fieldCreate} rounded-xl`}
                />
              </div>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="quest-primary min-h-[52px] w-full rounded-2xl text-base font-bold shadow-[0_8px_24px_rgba(59,202,178,0.2)]"
          >
            Publish for 10 XP
          </button>
        </form>
      </PanelFrame>
    );
  }

  function renderSettingsPanel() {
    if (!profileOverview) {
      return renderLockedPanel(
        "Settings",
        "Camera, theme, and traveler settings live here.",
        "Create a traveler profile to manage an identity and switch between saved demo explorers."
      );
    }

    return (
      <PanelFrame
        title="Settings"
        subtitle="Traveler identity, camera behavior, and theme controls."
        className="panel-rise"
        onClose={closePanel}
      >
        <div className="space-y-3">
          <Disclosure title="Traveler" subtitle="Swap between seeded explorers or mint a fresh wallet" defaultOpen>
            <div className="space-y-2">
              {profileOverview.knownPlayers.map((player) => (
                <button
                  key={player.walletAddress}
                  type="button"
                  onClick={() => switchWallet(player.walletAddress, player.nickname)}
                  className={clsx(
                    "flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition",
                    walletAddress === player.walletAddress
                      ? "border-cyan/35 bg-cyan/12 text-cyan"
                      : "border-[color:var(--quest-border)] bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-text)]"
                  )}
                >
                  <img
                    src={avatarPlaceholderUrl(player.walletAddress)}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-full border border-white/10"
                  />
                  <div>
                    <p className="font-semibold">{player.nickname}</p>
                    <p className="mt-0.5 text-[10px] text-[color:var(--quest-muted)]">
                      {player.walletAddress.slice(0, 8)}…{player.walletAddress.slice(-4)}
                    </p>
                  </div>
                </button>
              ))}
              <button type="button" onClick={createFreshWallet} className="quest-secondary">
                Mint Alt Explorer
              </button>
              <button type="button" onClick={handleSignOut} className="quest-secondary">
                Sign Out
              </button>
            </div>
          </Disclosure>

          <Disclosure title="Bio" subtitle="Shown on your profile card" defaultOpen>
            <textarea
              value={settingsBioDraft}
              onChange={(e) => setSettingsBioDraft(e.target.value)}
              maxLength={280}
              rows={3}
              placeholder="Short traveler bio…"
              className={`${fieldClass} resize-none rounded-xl`}
            />
            <button
              type="button"
              disabled={profileSavingBio}
              onClick={async () => {
                setProfileSavingBio(true);
                try {
                  const next = await apiRequest<ProfileOverview>("/profile", {
                    method: "PATCH",
                    body: JSON.stringify({
                      wallet_address: walletAddress,
                      bio: settingsBioDraft
                    })
                  });
                  setProfileOverview(next);
                  setNotice({ tone: "success", message: "Bio saved." });
                } catch (err) {
                  setNotice({
                    tone: "error",
                    message: err instanceof Error ? err.message : "Could not save bio."
                  });
                } finally {
                  setProfileSavingBio(false);
                }
              }}
              className="quest-primary mt-2 w-full min-h-[44px] rounded-xl text-sm font-bold"
            >
              {profileSavingBio ? "Saving…" : "Save bio"}
            </button>
          </Disclosure>

          <Disclosure
            title="World Layer"
            subtitle="Switch content packs while keeping the same core gameplay mechanics."
          >
            <div className="space-y-2">
              {layers.map((layer) => (
                <button
                  key={layer.layerId}
                  type="button"
                  onClick={() => switchLayer(layer.layerId)}
                  className={clsx(
                    "w-full rounded-[18px] border px-3.5 py-3 text-left transition",
                    activeLayerId === layer.layerId
                      ? "border-cyan/35 bg-cyan/12 text-cyan"
                      : "border-[color:var(--quest-border)] bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-text)]"
                  )}
                >
                  <p className="font-semibold">{layer.name}</p>
                  <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
                    {layer.description}
                  </p>
                </button>
              ))}
              {layerWorldMeta ? (
                <p className="text-xs text-[color:var(--quest-muted)]">
                  {layerWorldMeta.zoneCount} zones • {layerWorldMeta.questCount} quests •{" "}
                  {layerWorldMeta.gridCellSizeMeters}m grid •{" "}
                  {layerWorldMeta.gridPreviewCount} cells loaded
                  {layerWorldMeta.focusCellCode ? (
                    <>
                      {" "}
                      • {layerWorldMeta.focusCellCode} ({layerWorldMeta.focusCellName ?? "cell"})
                    </>
                  ) : null}
                </p>
              ) : null}
              <p className="mt-2 border-t border-[color:var(--quest-border)]/30 pt-2 text-[11px] leading-relaxed text-[color:var(--quest-muted)]">
                Map empty or stale demo data? Run{" "}
                <code className="rounded bg-black/20 px-1 py-0.5 font-mono text-[10px]">npm run restart:fresh</code>{" "}
                to reset Postgres and re-seed.
              </p>
            </div>
          </Disclosure>

          <Disclosure title="Tracking & Camera" subtitle="Switch simulation/GPS and control the third-person follow cam">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {(["simulation", "gps"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => simulation.setTrackingMode(mode)}
                    className={clsx(
                      "rounded-[14px] px-4 py-2 text-xs uppercase tracking-[0.22em]",
                      simulation.trackingMode === mode
                        ? "bg-cyan/12 text-cyan"
                        : "bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)]"
                    )}
                  >
                    {mode}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2">
                {([
                  ["Follow", "follow"],
                  ["TOP", "top"]
                ] as const).map(([label, mode]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCameraMode(mode)}
                    className={clsx(
                      "rounded-[14px] px-4 py-2 text-xs uppercase tracking-[0.22em]",
                      cameraMode === mode
                        ? "bg-teal/12 text-teal"
                        : "bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)]"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </Disclosure>

          <Disclosure title="Theme" subtitle="Swap between the green-blue light and dark map skins">
            <div className="flex gap-2">
              {([
                ["dark", "Night"],
                ["light", "Day"]
              ] as const).map(([theme, label]) => (
                <button
                  key={theme}
                  type="button"
                  onClick={() => setThemeMode(theme)}
                  className={clsx(
                    "rounded-[14px] px-4 py-2 text-xs uppercase tracking-[0.22em]",
                    themeMode === theme
                      ? "bg-cyan/12 text-cyan"
                      : "bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)]"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Disclosure>
        </div>
      </PanelFrame>
    );
  }

  function renderPanelContent() {
    switch (activePanel) {
      case "map":
        return null;
      case "zone":
        return renderZonePanel();
      case "explore":
        return renderExplorePanel();
      case "quest":
        return null;
      case "staking":
        return renderStakingPanel();
      case "profile":
        return renderProfilePanel();
      case "messages":
        return renderMessagesPanel();
      case "create":
        return renderCreatePanel();
      case "settings":
        return renderSettingsPanel();
      default:
        return null;
    }
  }

  const fullscreenSectionOpen =
    panelOpen &&
    (activePanel === "zone" ||
      activePanel === "explore" ||
      activePanel === "profile" ||
      activePanel === "staking" ||
      activePanel === "create" ||
      activePanel === "messages");

  const fullscreenSectionTitle =
    activePanel === "zone"
      ? selectedZone?.name ?? "Zone"
      : activePanel === "explore"
        ? zoneOpenedFromExplore && selectedZone
          ? selectedZone.name
          : "Explore"
        : activePanel === "profile"
          ? "My Profile"
          : activePanel === "staking"
            ? "Stake"
            : activePanel === "create"
              ? "Create quest"
              : activePanel === "messages"
                ? "Chat"
                : "";

  const fullscreenOnBack =
    activePanel === "explore" && zoneOpenedFromExplore && selectedZone
      ? backFromExploreZoneDetail
      : undefined;

  return (
    <main id="quest-main-content" className="quest-shell relative min-h-screen overflow-hidden bg-[color:var(--quest-app-bg)]">
      <a href="#quest-main-content" className="quest-skip-link">
        Skip to map
      </a>
      <QuestMap
        zones={zones}
        standaloneQuests={standaloneQuests}
        zoneGeometries={zoneGeometries}
        nearbyPlayers={mockNearbyPlayers}
        selectedZoneId={selectedZoneId}
        playerPosition={simulation.playerPosition}
        cameraMode={cameraMode}
        theme={themeMode}
        playerLayerId={activeLayerId}
        playerAvatarUrl={activeLayer?.avatarImageUrls?.[0] ?? null}
        onPlayerMove={simulation.moveTo}
        onSelectZone={openZone}
        onSelectQuestPin={(questId, zoneId) => {
          startUiTransition(() => {
            setSelectedQuestId(questId);
            setSelectedZoneId(zoneId);
            setActivePanel("quest");
            setPanelOpen(true);
          });
        }}
        createMapPickMode={activePanel === "create" && createMapPick && panelOpen}
        onCreateMapPick={(pos) => {
          setCreatePinCoords(pos);
          setCreateMapPick(false);
          setNotice({ tone: "info", message: "Map pin set — submit the form to publish at this spot." });
        }}
        onResetView={() => setResetViewTrigger((t) => t + 1)}
        resetViewTrigger={resetViewTrigger}
      />

      <div
        className={clsx(
          "quest-map-vignette pointer-events-none absolute inset-0",
          activeLayerId === "ghost" && "quest-map-vignette--ghost"
        )}
      />

      {!fullscreenSectionOpen ? (
      <div className="pointer-events-none fixed left-0 right-0 top-0 z-20 px-2 pt-[calc(env(safe-area-inset-top)+0.4rem)] pb-1 sm:px-3">
        <div className="quest-top-chrome pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl bg-[color:var(--quest-surface-strong)]/90 px-2 py-2 shadow-sm backdrop-blur-md sm:gap-3 sm:px-3">
          <div className="relative shrink-0" ref={layerPickerRef}>
            <button
              type="button"
              onClick={() => setLayerPickerOpen((o) => !o)}
              className="flex max-w-[140px] items-center gap-2 rounded-xl px-1 py-1 text-left sm:max-w-[180px]"
              aria-expanded={layerPickerOpen}
              aria-haspopup="listbox"
            >
              <img
                src={activeLayer?.avatarImageUrls?.[0] ?? avatarPlaceholderUrl(activeLayerId)}
                alt=""
                className="h-9 w-9 shrink-0 rounded-full border border-white/10 object-cover"
              />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[color:var(--quest-text)]">
                {activeLayer?.name ?? "Layer"}
              </span>
              <svg className="h-4 w-4 shrink-0 text-[color:var(--quest-muted)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {layerPickerOpen && layers.length ? (
              <ul
                className="absolute left-0 top-full z-50 mt-1 max-h-48 min-w-[200px] overflow-y-auto rounded-xl border border-[color:var(--quest-border)] bg-[color:var(--quest-app-bg)] py-1 shadow-lg"
                role="listbox"
              >
                {layers.map((layer) => (
                  <li key={layer.layerId}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={layer.layerId === activeLayerId}
                      onClick={() => {
                        switchLayer(layer.layerId);
                        setLayerPickerOpen(false);
                      }}
                      className={clsx(
                        "flex w-full items-center gap-2 px-3 py-2 text-left text-sm",
                        layer.layerId === activeLayerId
                          ? "bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]"
                          : "text-[color:var(--quest-text)] hover:bg-white/5"
                      )}
                    >
                      <img
                        src={layer.avatarImageUrls?.[0] ?? avatarPlaceholderUrl(layer.layerId)}
                        alt=""
                        className="h-7 w-7 rounded-full object-cover"
                      />
                      {layer.name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search zones, quests, users…"
            className="quest-top-chrome-search min-w-0 flex-1 rounded-xl border-0 bg-[color:var(--quest-panel-muted)]/50 px-3 py-2 text-sm text-[color:var(--quest-text)] placeholder:text-[color:var(--quest-muted)] focus:outline-none focus:ring-2 focus:ring-[color:var(--quest-accent)]/40"
            aria-label="Search"
          />

          <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-1 sm:gap-2">
            <div className="relative" ref={cameraFlyoutRef}>
              <button
                type="button"
                onClick={() => setCameraFlyoutOpen((o) => !o)}
                className={clsx(
                  "flex h-10 w-10 items-center justify-center rounded-xl transition sm:h-11 sm:w-11",
                  cameraFlyoutOpen ? "bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-accent)]" : "hover:bg-white/5"
                )}
                aria-label="Camera view"
                aria-expanded={cameraFlyoutOpen}
              >
                <CameraIcon className="h-5 w-5" />
              </button>
              {cameraFlyoutOpen ? (
                <div className="absolute right-0 top-full z-50 mt-1 w-52 rounded-xl border border-[color:var(--quest-border)] bg-[color:var(--quest-app-bg)] py-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setCameraMode("follow");
                      setCameraFlyoutOpen(false);
                    }}
                    className={clsx(
                      "flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm",
                      cameraMode === "follow" && "bg-[color:var(--quest-accent-muted)]/50"
                    )}
                  >
                    <CameraIcon className="h-4 w-4 shrink-0" />
                    <span>Follow (2.5D)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCameraMode("top");
                      setCameraFlyoutOpen(false);
                    }}
                    className={clsx(
                      "flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm",
                      cameraMode === "top" && "bg-[color:var(--quest-accent-muted)]/50"
                    )}
                  >
                    <GridIcon className="h-4 w-4 shrink-0" />
                    <span>Bird view (2D)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetViewTrigger((t) => t + 1);
                      setCameraFlyoutOpen(false);
                    }}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-white/5"
                  >
                    <ResetViewIcon className="h-4 w-4 shrink-0" />
                    <span>Reset view</span>
                  </button>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => setThemeMode((current) => (current === "dark" ? "light" : "dark"))}
              className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/5 sm:h-11 sm:w-11"
              aria-label="Toggle theme"
            >
              {themeMode === "dark" ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
            </button>
            <button
              type="button"
              onClick={() => showPanel("settings", { open: true })}
              className={clsx(
                "flex h-10 w-10 items-center justify-center rounded-xl hover:bg-white/5 sm:h-11 sm:w-11",
                activePanel === "settings" && panelOpen && "bg-[color:var(--quest-accent-muted)]/40"
              )}
              aria-label="Settings"
            >
              <SettingsIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
      ) : null}

      {fullscreenSectionOpen ? (
        <div className="pointer-events-auto fixed inset-0 z-[42]">
          <FullscreenSheet
            title={fullscreenSectionTitle}
            onClose={closePanel}
            onBack={fullscreenOnBack}
            backLabel="Back to list"
          >
            {renderPanelContent()}
          </FullscreenSheet>
        </div>
      ) : null}

      <div className="relative z-10 min-h-screen pointer-events-none pt-[calc(env(safe-area-inset-top)+5rem)]">
        <div className="pointer-events-none flex min-h-screen flex-col">
          {notice ? (
            <div className="pointer-events-none fixed inset-x-3 top-3 z-40 flex justify-center sm:inset-x-6 sm:top-5">
              <div
                className={clsx(
                  "pointer-events-auto w-full max-w-[640px] rounded-[14px] border px-4 py-3 text-sm panel-rise backdrop-blur-xl",
                  notice.tone === "success"
                    ? "border-[color:var(--quest-accent)]/40 bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-text)]"
                    : notice.tone === "error"
                      ? "border-rose-400/30 bg-rose-950/50 text-rose-200"
                      : "border-[color:var(--quest-accent)]/30 bg-[color:var(--quest-accent-muted)] text-[color:var(--quest-text)]"
                )}
              >
                {notice.message}
              </div>
            </div>
          ) : null}

          {panelOpen && !fullscreenSectionOpen ? (
            <>
              <button
                type="button"
                aria-label="Back to map"
                className="fixed inset-0 z-[18] hidden bg-black/25 lg:block"
                onClick={closePanel}
              />
              <div className="lg:hidden">
                <BottomSheet
                  isOpen={panelOpen}
                  onClose={closePanel}
                  fillAboveDock
                  className="px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]"
                >
                  {renderPanelContent()}
                </BottomSheet>
              </div>
              <div
                className={clsx(
                  "pointer-events-auto fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+100px)] z-[22] hidden transition duration-300 lg:block",
                  activePanel === "map"
                    ? "lg:inset-auto lg:left-6 lg:top-[112px] lg:bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:w-[360px]"
                    : "lg:inset-auto lg:right-6 lg:top-[112px] lg:bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:w-[380px]",
                  "translate-y-0 opacity-100 lg:translate-x-0"
                )}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex h-full max-h-full min-h-0 flex-col">
                  <div className="quest-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
                    {renderPanelContent()}
                  </div>
                </div>
              </div>
            </>
          ) : null}

          {sessionReady && !hasActiveProfile && !loginDismissed ? (
            <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center p-4">
              <button
                type="button"
                aria-label="Explore without signing in"
                onClick={() => setLoginDismissed(true)}
                className="absolute inset-0 bg-black/40 backdrop-blur-sm"
              />
              <section className="quest-glass-strong relative z-10 w-full max-w-md rounded-3xl px-6 py-6 shadow-glow">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="quest-kicker">Traveler Login</p>
                    <h2 className="mt-2 text-lg font-semibold text-[color:var(--quest-text)] sm:text-xl">
                      Create a profile to unlock XP & quests
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLoginDismissed(true)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[color:var(--quest-border)] bg-white/5 text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)]"
                    aria-label="Explore without signing in"
                  >
                    <span className="sr-only">Close</span>
                    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>
                <p className="mt-2 text-sm leading-6 text-[color:var(--quest-muted)]">
                  You can explore the map without an account. Create a profile when you want to earn XP, chat, and publish quests.
                </p>

                <form onSubmit={handleProfileCreate} className="mt-4 space-y-3">
                  <label className="block text-sm text-[color:var(--quest-muted)]">
                    Traveler name
                    <input
                      value={loginNickname}
                      onChange={(event) => {
                        setLoginNickname(event.target.value);
                        setAuthError(null);
                      }}
                      placeholder="Lena Drift"
                      className={fieldClass}
                    />
                  </label>

                  {authError ? (
                    <p className="rounded-2xl border border-rose-300/20 bg-rose-300/10 px-3 py-2 text-sm text-rose-200">
                      {authError}
                    </p>
                  ) : null}

                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={() => setLoginDismissed(true)}
                      className="quest-secondary flex-1 rounded-2xl py-3"
                    >
                      Explore without account
                    </button>
                    <button type="submit" disabled={isAuthenticating} className="quest-primary flex-1 rounded-2xl py-3">
                      {isAuthenticating ? "Creating…" : "Create profile"}
                    </button>
                  </div>
                </form>

                <p className="mt-3 text-xs text-[color:var(--quest-muted)]">
                  Tap &quot;Explore without account&quot; to browse the map. Create a profile anytime to unlock quests and chat.
                </p>
              </section>
            </div>
          ) : null}

        </div>
      </div>

      {selectedQuestId ? (
        <div
          className="pointer-events-auto fixed inset-0 z-[56] flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quest detail"
        >
          <button
            type="button"
            aria-label="Close quest"
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={closeQuestModal}
          />
          <div className="relative z-[57] mb-[calc(4.5rem+env(safe-area-inset-bottom))] flex max-h-[min(85vh,820px)] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-[color:var(--quest-app-bg)] shadow-2xl sm:mb-0 sm:max-h-[90vh] sm:rounded-2xl">
            <div className="flex shrink-0 items-center justify-end border-b border-[color:var(--quest-border)]/50 px-2 py-2">
              <button
                type="button"
                onClick={closeQuestModal}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[color:var(--quest-muted)] hover:bg-white/10 hover:text-[color:var(--quest-text)]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="quest-scroll max-h-[70vh] min-h-0 flex-1 overflow-y-auto overscroll-contain sm:max-h-[80vh]">
              {!questDetails?.quest ? (
                <p className="p-6 text-center text-sm text-[color:var(--quest-muted)]">Loading quest…</p>
              ) : (
                <QuestDetailView
                  quest={questDetails.quest}
                  zone={questDetails.zone}
                  reviews={
                    zoneDetails?.reviews.filter((r) => r.questId === questDetails.quest.questId) ?? []
                  }
                  onComplete={() => void handleQuestCompletion()}
                  isCompleting={isSubmitting}
                  canComplete={
                    hasActiveProfile &&
                    !questDetails.quest.completedByUser &&
                    questDetails.quest.questId !== lastCompletedQuestId
                  }
                  questionAnswer={questionAnswer}
                  onQuestionAnswerChange={setQuestionAnswer}
                  scanToken={scanToken}
                  onScanTokenChange={setScanToken}
                  photoReference={photoReference}
                  onPhotoReferenceChange={setPhotoReference}
                  className="pb-6"
                />
              )}
            </div>
          </div>
        </div>
      ) : null}

      <footer className="pointer-events-none fixed bottom-0 left-0 right-0 z-[50] flex justify-center pb-[env(safe-area-inset-bottom)] pt-2">
        <nav className="quest-dock pointer-events-auto">
          {primaryDock.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeDockPanel;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleDockSelect(item.id)}
                className={clsx("quest-tab", active && "quest-tab-active")}
                aria-label={item.label}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="max-w-[4.5rem] truncate text-[9px] sm:max-w-none sm:text-[10px]">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </footer>
    </main>
  );
}
