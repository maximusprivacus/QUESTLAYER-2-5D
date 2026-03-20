import type {
  PlaceActivitySummaryDTO,
  PlaceFollowableOverlayDTO,
  PlaceLatestMediaPreviewDTO,
  PlaceSocialMetadataDTO
} from "../../../shared/dto/index.js";
import type { PlaceSummary } from "../types/domain.js";
import type { ExternalPlaceOverlayPayload } from "./externalPlaceOverlayAdapter.js";

function mapActivitySummary(
  value: Record<string, unknown> | null
): PlaceActivitySummaryDTO | null {
  if (!value) {
    return null;
  }

  const topicSlugs = Array.isArray(value.topicSlugs)
    ? value.topicSlugs.map((entry) => String(entry))
    : [];

  return {
    recentActivityAt:
      value.recentActivityAt === null || value.recentActivityAt === undefined
        ? null
        : String(value.recentActivityAt),
    postCount:
      value.postCount === null || value.postCount === undefined ? null : Number(value.postCount),
    collectionCount:
      value.collectionCount === null || value.collectionCount === undefined
        ? null
        : Number(value.collectionCount),
    topicSlugs
  };
}

function mapLatestMediaPreview(
  value: Record<string, unknown> | null
): PlaceLatestMediaPreviewDTO | null {
  if (!value || typeof value.latestMediaPreview !== "object" || value.latestMediaPreview === null) {
    return null;
  }

  const preview = value.latestMediaPreview as Record<string, unknown>;
  return {
    mediaKind:
      preview.mediaKind === "image" || preview.mediaKind === "video"
        ? preview.mediaKind
        : null,
    url: preview.url === null || preview.url === undefined ? null : String(preview.url),
    thumbnailUrl:
      preview.thumbnailUrl === null || preview.thumbnailUrl === undefined
        ? null
        : String(preview.thumbnailUrl)
  };
}

function mapCuratorRefs(value: Record<string, unknown> | null) {
  const rawCuratorRefs = value && Array.isArray(value.curatorRefs) ? value.curatorRefs : [];

  return rawCuratorRefs
    .map((entry) => {
      if (typeof entry === "string") {
        return {
          entityType: "profile" as const,
          entityId: entry
        };
      }
      if (!entry || typeof entry !== "object") {
        return null;
      }
      const ref = entry as Record<string, unknown>;
      if (!ref.entityId) {
        return null;
      }
      return {
        entityType: ref.entityType === "profile" ? "profile" : "profile",
        entityId: String(ref.entityId),
        layerId: ref.layerId === null || ref.layerId === undefined ? undefined : String(ref.layerId)
      };
    })
    .filter((entry): entry is { entityType: "profile"; entityId: string; layerId?: string } => entry !== null);
}

function mapIntrinsicOverlay(
  place: PlaceSummary,
  activitySummary: PlaceActivitySummaryDTO | null
): PlaceFollowableOverlayDTO | null {
  const latestMediaPreview = mapLatestMediaPreview(place.activitySummaryJson);
  const externalSurfaceHints = Array.isArray(place.externalRefsJson?.externalSurfaceHints)
    ? place.externalRefsJson.externalSurfaceHints.map((entry) => String(entry))
    : [];
  const hasExternalFeedRaw = place.externalRefsJson?.hasExternalFeed;
  const hasExternalFeed =
    typeof hasExternalFeedRaw === "boolean"
      ? hasExternalFeedRaw
      : place.syncOrigin
        ? false
        : null;
  const curatorRefs = mapCuratorRefs(place.externalRefsJson);
  const followerCountRaw =
    place.activitySummaryJson?.followerCount ?? place.externalRefsJson?.followerCount ?? null;
  const followerCount =
    followerCountRaw === null || followerCountRaw === undefined ? null : Number(followerCountRaw);

  if (
    !place.followableEnabled &&
    activitySummary === null &&
    latestMediaPreview === null &&
    curatorRefs.length === 0 &&
    followerCount === null &&
    hasExternalFeed === null &&
    externalSurfaceHints.length === 0
  ) {
    return null;
  }

  return {
    followerCount,
    recentActivityAt: activitySummary?.recentActivityAt ?? null,
    postCount: activitySummary?.postCount ?? null,
    collectionCount: activitySummary?.collectionCount ?? null,
    latestMediaPreview,
    curatorRefs,
    hasExternalFeed,
    externalSurfaceHints,
    source: null,
    updatedAt: null
  };
}

function mergeExternalOverlay(
  intrinsicOverlay: PlaceFollowableOverlayDTO | null,
  externalOverlay: ExternalPlaceOverlayPayload | null
): PlaceFollowableOverlayDTO | null {
  if (!intrinsicOverlay && !externalOverlay) {
    return null;
  }

  return {
    followerCount: externalOverlay?.followerCount ?? intrinsicOverlay?.followerCount ?? null,
    recentActivityAt: externalOverlay?.recentActivityAt ?? intrinsicOverlay?.recentActivityAt ?? null,
    postCount: externalOverlay?.postCount ?? intrinsicOverlay?.postCount ?? null,
    collectionCount: externalOverlay?.collectionCount ?? intrinsicOverlay?.collectionCount ?? null,
    latestMediaPreview: externalOverlay?.latestMediaPreview ?? intrinsicOverlay?.latestMediaPreview ?? null,
    curatorRefs: externalOverlay?.curatorRefs ?? intrinsicOverlay?.curatorRefs ?? [],
    hasExternalFeed: externalOverlay?.hasExternalFeed ?? intrinsicOverlay?.hasExternalFeed ?? null,
    externalSurfaceHints:
      externalOverlay?.externalSurfaceHints ?? intrinsicOverlay?.externalSurfaceHints ?? [],
    source: externalOverlay?.source ?? intrinsicOverlay?.source ?? null,
    updatedAt: externalOverlay?.updatedAt ?? intrinsicOverlay?.updatedAt ?? null
  };
}

export function mapPlaceSocialMetadata(
  place: PlaceSummary,
  externalOverlay: ExternalPlaceOverlayPayload | null = null
): PlaceSocialMetadataDTO {
  const activitySummary = mapActivitySummary(place.activitySummaryJson);
  const overlay = mergeExternalOverlay(mapIntrinsicOverlay(place, activitySummary), externalOverlay);
  return {
    followable: {
      enabled: externalOverlay?.followable.enabled ?? place.followableEnabled,
      slug: externalOverlay?.followable.slug ?? place.followableSlug,
      followerCount: overlay?.followerCount ?? null,
      recentActivityAt: overlay?.recentActivityAt ?? activitySummary?.recentActivityAt ?? null
    },
    syncOrigin: place.syncOrigin,
    externalRefs: place.externalRefsJson ?? {},
    coverImageUrl: place.coverImageUrl,
    activitySummary,
    overlay
  };
}
