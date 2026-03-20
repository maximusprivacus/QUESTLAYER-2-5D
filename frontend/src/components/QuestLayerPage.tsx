import clsx from "clsx";
import { useRouter } from "next/router";
import {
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
  EncounterDetails,
  EncounterSummary,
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
import type {
  PlaceReadSummaryDTO,
  QuestReadSummaryDTO,
  VisibilityEncounterSummaryDTO,
  ZoneReadSummaryDTO
} from "../../../shared/dto";
import { useSimulationController } from "../hooks/useSimulationController";
import { useMockNearbyPlayers } from "../hooks/useMockNearbyPlayers";
import {
  adaptV2EncounterSummary,
  adaptV2QuestSummaryToLegacyQuest,
  mergeLegacyZoneWithV2Summary
} from "../game/v2ContentAdapters";
import { useSelectionState } from "../runtime/useSelectionState";
import { useDetailSurfaceState } from "../runtime/useDetailSurfaceState";
import { useEntityDetailState } from "../runtime/useEntityDetailState";
import { useEncounterInteractionState } from "../runtime/useEncounterInteractionState";
import { useV2RuntimeBridge } from "../runtime/useV2RuntimeBridge";
import {
  fetchV2PlaceList,
  fetchV2QuestList,
  fetchV2ZoneList,
} from "../runtime/v2ContentApi";
import { EncounterDetailView } from "./EncounterDetailView";
import { GhostLayerHub } from "../layers/ghost/GhostLayerHub";
import { GhostPoiSheet } from "../layers/ghost/components/GhostPoiSheet";
import { GhostProfileSummaryCard } from "../layers/ghost/components/GhostProfileSummaryCard";
import { GhostQuestInlineSummary } from "../layers/ghost/components/GhostQuestInlineSummary";
import { GHOST_FEATURE_FLAGS } from "../layers/ghost/featureFlags";
import { useGhostLayerState } from "../layers/ghost/useGhostLayerState";
import { getLayerExtension, isGhostLayer } from "../layers/registry";
import { QuestMap } from "../map/QuestMap";
import type { QuestLayerTheme } from "../map/mapStyle";
import { apiRequest } from "../utils/api";
import { avatarPlaceholderUrl, questThumbPlaceholderUrl, zoneCoverPlaceholderUrl } from "../utils/placeholders";
import { distanceMeters, pointInRing, parsePolygonRing } from "../utils/geo";
import { decryptMessage, encryptMessage } from "../utils/messageCrypto";
import { generateWalletAddress } from "../utils/wallet";
import { BottomSheet } from "./BottomSheet";
import { PanelFrame } from "./PanelFrame";
import { QuestDetailView } from "./QuestDetailView";
import { StatChip } from "./StatChip";
import {
  buildGhostQuestInputSignature,
  buildGhostZoneInputSignature,
  buildQuestMapExtensions,
  filterSelectableLayers,
  sanitizeSelectableLayerId
} from "./questLayerGuards";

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
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
    </svg>
  );
}

function MessageIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2Z" />
    </svg>
  );
}

function CreateIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2Z" />
    </svg>
  );
}

function StakeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2Zm1.41 16.09V20h-2.67v-1.93c-1.76-.38-3.16-1.82-3.27-3.65h2.96c.1.95.82 1.74 2.12 1.74 1.37 0 2.1-.68 2.1-1.64 0-1.01-.54-1.62-2.24-2.03-2.35-.57-3.96-1.54-3.96-3.79 0-1.89 1.39-3.19 3.29-3.59V4h2.67v1.96c1.92.46 2.88 1.91 2.96 3.61h-2.99c-.05-.99-.57-1.69-1.8-1.69-1.17 0-1.86.57-1.86 1.47 0 .99.77 1.36 2.6 1.83 1.84.47 3.61 1.26 3.61 4 0 2-1.5 3.58-3.52 3.91Z" />
    </svg>
  );
}

function ProfileIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 12c2.67 0 8 1.34 8 4v2H4v-2c0-2.66 5.33-4 8-4Zm0-2a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
    </svg>
  );
}

function SettingsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94L14.4 2.8a.49.49 0 0 0-.49-.4h-3.82a.49.49 0 0 0-.49.4l-.36 2.52c-.59.23-1.13.54-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.7 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.65-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.43.34.69.22l2.39-.96c.5.4 1.05.73 1.63.94l.36 2.52c.05.24.25.4.49.4h3.82c.24 0 .44-.16.49-.4l.36-2.52c.59-.23 1.13-.54 1.63-.94l2.39.96c.26.12.55.02.69-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z" />
    </svg>
  );
}

function CameraIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M20 5h-3.17L15 3H9L7.17 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm-8 13a5 5 0 1 1 0-10 5 5 0 0 1 0 10Z" />
    </svg>
  );
}

function GridIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
    </svg>
  );
}

function SunIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M6.76 4.84 5.35 3.43 3.93 4.84l1.41 1.41 1.42-1.41ZM1 13h3v-2H1v2Zm10 9h2v-3h-2v3Zm8.66-15.75 1.41-1.41-1.41-1.41-1.41 1.41 1.41 1.41ZM17.24 19.16l1.41 1.41 1.41-1.41-1.41-1.41-1.41 1.41ZM20 13h3v-2h-3v2ZM11 2v3h2V2h-2Zm-7.07 15.75-1.41 1.41 1.41 1.41 1.41-1.41-1.41-1.41ZM12 6a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z" />
    </svg>
  );
}

function ResetViewIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Zm0 9.5A2.5 2.5 0 1 1 14.5 9 2.5 2.5 0 0 1 12 11.5Z" />
    </svg>
  );
}

function MoonIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M9.37 5.51A7 7 0 0 0 18.49 14.63 9 9 0 1 1 9.37 5.51Z" />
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
  const [activeLayerId, setActiveLayerId] = useState("core");
  const [layers, setLayers] = useState<LayerDefinition[]>([]);
  const [zones, setZones] = useState<ZoneSummary[]>([]);
  const [v2ZoneSummaries, setV2ZoneSummaries] = useState<ZoneReadSummaryDTO[]>([]);
  const [v2QuestSummaries, setV2QuestSummaries] = useState<QuestReadSummaryDTO[]>([]);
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
  const [placeSummaries, setPlaceSummaries] = useState<PlaceReadSummaryDTO[]>([]);
  const [profileOverview, setProfileOverview] = useState<ProfileOverview | null>(null);
  const [messageThread, setMessageThread] = useState<MessageRecord[]>([]);
  const [messageDraft, setMessageDraft] = useState("");
  const [selectedPeer, setSelectedPeer] = useState(DEMO_PLAYERS[1].walletAddress);
  const [selectedMapPlayerId, setSelectedMapPlayerId] = useState<string | null>(null);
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
  const [chatRecentExpanded, setChatRecentExpanded] = useState(false);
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
  const [zoneListView, setZoneListView] = useState<"list" | "cards">("list");
  const [cameraFlyoutOpen, setCameraFlyoutOpen] = useState(false);
  const [layerPickerOpen, setLayerPickerOpen] = useState(false);
  const [zoneLayersOpen, setZoneLayersOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const layerPickerRef = useRef<HTMLDivElement>(null);
  const cameraFlyoutRef = useRef<HTMLDivElement>(null);
  const zoneLayersRef = useRef<HTMLDivElement>(null);
  const [visibleZoneSizes, setVisibleZoneSizes] = useState<Array<"S" | "M" | "L" | "XL">>([
    "S",
    "M",
    "L",
    "XL"
  ]);
  const [maxVisibleZoneDistance, setMaxVisibleZoneDistance] = useState<2000 | 5000 | 12000>(12000);
  const [showInactiveZones, setShowInactiveZones] = useState(true);
  const [showPermanentZones, setShowPermanentZones] = useState(true);
  const [showTemporaryZones, setShowTemporaryZones] = useState(true);
  const [questPanelTab, setQuestPanelTab] = useState<"active" | "completed">("active");
  const [zoneFilter, setZoneFilter] = useState<"all" | "reachable" | "money" | "events">("all");
  const [zoneSort, setZoneSort] = useState<"distance" | "name" | "quests" | "xp">("distance");
  const [questFilter, setQuestFilter] = useState<"all" | "money" | "standard" | "pins">("all");
  const [questSort, setQuestSort] = useState<"distance" | "xp" | "newest" | "title">("distance");
  const [exploreSortFlyout, setExploreSortFlyout] = useState<"zone" | "quest" | null>(null);
  const [resetViewTrigger, setResetViewTrigger] = useState(0);
  const [showRuntimeDebug, setShowRuntimeDebug] = useState(false);
  const [, startUiTransition] = useTransition();
  const router = useRouter();
  const selection = useSelectionState();
  const {
    selectedZoneId,
    selectedQuestId,
    selectedEncounterId,
    zoneOpenedFromExplore
  } = selection;

  const simulation = useSimulationController(PLZEN_CENTER);
  const deferredPlayerPosition = useDeferredValue(simulation.playerPosition);
  const [worldSyncPosition, setWorldSyncPosition] = useState(simulation.playerPosition);
  const lastWorldSyncRef = useRef({
    position: simulation.playerPosition,
    at: Date.now()
  });

  const v2Runtime = useV2RuntimeBridge({
    layerId: activeLayerId,
    playerPosition: simulation.playerPosition,
    walletAddress: walletAddress || undefined,
    enabled: sessionReady,
  });
  const lastRuntimeNoticeRef = useRef<string | null>(null);

  useEffect(() => {
    setActivePanel(defaultPanel);
    setPanelOpen(defaultPanel !== "map");
  }, [defaultPanel]);

  useEffect(() => {
    const evalId = v2Runtime.lastEvaluation?.meta.evalId ?? null;
    const message =
      v2Runtime.lastEvaluation?.uiHints.toastMessage ??
      v2Runtime.lastEvaluation?.events.events[0]?.message ??
      null;
    if (!evalId || !message || lastRuntimeNoticeRef.current === evalId) {
      return;
    }
    lastRuntimeNoticeRef.current = evalId;
    setNotice({
      tone: "info",
      message
    });
  }, [v2Runtime.lastEvaluation]);

  useEffect(() => {
    if (!v2Runtime.error) {
      return;
    }
    setNotice({
      tone: "error",
      message: v2Runtime.error
    });
  }, [v2Runtime.error]);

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
      setActiveLayerId(
        sanitizeSelectableLayerId(storedLayerId, GHOST_FEATURE_FLAGS.enableGhostLayer)
      );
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
    document.documentElement.dataset.questLayer =
      GHOST_FEATURE_FLAGS.enableGhostLayerTheme
        ? getLayerExtension(activeLayerId)?.rootThemeKey ?? "core"
        : "core";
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

    const sanitizedLayerId = sanitizeSelectableLayerId(
      activeLayerId,
      GHOST_FEATURE_FLAGS.enableGhostLayer
    );
    if (sanitizedLayerId !== activeLayerId) {
      setActiveLayerId(sanitizedLayerId);
      return;
    }

    const selectableLayers = filterSelectableLayers(
      layers,
      GHOST_FEATURE_FLAGS.enableGhostLayer
    );
    if (!selectableLayers.some((layer) => layer.layerId === activeLayerId)) {
      setActiveLayerId(selectableLayers[0]?.layerId ?? "core");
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
    if (!sessionReady) {
      return;
    }

    const controller = new AbortController();

    async function run() {
      try {
        const [zoneResponse, placeResponse] = await Promise.all([
          fetchV2ZoneList({
            walletAddress: hasActiveProfile ? walletAddress : undefined,
            layerId: activeLayerId,
            lat: worldSyncPosition.latitude,
            lng: worldSyncPosition.longitude,
            limit: 120,
            signal: controller.signal
          }),
          fetchV2PlaceList({
            lat: worldSyncPosition.latitude,
            lng: worldSyncPosition.longitude,
            limit: 120,
            signal: controller.signal
          })
        ]);
        setV2ZoneSummaries(zoneResponse.zones ?? []);
        setPlaceSummaries(placeResponse.places ?? []);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        setV2ZoneSummaries([]);
        setPlaceSummaries([]);
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    sessionReady,
    activeLayerId,
    walletAddress,
    hasActiveProfile,
    worldSyncPosition.latitude,
    worldSyncPosition.longitude,
    refreshIndex
  ]);

  useEffect(() => {
    if (!sessionReady) {
      return;
    }

    const controller = new AbortController();

    async function run() {
      try {
        const response = await fetchV2QuestList({
          walletAddress: hasActiveProfile ? walletAddress : undefined,
          layerId: activeLayerId,
          lat: worldSyncPosition.latitude,
          lng: worldSyncPosition.longitude,
          signal: controller.signal
        });
        setV2QuestSummaries(response.quests ?? []);
      } catch (error) {
        if (isAbortError(error)) {
          return;
        }
        setV2QuestSummaries([]);
      }
    }

    void run();

    return () => {
      controller.abort();
    };
  }, [
    sessionReady,
    activeLayerId,
    walletAddress,
    hasActiveProfile,
    worldSyncPosition.latitude,
    worldSyncPosition.longitude,
    refreshIndex
  ]);

  const {
    zoneDetails,
    selectedPlaceDetail,
    questDetails,
    zoneEncounterSummaries,
    encounterDetails,
    setEncounterDetails
  } = useEntityDetailState({
    selection,
    activeLayerId,
    walletAddress,
    hasActiveProfile,
    playerPosition: simulation.playerPosition,
    refreshIndex,
    zones,
    standaloneQuests,
    v2ZoneSummaries,
    v2QuestSummaries,
    placeSummaries,
    onError: (message) =>
      setNotice({
        tone: "error",
        message
      })
  });

  const standaloneQuestIds = useMemo(
    () => new Set(standaloneQuests.map((q) => q.questId)),
    [standaloneQuests]
  );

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
  const selectableLayers = useMemo(
    () => filterSelectableLayers(layers, GHOST_FEATURE_FLAGS.enableGhostLayer),
    [layers]
  );
  const ghostQuestInputSignature = useMemo(
    () => buildGhostQuestInputSignature(allQuestsInLayer),
    [allQuestsInLayer]
  );
  const ghostZoneInputSignature = useMemo(
    () => buildGhostZoneInputSignature(zones),
    [zones]
  );
  const ghostStableCoreQuests = useMemo(
    () => allQuestsInLayer,
    [ghostQuestInputSignature]
  );
  const ghostStableCoreZones = useMemo(
    () => zones,
    [ghostZoneInputSignature]
  );

  const geometryByZone = useMemo(
    () => new Map(zoneGeometries.map((g) => [g.zoneId, g])),
    [zoneGeometries]
  );
  const v2ZoneSummaryById = useMemo(
    () => new Map(v2ZoneSummaries.map((zone) => [zone.zoneId, zone])),
    [v2ZoneSummaries]
  );
  const placeSummaryById = useMemo(
    () => new Map(placeSummaries.map((place) => [place.placeId, place])),
    [placeSummaries]
  );
  const legacyQuestById = useMemo(() => {
    const map = new Map<string, QuestSummary>();
    zones.forEach((zone) => {
      zone.quests.forEach((quest) => {
        if (!map.has(quest.questId)) {
          map.set(quest.questId, quest);
        }
      });
    });
    standaloneQuests.forEach((quest) => {
      if (!map.has(quest.questId)) {
        map.set(quest.questId, quest);
      }
    });
    return map;
  }, [standaloneQuests, zones]);

  const zonesEnriched = useMemo(() => {
    const pos = simulation.playerPosition;
    return zones.map((zone) => {
      const geometry = geometryByZone.get(zone.zoneId);
      const ring =
        geometry?.geometryKind === "polygon" && geometry?.polygonJson
          ? parsePolygonRing(geometry.polygonJson)
          : null;
      const inside = ring
        ? pointInRing(pos.longitude, pos.latitude, ring)
        : (zone.distanceMeters ?? distanceMeters(pos, { latitude: zone.latitude, longitude: zone.longitude })) <=
          zone.radius;
      if (inside) {
        return { ...zone, status: "inside" as const };
      }
      return zone;
    });
  }, [zones, geometryByZone, simulation.playerPosition.latitude, simulation.playerPosition.longitude]);
  const exploreZones = useMemo(
    () =>
      zonesEnriched.map((zone) => {
        const v2Zone = v2ZoneSummaryById.get(zone.zoneId) ?? null;
        const placeSummary = v2Zone?.placeRef
          ? placeSummaryById.get(v2Zone.placeRef.entityId) ?? null
          : null;
        return mergeLegacyZoneWithV2Summary(zone, v2Zone, placeSummary);
      }),
    [zonesEnriched, v2ZoneSummaryById, placeSummaryById]
  );
  const exploreQuestList = useMemo(() => {
    if (v2QuestSummaries.length === 0) {
      return Array.from(legacyQuestById.values());
    }

    return v2QuestSummaries.map((quest) =>
      adaptV2QuestSummaryToLegacyQuest(
        quest,
        legacyQuestById.get(quest.questId) ?? null,
        quest.placeRef ? placeSummaryById.get(quest.placeRef.entityId) ?? null : null
      )
    );
  }, [legacyQuestById, placeSummaryById, v2QuestSummaries]);

  const ghostState = useGhostLayerState({
    activeLayerId,
    walletAddress,
    nickname: profileOverview?.profile.nickname ?? null,
    playerPosition: simulation.playerPosition,
    coreQuests: ghostStableCoreQuests,
    coreZones: ghostStableCoreZones
  });
  const ghostCompatibilityByQuestId = ghostState.questCompatibilityByQuestId;
  const selectedGhostPoi = ghostState.overlay.selectedPoi;
  const selectedGhostPoiInteraction =
    selectedGhostPoi?.ritualNodeId != null
      ? ghostState.getRitualInteraction(selectedGhostPoi.ritualNodeId)
      : null;
  const mapExtensions = useMemo(
    () => [
      ...buildQuestMapExtensions({
        ghostLayerActive: ghostState.isGhostLayerActive,
        ghostMapOverlaysEnabled: GHOST_FEATURE_FLAGS.enableGhostMapOverlays,
        overlay: ghostState.overlay,
        onSelectPoi: ghostState.setSelectedPoiId
      }),
      v2Runtime.cellOverlay,
    ],
    [
      ghostState.isGhostLayerActive,
      ghostState.overlay,
      ghostState.setSelectedPoiId,
      v2Runtime.cellOverlay
    ]
  );

  const selectedZone =
    zoneDetails ?? exploreZones.find((zone) => zone.zoneId === selectedZoneId) ?? null;
  const selectedZoneEncounters = useMemo<EncounterSummary[]>(() => {
    if (zoneEncounterSummaries.length > 0) {
      return zoneEncounterSummaries;
    }
    return (selectedZone?.linkedEncounters ?? []).map((encounter: VisibilityEncounterSummaryDTO) =>
      adaptV2EncounterSummary(encounter)
    );
  }, [selectedZone, zoneEncounterSummaries]);
  const currentQuest =
    questDetails?.quest ??
    exploreQuestList.find((quest: QuestSummary) => quest.questId === selectedQuestId) ??
    selectedZone?.quests.find((quest: QuestSummary) => quest.questId === selectedQuestId) ??
    null;
  const currentEncounter =
    encounterDetails ??
    (selectedEncounterId
      ? (() => {
          const summary =
            selectedZoneEncounters.find(
              (encounter: EncounterSummary) => encounter.encounterId === selectedEncounterId
            ) ?? null;
          return summary
            ? {
                ...summary,
                activeEngagement: null,
                activePrompt: null,
                latestOutcome: null,
                spawnedAt: null
              }
            : null;
        })()
      : null);
  const encounterInteraction = useEncounterInteractionState({
    encounter: currentEncounter,
    walletAddress,
    activeLayerId,
    playerPosition: simulation.playerPosition,
    requireActiveProfile,
    onEncounterUpdate: setEncounterDetails,
    onNotice: setNotice,
    onRefresh: () => setRefreshIndex((current) => current + 1)
  });
  const activeLayer = selectableLayers.find((layer) => layer.layerId === activeLayerId) ?? null;
  const activeLayerExtension = getLayerExtension(activeLayerId);
  const nearestZones = exploreZones.slice(0, 5);

  const zonePanelList = useMemo(() => {
    let list = exploreZones.length ? [...exploreZones] : [];
    if (zoneFilter === "reachable") {
      list = list.filter(
        (z) =>
          z.status === "inside" ||
          z.status === "nearby" ||
          (z.distanceMeters != null && z.distanceMeters <= 2000)
      );
    } else if (zoneFilter === "money") {
      list = list.filter((z: ZoneSummary) =>
        z.quests.some((q: QuestSummary) => q.questCategory === "money")
      );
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
            b.quests.reduce((s: number, q: QuestSummary) => s + q.xpReward, 0) -
            a.quests.reduce((s: number, q: QuestSummary) => s + q.xpReward, 0)
        );
        break;
      default:
        break;
    }
    return list;
  }, [exploreZones, zoneFilter, zoneSort]);

  const questZoneDistance = useMemo(() => {
    const m = new Map<string, number>();
    exploreZones.forEach((z) => m.set(z.zoneId, z.distanceMeters ?? Number.POSITIVE_INFINITY));
    return m;
  }, [exploreZones]);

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
    const base = exploreQuestList.filter((q) =>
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
      q.runtimeDistanceMeters ??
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
    exploreQuestList,
    questPanelTab,
    questFilter,
    questSort,
    questZoneDistance,
    questPinDistanceMeters,
    standaloneQuestIds
  ]);
  const mockNearbyPlayers = useMockNearbyPlayers(zonesEnriched, activeLayerId);
  const selectedMapPlayer =
    mockNearbyPlayers.find((player) => player.playerId === selectedMapPlayerId) ?? null;
  const filteredMapZones = useMemo(() => {
    const filtered = exploreZones.filter((zone) => {
        const sizeTier = zone.sizeTier ?? "M";
        if (!visibleZoneSizes.includes(sizeTier)) {
          return false;
        }
        if ((zone.distanceMeters ?? Number.POSITIVE_INFINITY) > maxVisibleZoneDistance) {
          return false;
        }
        if (!showInactiveZones && !zone.isLive) {
          return false;
        }
        if (!showPermanentZones && !zone.isTemporary) {
          return false;
        }
        if (!showTemporaryZones && zone.isTemporary) {
          return false;
        }
        return true;
      });

    // Never blank the whole map because of an overly strict default or stale toggle combo.
    return filtered.length > 0 ? filtered : exploreZones;
  }, [
      exploreZones,
      visibleZoneSizes,
      maxVisibleZoneDistance,
      showInactiveZones,
      showPermanentZones,
      showTemporaryZones
    ]);
  const activeDistance = selectedZone
    ? distanceMeters(simulation.playerPosition, {
        latitude: selectedZone.latitude,
        longitude: selectedZone.longitude
      })
    : undefined;
  const starterZone =
    exploreZones.find(
      (zone: ZoneSummary) =>
        zone.quests.some((quest: QuestSummary) => !quest.completedByUser) &&
        zone.quests.some((quest: QuestSummary) =>
          ["AUTO", "QUESTION", "SCAN_QR"].includes(quest.requiredConfirmation)
        )
    ) ??
    exploreZones.find((zone: ZoneSummary) =>
      zone.quests.some((quest: QuestSummary) => !quest.completedByUser)
    ) ??
    exploreZones[0] ??
    null;
  const guidedZone = selectedZone ?? starterZone;
  const guidedQuest =
    (currentQuest && currentQuest.zoneId === guidedZone?.zoneId ? currentQuest : null) ??
    guidedZone?.quests.find((quest: QuestSummary) => !quest.completedByUser) ??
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
      const q = exploreQuestList.find((x) => x.questId === qid) ?? allQuestsInLayer.find((x) => x.questId === qid);
      if (q) zoneIds.add(q.zoneId);
    });
    return zoneIds.size;
  }, [profileOverview, allQuestsInLayer, exploreQuestList]);

  const profileRank = useMemo(() => {
    if (!profileOverview) return null;
    const sorted = [...profileOverview.knownPlayers].sort((a, b) => b.xp - a.xp);
    const idx = sorted.findIndex((p) => p.walletAddress === profileOverview.profile.walletAddress);
    return idx >= 0 ? idx + 1 : sorted.length + 1;
  }, [profileOverview]);

  useEffect(() => {
    if (!layerPickerOpen && !cameraFlyoutOpen && !zoneLayersOpen) return;
    function handlePointerDown(event: MouseEvent) {
      const node = event.target as Node;
      if (layerPickerOpen && layerPickerRef.current && !layerPickerRef.current.contains(node)) {
        setLayerPickerOpen(false);
      }
      if (cameraFlyoutOpen && cameraFlyoutRef.current && !cameraFlyoutRef.current.contains(node)) {
        setCameraFlyoutOpen(false);
      }
      if (zoneLayersOpen && zoneLayersRef.current && !zoneLayersRef.current.contains(node)) {
        setZoneLayersOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [layerPickerOpen, cameraFlyoutOpen, zoneLayersOpen]);

  useEffect(() => {
    if (!hasActiveProfile || !starterZone || selectedZoneId) {
      return;
    }

    selection.selectZone(starterZone.zoneId, {
      fromExplore: false,
      placeId: starterZone.placeRef?.entityId ?? starterZone.placeSummary?.placeId ?? null
    });
  }, [hasActiveProfile, selectedZoneId, selection, starterZone]);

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

    const zone = exploreZones.find((entry) => entry.zoneId === questDetails.zone.zoneId);
    if (zone?.status !== "inside") {
      return;
    }

    void handleQuestCompletion();
  }, [selectedQuestId, isSubmitting, lastCompletedQuestId, questDetails, exploreZones]);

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
      nearbyZones: exploreZones.slice(0, 5).map((zone) => ({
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
    exploreZones
  ]);

  const detailSurface = useDetailSurfaceState({
    activePanel,
    setActivePanel,
    setPanelOpen,
    setExploreTab,
    setChatSubView,
    setChatRecentExpanded,
    selection,
    clearGhostPoi: ghostState.clearSelectedPoi,
    startUiTransition
  });

  const {
    closePanel,
    showPanel,
    openZone,
    openZoneFromExplore,
    backFromExploreZoneDetail,
    openExploreLists
  } = detailSurface;

  function openQuest(questId: string) {
    detailSurface.openQuest(questId);
    setLastCompletedQuestId(null);
  }

  function openQuestFromList(quest: QuestSummary) {
    detailSurface.openQuestFromList(quest);
    setLastCompletedQuestId(null);
  }

  function openEncounter(encounterId: string) {
    detailSurface.openEncounter(encounterId);
  }

  function closeEncounterModal() {
    detailSurface.closeEncounterModal();
    encounterInteraction.reset();
  }

  function closeQuestModal() {
    detailSurface.closeQuestModal();
    setQuestionAnswer("");
    setScanToken("");
    setPhotoReference("");
  }

  function openPrimaryQuestPanel() {
    if (selectedQuestId) {
      return;
    }
    const nextQuest =
      guidedQuest ??
      selectedZone?.quests.find((quest: QuestSummary) => !quest.completedByUser) ??
      nearestZones.find((zone) => zone.quests[0])?.quests[0] ??
      null;

    if (!nextQuest) {
      setExploreTab("quests");
      openExploreLists();
      return;
    }

    selection.selectZone(nextQuest.zoneId, {
      fromExplore: false,
      placeId: nextQuest.placeRef?.entityId ?? nextQuest.placeSummary?.placeId ?? null
    });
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
      selection.clearAllSelections();
      setExploreTab("zones");
      showPanel("explore", { open: true });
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
    const sanitizedLayerId = sanitizeSelectableLayerId(
      nextLayerId,
      GHOST_FEATURE_FLAGS.enableGhostLayer
    );
    if (sanitizedLayerId !== nextLayerId) {
      setNotice({
        tone: "info",
        message: "Ghostlayer is currently disabled."
      });
      return;
    }

    if (sanitizedLayerId === activeLayerId) {
      return;
    }

    const targetLayer = selectableLayers.find((layer) => layer.layerId === sanitizedLayerId);
    selection.clearAllSelections();
    setEncounterDetails(null);
    setZoneGeometries([]);
    setActiveLayerId(sanitizedLayerId);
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
      selection.clearAllSelections();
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
    selection.clearAllSelections();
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

    const ghostCompatibility = ghostCompatibilityByQuestId[currentQuest.questId];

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
      if (ghostState.isGhostLayerActive && ghostCompatibility) {
        ghostState.applyQuestCompletion(currentQuest.questId);
      }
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

  async function handleGhostRitualCheckIn() {
    if (!selectedGhostPoi?.ritualNodeId) {
      return;
    }

    const ok = ghostState.performRitualCheckIn(selectedGhostPoi.ritualNodeId);
    if (!ok) {
      setNotice({
        tone: "info",
        message: selectedGhostPoiInteraction?.message ?? "Move closer or wait for ritual cooldown."
      });
      return;
    }

    const effectiveWallet = walletAddress || ghostState.identity.data?.walletAddress;
    if (effectiveWallet) {
      try {
        await apiRequest<{ ok: boolean }>("/ghost/ritual-check-in", {
          method: "POST",
          body: JSON.stringify({
            wallet_address: effectiveWallet,
            node_id: selectedGhostPoi.ritualNodeId
          })
        });
      } catch (err) {
        setNotice({
          tone: "info",
          message: `Check-in saved locally. Backend sync failed: ${err instanceof Error ? err.message : "unknown"}`
        });
      }
    }

    setNotice({
      tone: "success",
      message: `Checked in at ${selectedGhostPoi.label}. Bond and seasonal progress updated.`
    });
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
        selection.selectQuest(response.quest.questId, {
          zoneId: response.quest.zoneId,
          placeId: null
        });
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
    selection.clearAllSelections();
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
            (z.district?.toLowerCase().includes(sq) ?? false) ||
            (z.placeSummary?.name.toLowerCase().includes(sq) ?? false) ||
            (z.placeSummary?.localityLabel?.toLowerCase().includes(sq) ?? false) ||
            (z.placeSummary?.regionLabel?.toLowerCase().includes(sq) ?? false)
        )
      : zonePanelList;
    const questsForExplore = sq
      ? questPanelList.filter(
          (q) =>
            q.title.toLowerCase().includes(sq) ||
            q.description.toLowerCase().includes(sq) ||
            (exploreZones.find((z) => z.zoneId === q.zoneId)?.name.toLowerCase().includes(sq) ?? false)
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
            {zonesForExplore.map((zone: ZoneSummary) => {
              const standardCount = zone.quests.filter((q: QuestSummary) => q.questCategory === "standard").length;
              const moneyCount = zone.quests.filter((q: QuestSummary) => q.questCategory === "money").length;
              const totalXp = zone.quests.reduce((sum: number, q: QuestSummary) => sum + q.xpReward, 0);
              const questCount = zone.activeQuestCount ?? zone.quests.length;
              const timeLabel = zone.isTemporary
                ? zone.lifecycle === "scheduled"
                  ? zone.startsInSeconds != null
                    ? `Starts ${formatDuration(zone.startsInSeconds)}`
                    : zone.activeFrom
                      ? `Starts ${formatTimestamp(zone.activeFrom)}`
                      : "Starts soon"
                  : zone.lifecycle === "expired"
                    ? "Ended"
                    : zone.endsInSeconds != null
                      ? `${formatDuration(zone.endsInSeconds)} left`
                      : "Live now"
                : null;
              const district =
                zone.placeSummary?.name ??
                ([zone.placeSummary?.localityLabel, zone.placeSummary?.regionLabel]
                  .filter(Boolean)
                  .join(" · ") ||
                  (zone.district ?? zone.eventTag));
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
                          {questCount}q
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
                        {(zone.visibleEncounterCount ?? 0) > 0 ? (
                          <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-rose-200">
                            {zone.visibleEncounterCount} encounters
                          </span>
                        ) : null}
                        {zone.runtimeAvailabilityState === "gated" ? (
                          <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                            Gated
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
                        {questCount} quests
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
                      {(zone.visibleEncounterCount ?? 0) > 0 ? (
                        <span className="rounded bg-rose-500/12 px-1.5 py-0.5 text-[9px] font-semibold text-rose-200/90">
                          {zone.visibleEncounterCount} encounters
                        </span>
                      ) : null}
                      {zone.runtimeAvailabilityState === "gated" ? (
                        <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200/90">
                          Gated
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
          {ghostState.isGhostLayerActive && ghostState.profileSummary?.recommendedQuestIds.length ? (
            <div className="mb-3 rounded-2xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)]/80 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
                Trait-aware picks
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ghostState.profileSummary.recommendedQuestIds.slice(0, 3).map((questId) => {
                  const ghostQuest = ghostCompatibilityByQuestId[questId];
                  if (!ghostQuest) {
                    return null;
                  }
                  return (
                    <span
                      key={questId}
                      className="rounded-full border border-[color:var(--ghost-border)] px-2.5 py-1 text-[11px] text-[color:var(--quest-text)]"
                    >
                      {ghostQuest.title}
                    </span>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div className="max-h-[55vh] space-y-2 overflow-y-auto">
            {questsForExplore.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[color:var(--quest-sheet-card-border)] py-10 text-center text-sm text-[color:var(--quest-muted)]">
                No quests match. Try another filter.
              </p>
            ) : (
              questsForExplore.map((quest) => {
                const thumb = quest.imageUrl ?? questThumbPlaceholderUrl(quest.questId);
                const z = exploreZones.find((zz) => zz.zoneId === quest.zoneId);
                const zname = z?.name ?? "Zone";
                const placeLabel = quest.placeSummary?.name ?? null;
                const ghostQuest = ghostCompatibilityByQuestId[quest.questId];
                const isWorldPin = standaloneQuestIds.has(quest.questId);
                const qDist = isWorldPin
                  ? quest.runtimeDistanceMeters ?? questPinDistanceMeters.get(quest.questId)
                  : quest.runtimeDistanceMeters ?? z?.distanceMeters;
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
                        {placeLabel ? ` · ${placeLabel}` : ""}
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
                        {quest.autoCompletableNow ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                            Auto now
                          </span>
                        ) : null}
                        {quest.isRepeatable ? (
                          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-violet-200">
                            Repeatable
                          </span>
                        ) : null}
                        {quest.runtimeProgressState === "cooldown_active" ? (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                            Cooldown
                          </span>
                        ) : null}
                        {quest.runtimeAvailabilityState === "gated" ? (
                          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-rose-200">
                            Gated
                          </span>
                        ) : null}
                        {quest.questCategory === "money" ? (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                            {formatUsd(quest.resolvedRewardUsd)}
                          </span>
                        ) : null}
                      </div>
                      {ghostState.isGhostLayerActive ? (
                        <GhostQuestInlineSummary
                          compatibility={ghostQuest}
                          avatar={ghostState.identity.data?.avatar}
                          rarityScore={ghostState.identity.data?.traits.modifiedRarityScore}
                          compact
                        />
                      ) : null}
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
    const selectedPlace =
      selectedPlaceDetail ??
      selectedZone.placeSummary ??
      (selectedZone.placeRef ? placeSummaryById.get(selectedZone.placeRef.entityId) ?? null : null);
    const encounterCount = selectedZone.visibleEncounterCount ?? selectedZoneEncounters.length;
    const placeLabel = [selectedPlace?.localityLabel, selectedPlace?.regionLabel].filter(Boolean).join(" · ");
    const socialOverlay = selectedPlace?.socialMeta.overlay;
    return (
      <PanelFrame hideHeader bare>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-2 border-b border-[color:var(--quest-border)]/40 pb-2">
          <div>
            <h2 className="text-lg font-semibold leading-tight text-[color:var(--quest-text)]">
              {selectedZone.name}
            </h2>
            <p className="mt-0.5 text-xs text-[color:var(--quest-muted)]">
              {selectedZone.radius} m · {formatMeters(activeDistance)} · {selectedZone.activeQuestCount ?? selectedZone.quests.length} quests
              {encounterCount > 0 ? ` · ${encounterCount} encounters` : ""}
            </p>
            {placeLabel ? (
              <p className="mt-1 text-[11px] text-[color:var(--quest-muted)]">{placeLabel}</p>
            ) : null}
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

        {selectedZone.runtimeAvailabilityState === "gated" && selectedZone.gating?.isGated ? (
          <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-[color:var(--quest-text)]">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-200">Zone gating</p>
            <p className="mt-1 text-sm text-[color:var(--quest-text)]">
              {selectedZone.gating.unlockHint ?? "This zone is currently gated for the active player context."}
            </p>
          </div>
        ) : null}

        {selectedZone.isTemporary ? (
          <div className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-[color:var(--quest-text)]">
            <p className="text-xs uppercase tracking-[0.24em] text-cyan/70">
              Temporary Zone • {selectedZone.lifecycle}
            </p>
            <p className="mt-2 text-sm text-[color:var(--quest-text)]">
              {selectedZone.lifecycle === "scheduled"
                ? selectedZone.startsInSeconds != null
                  ? `Starts in ${formatDuration(selectedZone.startsInSeconds)}`
                  : selectedZone.activeFrom
                    ? `Starts ${formatTimestamp(selectedZone.activeFrom)}`
                    : "This event starts soon."
                : selectedZone.lifecycle === "expired"
                  ? "This event window has expired."
                  : selectedZone.endsInSeconds !== null
                    ? `Ends in ${formatDuration(selectedZone.endsInSeconds)}`
                    : "Event is currently active."}
            </p>
          </div>
        ) : null}

        {selectedPlace ? (
          <div className="mt-3 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] px-3 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[color:var(--quest-muted)]">
                  Linked place
                </p>
                <p className="mt-1 text-sm font-semibold text-[color:var(--quest-text)]">
                  {selectedPlace.name}
                </p>
                {placeLabel ? (
                  <p className="mt-1 text-xs text-[color:var(--quest-muted)]">{placeLabel}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1">
                <span className="rounded-full bg-[color:var(--quest-sheet-inner-bg)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--quest-muted)]">
                  {selectedPlace.placeKind}
                </span>
                {selectedPlace.socialMeta.followable.enabled ? (
                  <span className="rounded-full bg-[color:var(--quest-accent-muted)] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--quest-accent)]">
                    Followable
                  </span>
                ) : null}
                {socialOverlay?.hasExternalFeed ? (
                  <span className="rounded-full bg-cyan/12 px-2 py-0.5 text-[10px] font-semibold text-cyan">
                    Live feed
                  </span>
                ) : null}
              </div>
            </div>
            {selectedPlaceDetail?.description ? (
              <p className="mt-2 text-sm leading-6 text-[color:var(--quest-muted)]">
                {selectedPlaceDetail.description}
              </p>
            ) : null}
            {(socialOverlay?.followerCount ?? socialOverlay?.postCount ?? socialOverlay?.collectionCount) != null ? (
              <p className="mt-2 text-xs text-[color:var(--quest-muted)]">
                {socialOverlay?.followerCount != null ? `${socialOverlay.followerCount} followers` : "Followers n/a"}
                {socialOverlay?.postCount != null ? ` · ${socialOverlay.postCount} posts` : ""}
                {socialOverlay?.collectionCount != null ? ` · ${socialOverlay.collectionCount} collections` : ""}
              </p>
            ) : null}
          </div>
        ) : null}

        {ghostState.isGhostLayerActive ? (
          <div className="mt-3 rounded-xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)]/80 px-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[color:var(--quest-text)]">Haunted overlay</p>
              <span className="rounded-full border border-[color:var(--ghost-border)] px-2 py-0.5 text-[10px] uppercase tracking-[0.16em] text-[color:var(--ghost-accent)]">
                {ghostState.overlay.zones.find((zone) => zone.zoneId === selectedZone.zoneId)?.resonanceScore ?? 0}
                {" "}resonance
              </span>
            </div>
            <p className="mt-2 text-sm text-[color:var(--quest-muted)]">
              Ritual nodes: {(ghostState.ritualNodes.data ?? []).filter((node) => node.zoneId === selectedZone.zoneId).length}
              {" "}· Lore pings: {(ghostState.lore.data ?? []).filter((fragment) => fragment.zoneId === selectedZone.zoneId).length}
            </p>
          </div>
        ) : null}

        {selectedZoneEncounters.length ? (
          <div className="mt-3 rounded-xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[color:var(--quest-text)]">Live encounters</p>
              <span className="rounded-full bg-[color:var(--quest-sheet-inner-bg)] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--quest-muted)]">
                {selectedZoneEncounters.length}
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {selectedZoneEncounters.slice(0, 3).map((encounter: EncounterSummary) => (
                <button
                  key={encounter.encounterId}
                  type="button"
                  onClick={() => openEncounter(encounter.encounterId)}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[color:var(--quest-sheet-card-border)]/70 bg-[color:var(--quest-sheet-inner-bg)] px-3 py-2"
                >
                  <div>
                    <p className="text-sm font-semibold text-[color:var(--quest-text)]">
                      {encounter.encounterKind} {encounter.difficultyLabel ? `· ${encounter.difficultyLabel}` : ""}
                    </p>
                    <p className="mt-1 text-[11px] text-[color:var(--quest-muted)]">
                      {encounter.visibilityState}
                      {encounter.distanceMeters != null ? ` · ${formatMeters(encounter.distanceMeters)}` : ""}
                    </p>
                  </div>
                  <span
                    className={clsx(
                      "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                      encounter.engageable
                        ? "bg-emerald-500/12 text-emerald-300"
                        : "bg-[color:var(--quest-panel-muted)] text-[color:var(--quest-muted)]"
                    )}
                  >
                    {encounter.cooldownUntilAt
                      ? "Cooldown"
                      : encounter.engageable
                        ? "Engageable"
                        : "Visible"}
                  </span>
                </button>
              ))}
            </div>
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
                  {ghostState.isGhostLayerActive ? (
                    <GhostQuestInlineSummary
                      compatibility={ghostCompatibilityByQuestId[quest.questId]}
                      avatar={ghostState.identity.data?.avatar}
                      rarityScore={ghostState.identity.data?.traits.modifiedRarityScore}
                      compact
                    />
                  ) : null}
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
              {selectedZone.lootTable.map((item: string) => (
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

        {ghostState.isGhostLayerActive ? (
          <GhostProfileSummaryCard
            identity={ghostState.identity.data}
            profileSummary={ghostState.profileSummary}
            bond={ghostState.bond.data}
            season={ghostState.season.data}
          />
        ) : null}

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
                      selection.selectZone(quest.zoneId, {
                        fromExplore: false,
                        placeId: quest.placeRef?.entityId ?? quest.placeSummary?.placeId ?? null
                      });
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

  function resolveChatPeerName(addr: string | null) {
    if (!addr) {
      return "Chat";
    }
    return (
      messagePeers.find((x) => x.walletAddress === addr)?.nickname ??
      nearbyChatPlayers.find((x) => x.profile.walletAddress === addr)?.profile.nickname ??
      profileOverview?.knownPlayers.find((x) => x.walletAddress === addr)?.nickname ??
      `Explorer ${addr.slice(-4)}`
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

    const activeChatPeerName = resolveChatPeerName(selectedPeer);

    const recentRows = [...messagePeers].sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );
    const visibleRecentRows = chatRecentExpanded ? recentRows : recentRows.slice(0, 4);
    const nearbyRows = [...nearbyChatPlayers]
      .map((entry) => ({
        ...entry,
        distanceMeters: Math.round(
          distanceMeters(simulation.playerPosition, {
            latitude: entry.latitude,
            longitude: entry.longitude
          })
        )
      }))
      .sort((left, right) => left.distanceMeters - right.distanceMeters);

    const openPeerThread = (walletAddress: string) => {
      setSelectedPeer(walletAddress);
      setChatSubView("thread");
    };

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
          {threadBlock}
        </PanelFrame>
      );
    }

    return (
      <PanelFrame hideHeader bare>
        <div className={sheetHero}>
          <p className={sheetLabel}>Contacts</p>
          <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
            Last contacted first, then players nearby sorted by distance.
          </p>
        </div>

        <div className="mt-3 space-y-4">
          <section className={sheetSection}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className={sheetLabel}>Last contacted</p>
                <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
                  Your latest encrypted conversations.
                </p>
              </div>
              {recentRows.length > 4 ? (
                <button
                  type="button"
                  onClick={() => setChatRecentExpanded((current) => !current)}
                  className="shrink-0 rounded-xl border border-[color:var(--quest-sheet-card-border)] px-3 py-2 text-xs font-semibold text-[color:var(--quest-accent)] transition hover:border-[color:var(--quest-accent)]/40 hover:bg-[color:var(--quest-accent)]/10"
                >
                  {chatRecentExpanded ? "Show less" : "View more"}
                </button>
              ) : null}
            </div>
            {recentRows.length ? (
              <div className="grid grid-cols-2 gap-2">
                {visibleRecentRows.map((peer) => (
                  <button
                    key={peer.walletAddress}
                    type="button"
                    onClick={() => openPeerThread(peer.walletAddress)}
                    className="flex min-w-0 flex-col items-start gap-2 rounded-2xl border border-[color:var(--quest-sheet-card-border)] bg-[color:var(--quest-sheet-card-bg)] p-3 text-left transition hover:border-[color:var(--quest-accent-muted)]"
                  >
                    <div className="flex w-full items-center gap-2">
                      <img
                        src={avatarPlaceholderUrl(peer.walletAddress)}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-2xl object-cover ring-1 ring-white/10"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[color:var(--quest-text)]">
                          {peer.nickname}
                        </p>
                        <p className="truncate text-[10px] text-[color:var(--quest-muted)]">
                          {formatTimestamp(peer.lastMessageAt)}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-[color:var(--quest-muted)]">
                No threads yet. Start a conversation with someone nearby.
              </p>
            )}
          </section>

          <section className={sheetSection}>
            <div className="mb-3">
              <p className={sheetLabel}>Players close</p>
              <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
                Nearby explorers ordered by distance.
              </p>
            </div>
            <div className="flex max-h-[min(42vh,340px)] flex-col gap-2 overflow-y-auto pr-0.5">
              {nearbyRows.length ? (
                nearbyRows.map((entry) => (
                <button
                  key={entry.profile.walletAddress}
                  type="button"
                  onClick={() => openPeerThread(entry.profile.walletAddress)}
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
                    <p className="text-[10px] text-[color:var(--quest-muted)]">
                      ~{entry.distanceMeters} m away · demo
                    </p>
                  </div>
                </button>
                ))
              ) : (
                <p className="py-8 text-center text-sm text-[color:var(--quest-muted)]">
                  No nearby profiles loaded. Check connection or open Chat again.
                </p>
              )}
            </div>
          </section>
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
              {selectableLayers.map((layer) => (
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

          {GHOST_FEATURE_FLAGS.enableGhostLayer ? (
            <Disclosure
              title="Ghostlayer"
              subtitle="Experimental screen registry, mock providers, and source-aware models. Live Aavegotchi wiring stays deferred."
            >
              <GhostLayerHub
                activeLayerId={activeLayerId}
                walletAddress={walletAddress}
                nickname={profileOverview.profile.nickname}
                state={ghostState}
              />
            </Disclosure>
          ) : null}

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

  const fullscreenSectionOpen = false;
  const drawerVisible = panelOpen && !fullscreenSectionOpen;

  const drawerPanelTitle =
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
                ? chatSubView === "thread"
                  ? resolveChatPeerName(selectedPeer)
                  : "Chat"
                : activePanel === "settings"
                  ? "Settings"
                : activePanel === "quest"
                  ? currentQuest?.title ?? "Quest"
                  : "";

  const drawerOnBack =
    activePanel === "explore" && zoneOpenedFromExplore && selectedZone
      ? backFromExploreZoneDetail
      : activePanel === "messages" && chatSubView === "thread"
        ? () => setChatSubView("list")
        : undefined;

  return (
    <main id="quest-main-content" className="quest-shell relative min-h-screen overflow-hidden bg-[color:var(--quest-app-bg)]">
      <a href="#quest-main-content" className="quest-skip-link">
        Skip to map
      </a>
      <QuestMap
        zones={filteredMapZones}
        standaloneQuests={standaloneQuests}
        zoneGeometries={zoneGeometries}
        nearbyPlayers={mockNearbyPlayers}
        extensions={mapExtensions}
        selectedZoneId={selectedZoneId}
        playerPosition={simulation.playerPosition}
        cameraMode={cameraMode}
        theme={themeMode}
        playerLayerId={activeLayerId}
        playerAvatarUrl={activeLayer?.avatarImageUrls?.[0] ?? null}
        onPlayerMove={simulation.moveTo}
        onSelectZone={openZone}
        onSelectNearbyPlayer={(playerId) => {
          setSelectedMapPlayerId(playerId);
        }}
        onSelectQuestPin={(questId, zoneId) => {
          startUiTransition(() => {
            selection.selectQuest(questId, {
              zoneId,
              placeId: null
            });
            ghostState.clearSelectedPoi();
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

      <div className="pointer-events-none fixed left-4 top-4 z-[55] flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={() => setShowRuntimeDebug((current) => !current)}
          className="pointer-events-auto rounded-full border border-[color:var(--quest-border)] bg-[color:var(--quest-surface-strong)]/92 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--quest-text)] shadow-lg backdrop-blur-md transition hover:bg-[color:var(--quest-panel-muted)]"
        >
          Runtime
        </button>
        {showRuntimeDebug ? (
          <div className="pointer-events-auto w-[min(24rem,calc(100vw-2rem))] rounded-3xl border border-[color:var(--quest-border)] bg-[color:var(--quest-surface-strong)]/95 p-4 text-xs text-[color:var(--quest-text)] shadow-2xl backdrop-blur-xl">
            <p className="quest-kicker">Runtime Debug</p>
            <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
              <span className="text-[color:var(--quest-muted)]">Layer</span>
              <span>{activeLayerId}</span>
              <span className="text-[color:var(--quest-muted)]">Candidate cell</span>
              <span>{v2Runtime.candidateCellCode ?? "n/a"}</span>
              <span className="text-[color:var(--quest-muted)]">Authoritative cell</span>
              <span>{v2Runtime.authoritativeCellCode ?? "n/a"}</span>
              <span className="text-[color:var(--quest-muted)]">Transitioning</span>
              <span>{v2Runtime.isTransitioning ? "yes" : "no"}</span>
              <span className="text-[color:var(--quest-muted)]">Bootstrapping</span>
              <span>{v2Runtime.isBootstrapping ? "yes" : "no"}</span>
              <span className="text-[color:var(--quest-muted)]">Evaluating</span>
              <span>{v2Runtime.isEvaluating ? "yes" : "no"}</span>
              <span className="text-[color:var(--quest-muted)]">Eval id</span>
              <span className="truncate">{v2Runtime.lastEvaluation?.meta.evalId ?? "n/a"}</span>
              <span className="text-[color:var(--quest-muted)]">Transition key</span>
              <span className="truncate">
                {v2Runtime.lastEvaluation?.position.transitionKey ?? "n/a"}
              </span>
              <span className="text-[color:var(--quest-muted)]">Replay</span>
              <span>
                {v2Runtime.lastEvaluation?.position.idempotentReplay ? "yes" : "no"}
              </span>
              <span className="text-[color:var(--quest-muted)]">Events</span>
              <span>{v2Runtime.lastEvaluation?.events.events.length ?? 0}</span>
              <span className="text-[color:var(--quest-muted)]">Zone patches</span>
              <span>{v2Runtime.lastEvaluation?.deltas.zoneProgressPatches.length ?? 0}</span>
              <span className="text-[color:var(--quest-muted)]">Quest patches</span>
              <span>{v2Runtime.lastEvaluation?.deltas.questProgressPatches.length ?? 0}</span>
            </div>
            {v2Runtime.lastEvaluation?.events.events.length ? (
              <div className="mt-3 rounded-2xl border border-[color:var(--quest-border)]/70 bg-[color:var(--quest-panel-muted)]/60 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--quest-muted)]">
                  Last events
                </p>
                <div className="mt-2 space-y-1">
                  {v2Runtime.lastEvaluation.events.events.slice(0, 4).map((event) => (
                    <p key={event.eventId} className="truncate">
                      <span className="mr-2 text-[color:var(--quest-muted)]">{event.kind}</span>
                      {event.message ?? event.ref?.entityId ?? "event"}
                    </p>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div
        className={clsx(
          "quest-map-vignette pointer-events-none absolute inset-0",
          activeLayerExtension?.vignetteClassName
        )}
      />

      {!drawerVisible ? (
        <>
        <div className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+3.15rem-24px)] left-4 z-[52] flex flex-col items-start gap-2">
          <button
            type="button"
            onClick={() => {
              setCameraMode("follow");
              setResetViewTrigger((t) => t + 1);
            }}
            className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full border border-[color:var(--quest-border)] bg-[color:var(--quest-surface-strong)]/92 text-[color:var(--quest-text)] shadow-lg backdrop-blur-md transition hover:bg-[color:var(--quest-panel-muted)]"
            aria-label="Reset player view"
            title="Reset player view"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7Zm0 9.5A2.5 2.5 0 1 1 14.5 9 2.5 2.5 0 0 1 12 11.5Z" />
            </svg>
          </button>
        </div>
        <div className="pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+3.15rem-24px)] right-6 z-[52] flex flex-col items-end gap-2">
          <div className="pointer-events-auto relative" ref={zoneLayersRef}>
            <button
              type="button"
              onClick={() => setZoneLayersOpen((current) => !current)}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-[color:var(--quest-border)] bg-[color:var(--quest-surface-strong)]/92 text-[color:var(--quest-text)] shadow-lg backdrop-blur-md transition hover:bg-[color:var(--quest-panel-muted)]"
              aria-label="Vrstvy"
              title="Vrstvy"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M11.99 18.54l-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27-7.38 5.74zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16z" />
              </svg>
            </button>
            {zoneLayersOpen ? (
              <div className="absolute bottom-full right-0 mb-2 w-[min(20rem,calc(100vw-2rem))] rounded-3xl border border-[color:var(--quest-border)] bg-[color:var(--quest-surface-strong)]/95 p-4 shadow-2xl backdrop-blur-xl">
                <p className="quest-kicker">Zone Layers</p>
                <div className="mt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--quest-muted)]">
                    Size tiers
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(["S", "M", "L", "XL"] as const).map((tier) => {
                      const active = visibleZoneSizes.includes(tier);
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() =>
                            setVisibleZoneSizes((current) =>
                              current.includes(tier)
                                ? current.filter((entry) => entry !== tier)
                                : [...current, tier]
                            )
                          }
                          className={clsx(
                            "min-h-[38px] rounded-xl border px-3 text-xs font-bold transition",
                            active
                              ? "border-[color:var(--quest-accent)] bg-[color:var(--quest-accent)]/15 text-[color:var(--quest-accent)]"
                              : "border-[color:var(--quest-border)] text-[color:var(--quest-muted)]"
                          )}
                        >
                          {tier}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="mt-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--quest-muted)]">
                    Distance
                  </p>
                  <div className="mt-2 flex gap-2">
                    {[
                      { value: 2000 as const, label: "2 km" },
                      { value: 5000 as const, label: "5 km" },
                      { value: 12000 as const, label: "12 km" }
                    ].map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setMaxVisibleZoneDistance(option.value)}
                        className={clsx(
                          "min-h-[38px] flex-1 rounded-xl border px-3 text-xs font-bold transition",
                          maxVisibleZoneDistance === option.value
                            ? "border-[color:var(--quest-accent)] bg-[color:var(--quest-accent)]/15 text-[color:var(--quest-accent)]"
                            : "border-[color:var(--quest-border)] text-[color:var(--quest-muted)]"
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    onClick={() => setShowInactiveZones((value) => !value)}
                    className={clsx(
                      "flex w-full items-center justify-between rounded-2xl border px-3 py-2.5 text-left text-sm transition",
                      showInactiveZones
                        ? "border-[color:var(--quest-accent)]/40 bg-[color:var(--quest-accent)]/10 text-[color:var(--quest-text)]"
                        : "border-[color:var(--quest-border)] text-[color:var(--quest-muted)]"
                    )}
                  >
                    <span>Inactive zones</span>
                    <span className="text-xs font-bold uppercase tracking-[0.12em]">
                      {showInactiveZones ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPermanentZones((value) => !value)}
                    className={clsx(
                      "flex w-full items-center justify-between rounded-2xl border px-3 py-2.5 text-left text-sm transition",
                      showPermanentZones
                        ? "border-[color:var(--quest-accent)]/40 bg-[color:var(--quest-accent)]/10 text-[color:var(--quest-text)]"
                        : "border-[color:var(--quest-border)] text-[color:var(--quest-muted)]"
                    )}
                  >
                    <span>Permanent zones</span>
                    <span className="text-xs font-bold uppercase tracking-[0.12em]">
                      {showPermanentZones ? "On" : "Off"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTemporaryZones((value) => !value)}
                    className={clsx(
                      "flex w-full items-center justify-between rounded-2xl border px-3 py-2.5 text-left text-sm transition",
                      showTemporaryZones
                        ? "border-[color:var(--quest-accent)]/40 bg-[color:var(--quest-accent)]/10 text-[color:var(--quest-text)]"
                        : "border-[color:var(--quest-border)] text-[color:var(--quest-muted)]"
                    )}
                  >
                    <span>Temporary zones</span>
                    <span className="text-xs font-bold uppercase tracking-[0.12em]">
                      {showTemporaryZones ? "On" : "Off"}
                    </span>
                  </button>
                </div>
                {ghostState.isGhostLayerActive && ghostState.overlayPreferences.data ? (
                  <div className="mt-4 space-y-2 rounded-2xl border border-[color:var(--ghost-border)] bg-[color:var(--ghost-surface)]/85 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--ghost-accent)]">
                      Ghost overlays
                    </p>
                    {(
                      [
                        ["showHauntedZones", "Haunted zones"],
                        ["showGhostMarkers", "Ghost markers"],
                        ["showRitualNodes", "Ritual nodes"],
                        ["showSeasonSignals", "Season markers"],
                        ["showLorePings", "Lore pings"],
                        ["showHiddenSignals", "Hidden signals"]
                      ] as const
                    ).map(([key, label]) => {
                      const prefs = ghostState.overlayPreferences.data;
                      if (!prefs) {
                        return null;
                      }
                      const active = Boolean(prefs[key]);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() =>
                            ghostState.setOverlayPreferences({
                              ...prefs,
                              [key]: !prefs[key]
                            })
                          }
                          className={clsx(
                            "flex w-full items-center justify-between rounded-2xl border px-3 py-2.5 text-left text-sm transition",
                            active
                              ? "border-[color:var(--ghost-accent)]/40 bg-[color:var(--ghost-accent)]/10 text-[color:var(--quest-text)]"
                              : "border-[color:var(--ghost-border)] text-[color:var(--quest-muted)]"
                          )}
                        >
                          <span>{label}</span>
                          <span className="text-xs font-bold uppercase tracking-[0.12em]">
                            {active ? "On" : "Off"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        </>
      ) : null}

      {!drawerVisible ? (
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
            {layerPickerOpen && selectableLayers.length ? (
              <ul
                className="absolute left-0 top-full z-50 mt-1 max-h-48 min-w-[200px] overflow-y-auto rounded-xl border border-[color:var(--quest-border)] bg-[color:var(--quest-app-bg)] py-1 shadow-lg"
                role="listbox"
              >
                {selectableLayers.map((layer) => (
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
            className="quest-top-chrome-search min-w-0 flex-1 rounded-xl border border-[color:var(--quest-border)] bg-transparent px-3 py-2 text-sm text-[color:var(--quest-text)] placeholder:text-[color:var(--quest-muted)] focus:outline-none focus:ring-2 focus:ring-[color:var(--quest-accent)]/40"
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

          {drawerVisible ? (
            <BottomSheet
              isOpen={panelOpen}
              onClose={closePanel}
              title={drawerPanelTitle}
              onBack={drawerOnBack}
              backLabel="Back to list"
              fillAboveDock
              className="px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]"
            >
              {renderPanelContent()}
            </BottomSheet>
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
                  ghostCompatibility={ghostCompatibilityByQuestId[questDetails.quest.questId] ?? null}
                  ghostAvatar={ghostState.identity.data?.avatar}
                  ghostRarityScore={ghostState.identity.data?.traits.modifiedRarityScore}
                  className="pb-6"
                />
              )}
            </div>
          </div>
        </div>
      ) : null}

      {selectedEncounterId ? (
        <div
          className="pointer-events-auto fixed inset-0 z-[58] flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Encounter detail"
        >
          <button
            type="button"
            aria-label="Close encounter"
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={closeEncounterModal}
          />
          <div className="relative z-[59] mb-[calc(4.5rem+env(safe-area-inset-bottom))] flex max-h-[min(85vh,820px)] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-[color:var(--quest-app-bg)] shadow-2xl sm:mb-0 sm:max-h-[90vh] sm:rounded-2xl">
            <div className="flex shrink-0 items-center justify-end border-b border-[color:var(--quest-border)]/50 px-2 py-2">
              <button
                type="button"
                onClick={closeEncounterModal}
                className="flex h-10 w-10 items-center justify-center rounded-full text-[color:var(--quest-muted)] hover:bg-white/10 hover:text-[color:var(--quest-text)]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="quest-scroll max-h-[70vh] min-h-0 flex-1 overflow-y-auto overscroll-contain sm:max-h-[80vh]">
              {!currentEncounter ? (
                <p className="p-6 text-center text-sm text-[color:var(--quest-muted)]">Loading encounter…</p>
              ) : (
                <EncounterDetailView
                  encounter={currentEncounter}
                  answer={encounterInteraction.answer}
                  onAnswerChange={encounterInteraction.setAnswer}
                  onEngage={() => void encounterInteraction.engage()}
                  onResolve={() => void encounterInteraction.resolve()}
                  isBusy={encounterInteraction.isBusy}
                  canEngage={encounterInteraction.canEngage}
                  canResolve={encounterInteraction.canResolve}
                />
              )}
            </div>
          </div>
        </div>
      ) : null}

      {ghostState.isGhostLayerActive && selectedGhostPoi && !selectedQuestId && !selectedEncounterId ? (
        <GhostPoiSheet
          poi={selectedGhostPoi}
          identity={ghostState.identity.data}
          ritualInteraction={selectedGhostPoiInteraction}
          questCompatibilities={ghostState.questCompatibilities}
          onClose={() => ghostState.clearSelectedPoi()}
          onCheckIn={selectedGhostPoi.kind === "ritual" ? handleGhostRitualCheckIn : undefined}
        />
      ) : null}

      {selectedMapPlayer ? (
        <div className="pointer-events-auto fixed inset-0 z-[86] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Player detail">
          <button
            type="button"
            aria-label="Close player detail"
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setSelectedMapPlayerId(null)}
          />
          <section className="quest-glass-strong relative z-[87] w-full max-w-sm rounded-3xl p-5 shadow-2xl">
            <button
              type="button"
              onClick={() => setSelectedMapPlayerId(null)}
              className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-[color:var(--quest-muted)] transition hover:bg-white/10 hover:text-[color:var(--quest-text)]"
              aria-label="Close"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M17.3 5.3a1 1 0 0 1 1.4 1.4L13.41 12l5.3 5.3a1 1 0 0 1-1.42 1.4L12 13.41l-5.3 5.3a1 1 0 1 1-1.4-1.42L10.59 12l-5.3-5.3a1 1 0 0 1 1.42-1.4L12 10.59l5.3-5.3Z" />
              </svg>
            </button>
            <div className="flex items-center gap-4">
              <img
                src={selectedMapPlayer.avatarImageUrl ?? avatarPlaceholderUrl(selectedMapPlayer.walletAddress ?? selectedMapPlayer.playerId)}
                alt=""
                className="h-16 w-16 rounded-full object-cover ring-2 ring-[color:var(--quest-accent)]/30"
              />
              <div className="min-w-0 flex-1 pr-8">
                <p className="text-lg font-bold text-[color:var(--quest-text)]">{selectedMapPlayer.nickname}</p>
                <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
                  {selectedMapPlayer.walletAddress
                    ? `${selectedMapPlayer.walletAddress.slice(0, 8)}…${selectedMapPlayer.walletAddress.slice(-4)}`
                    : selectedMapPlayer.playerId}
                </p>
                <p className="mt-1 text-xs text-[color:var(--quest-muted)]">
                  ~{Math.round(
                    distanceMeters(simulation.playerPosition, {
                      latitude: selectedMapPlayer.latitude,
                      longitude: selectedMapPlayer.longitude
                    })
                  )}{" "}
                  m away
                </p>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedMapPlayerId(null)}
                className="quest-secondary rounded-2xl py-3"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!hasActiveProfile) {
                    setSelectedMapPlayerId(null);
                    setLoginDismissed(false);
                    return;
                  }
                  if (!selectedMapPlayer.walletAddress) {
                    return;
                  }
                  setSelectedMapPlayerId(null);
                  setSelectedPeer(selectedMapPlayer.walletAddress);
                  showPanel("messages", { open: true, chatThread: true });
                }}
                disabled={!selectedMapPlayer.walletAddress}
                className="quest-primary rounded-2xl py-3"
              >
                {hasActiveProfile ? "Write message" : "Create profile"}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      <footer className="pointer-events-none fixed bottom-0 left-0 right-0 z-[80] flex justify-center pb-[calc(24px+env(safe-area-inset-bottom))] pt-2">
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
