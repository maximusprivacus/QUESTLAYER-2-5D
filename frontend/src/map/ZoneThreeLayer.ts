import maplibregl from "maplibre-gl";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";

import {
  THREELAYER_MAX_NEAR_QUEST_PINS,
  THREELAYER_MAX_NEAR_ZONES,
  THREELAYER_NEAR_RADIUS_M,
  THREELAYER_REBUILD_GRID
} from "../game/constants";
import type {
  Coordinates,
  MapPlayerPresence,
  QuestSummary,
  ZoneSummary
} from "../game/types";
import { distanceMeters } from "../utils/geo";

const QUEST_DEDUP_DISTANCE_M = 5;
const GHOST_BODY_RADIUS = 7.2;
const MAX_NEARBY_PLAYER_MODELS = 24;

type DisposableResource = {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
};

type AnimNode = {
  object: THREE.Object3D;
  ry: number;
  phase: number;
};

type ModelAssetKey = "zoneTree" | "zoneFountain" | "nearbyChicken";

type LoadedModelAsset = {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
};

type PreparedModelInstance = {
  root: THREE.Group;
  mixer?: THREE.AnimationMixer;
};

type ModelAssetConfig = {
  urls: string[];
  targetHeight: number;
  pitchOffset: number;
  yawOffset: number;
  preferredAnimations?: string[];
};

interface QuestPinData {
  questId: string;
  latitude: number;
  longitude: number;
  isMoney: boolean;
  atZoneCenter: boolean;
}

const MODEL_ASSETS: Record<ModelAssetKey, ModelAssetConfig> = {
  zoneTree: {
    urls: ["/public/models/Tree.glb"],
    targetHeight: 26,
    pitchOffset: Math.PI / 2,
    yawOffset: 0
  },
  zoneFountain: {
    urls: ["/public/models/fountain-small.glb"],
    targetHeight: 22,
    pitchOffset: Math.PI / 2,
    yawOffset: 0
  },
  nearbyChicken: {
    urls: ["/public/models/Chicken.glb"],
    targetHeight: 10,
    pitchOffset: Math.PI / 2,
    yawOffset: 0,
    preferredAnimations: ["walk", "run", "idle"]
  }
};

const sharedLoader = new GLTFLoader();
const sharedModelCache = new Map<ModelAssetKey, Promise<LoadedModelAsset | null>>();

function hashId(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function mulberry32Inline(seed: number) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function zoneTierColor3D(zone: ZoneSummary): number {
  switch (zone.sizeTier) {
    case "S": return 0x2dd4bf;
    case "M": return 0x60a5fa;
    case "L": return 0xf59e0b;
    case "XL": return 0xf472b6;
    default: return 0x60a5fa;
  }
}

function zonePrimaryColor(zone: ZoneSummary): number {
  if (zone.zoneKind === "event") {
    return 0xf5b341;
  }
  if (zone.zoneKind === "staker_gate") {
    return 0xc084fc;
  }
  return 0x67c8ff;
}

function questPrimaryColor(isMoney: boolean): number {
  return isMoney ? 0xf5b341 : 0xa78bfa;
}

function zoneModelScale(zone: ZoneSummary) {
  switch (zone.sizeTier) {
    case "S":
      return 1;
    case "M":
      return 1.55;
    case "L":
      return 2.2;
    case "XL":
      return 3;
    default: {
      const normalized = Math.max(0, Math.min(1, (zone.radius - 60) / 340));
      return 1 + normalized * 2;
    }
  }
}

function createZoneBeaconGeometry(): THREE.BoxGeometry {
  return new THREE.BoxGeometry(12, 12, 12);
}

type ZoneRingMap = Map<string, number[][]>;

function buildGhostLocalGroup(disposable: DisposableResource[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "ghostAvatar";
  const r = GHOST_BODY_RADIUS;

  const bodyMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

  const cylinder = new THREE.CylinderGeometry(r * 0.85, r * 0.92, r * 1.4, 20);
  const body = new THREE.Mesh(cylinder, bodyMat);
  body.position.z = r * 0.65;
  group.add(body);

  const dome = new THREE.SphereGeometry(r * 0.88, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const cap = new THREE.Mesh(dome, bodyMat);
  cap.position.z = r * 1.32;
  group.add(cap);

  const eyeGeo = new THREE.SphereGeometry(1.2, 12, 8);
  const pupilGeo = new THREE.SphereGeometry(0.55, 8, 6);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 1.8, r * 0.52, r * 1.08);
    group.add(eye);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * 1.8, r * 0.65, r * 1.08);
    group.add(pupil);
  }

  const shadowGeo = new THREE.CircleGeometry(r * 1.1, 24);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.18,
    depthWrite: false
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.z = 0.1;
  shadow.name = "ghostShadow";
  group.add(shadow);

  disposable.push(
    { geometry: cylinder, material: bodyMat },
    { geometry: dome, material: bodyMat },
    { geometry: eyeGeo, material: eyeMat },
    { geometry: pupilGeo, material: pupilMat },
    { geometry: shadowGeo, material: shadowMat }
  );

  return group;
}

function applyMercatorPlacement(
  root: THREE.Object3D,
  position: Coordinates,
  altitudeMeters = 0,
  map?: maplibregl.Map
) {
  let elevation = altitudeMeters;
  if (map) {
    const terrainElev = map.queryTerrainElevation?.(
      { lng: position.longitude, lat: position.latitude }
    );
    if (terrainElev != null) elevation += terrainElev;
  }
  const mercator = maplibregl.MercatorCoordinate.fromLngLat(
    { lng: position.longitude, lat: position.latitude },
    elevation
  );
  const scale = mercator.meterInMercatorCoordinateUnits();
  root.position.set(mercator.x, mercator.y, mercator.z);
  root.scale.set(scale, -scale, scale);
}

/**
 * Convert any PBR material (MeshStandardMaterial, MeshPhongMaterial, etc.)
 * to MeshBasicMaterial to avoid shader compilation crashes in Three.js r170+
 * when sharing a WebGL context with MapLibre.
 */
function downgradeToBasicMaterial(material: THREE.Material): THREE.MeshBasicMaterial {
  const src = material as THREE.Material & {
    color?: THREE.Color;
    map?: THREE.Texture | null;
    transparent?: boolean;
    opacity?: number;
    alphaTest?: number;
    side?: THREE.Side;
  };

  const basic = new THREE.MeshBasicMaterial({
    color: src.color ? src.color.clone() : 0xcccccc,
    map: src.map ?? null,
    transparent: src.transparent ?? false,
    opacity: src.opacity ?? 1,
    alphaTest: src.alphaTest ?? 0,
    side: src.side ?? THREE.FrontSide,
    depthWrite: !(src.transparent ?? false),
    depthTest: true
  });

  if (basic.map) {
    basic.map.colorSpace = THREE.SRGBColorSpace;
    basic.map.generateMipmaps = true;
    basic.map.minFilter = THREE.LinearMipmapLinearFilter;
    basic.map.magFilter = THREE.LinearFilter;
    basic.map.needsUpdate = true;
  }

  return basic;
}

function sanitizeObject(root: THREE.Object3D) {
  root.traverse((entry) => {
    entry.frustumCulled = false;
    if (entry instanceof THREE.Mesh) {
      if (Array.isArray(entry.material)) {
        entry.material = entry.material.map((m: THREE.Material) =>
          m instanceof THREE.MeshBasicMaterial ? m : downgradeToBasicMaterial(m)
        );
      } else if (entry.material && !(entry.material instanceof THREE.MeshBasicMaterial)) {
        entry.material = downgradeToBasicMaterial(entry.material);
      }
    }
  });
}

function pickAnimationClip(
  animations: THREE.AnimationClip[],
  preferredNames: string[] | undefined
): THREE.AnimationClip | null {
  if (animations.length === 0) {
    return null;
  }
  if (!preferredNames || preferredNames.length === 0) {
    return animations[0] ?? null;
  }
  const lowered = preferredNames.map((name) => name.toLowerCase());
  for (const clip of animations) {
    const name = clip.name.toLowerCase();
    if (lowered.some((term) => name.includes(term))) {
      return clip;
    }
  }
  return animations[0] ?? null;
}

async function loadAssetModel(key: ModelAssetKey): Promise<LoadedModelAsset | null> {
  const cached = sharedModelCache.get(key);
  if (cached) {
    return cached;
  }

  const promise = (async () => {
    for (const url of MODEL_ASSETS[key].urls) {
      try {
        const gltf = await sharedLoader.loadAsync(url);
        return {
          scene: gltf.scene,
          animations: gltf.animations ?? []
        };
      } catch (error) {
        console.warn(`[ZoneThreeLayer] Failed to load model ${url}`, error);
      }
    }
    return null;
  })();

  sharedModelCache.set(key, promise);
  return promise;
}

function normalizeModelInstance(root: THREE.Object3D, targetHeight: number) {
  root.updateMatrixWorld(true);
  let bounds = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  bounds.getSize(size);
  const height = size.z || size.y || 1;
  const scale = targetHeight / height;
  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);

  bounds = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  bounds.getCenter(center);
  root.position.x -= center.x;
  root.position.y -= center.y;
  root.position.z -= bounds.min.z;
}

export class ZoneThreeLayer implements maplibregl.CustomLayerInterface {
  id = "questlayer-3d-zones";
  type: "custom" = "custom";
  renderingMode: "3d" = "3d";

  private camera = new THREE.Camera();
  private scene = new THREE.Scene();
  private renderer?: THREE.WebGLRenderer;
  private map?: maplibregl.Map;

  private zones: ZoneSummary[] = [];
  private zoneRings: ZoneRingMap = new Map();
  private questPins: QuestPinData[] = [];
  private nearbyPlayers: MapPlayerPresence[] = [];
  private playerPos: Coordinates;
  private lastRebuildKey = "";
  private lastRenderAt = performance.now();

  private animNodes: AnimNode[] = [];
  private detailRoots: THREE.Object3D[] = [];
  private detailDisposable: DisposableResource[] = [];
  private persistentDisposable: DisposableResource[] = [];
  private zoneParticles: { points: THREE.Points; basePositions: Float32Array; zonePos: Coordinates }[] = [];

  private playerRoot = new THREE.Group();
  private nearbyPlayerRoots: THREE.Object3D[] = [];
  private nearbyPlayerMixers: THREE.AnimationMixer[] = [];
  private playerLastPos: Coordinates | null = null;

  private loadedAssets: Partial<Record<ModelAssetKey, LoadedModelAsset | null>> = {};
  private disposed = false;

  constructor(
    zones: ZoneSummary[],
    playerPos: Coordinates,
    nearbyPlayers: MapPlayerPresence[] = []
  ) {
    this.zones = zones;
    this.questPins = this.extractQuestPins(zones, []);
    this.playerPos = playerPos;
    this.nearbyPlayers = nearbyPlayers;

    this.scene.add(this.playerRoot);
    this.refreshPlayerVisual();
    this.syncPlayerTransform();

    for (const key of Object.keys(MODEL_ASSETS) as ModelAssetKey[]) {
      void this.loadAsset(key);
    }
  }

  private async loadAsset(key: ModelAssetKey) {
    const asset = await loadAssetModel(key);
    if (this.disposed) {
      return;
    }
    this.loadedAssets[key] = asset;

    if (key === "nearbyChicken") {
      this.rebuildNearbyPlayers();
    } else {
      this.buildDetailMeshes();
    }

    this.map?.triggerRepaint();
  }

  private extractQuestPins(
    zones: ZoneSummary[],
    standaloneQuests: QuestSummary[]
  ): QuestPinData[] {
    const pins: QuestPinData[] = [];
    const seen = new Set<string>();

    for (const zone of zones) {
      for (const quest of zone.quests) {
        if (seen.has(quest.questId)) continue;
        seen.add(quest.questId);

        const hasOwnLocation =
          quest.locationLatitude != null && quest.locationLongitude != null;
        const latitude = hasOwnLocation ? quest.locationLatitude! : zone.latitude;
        const longitude = hasOwnLocation ? quest.locationLongitude! : zone.longitude;
        const atCenter =
          !hasOwnLocation ||
          distanceMeters(
            { latitude, longitude },
            { latitude: zone.latitude, longitude: zone.longitude }
          ) < QUEST_DEDUP_DISTANCE_M;

        pins.push({
          questId: quest.questId,
          latitude,
          longitude,
          isMoney: quest.questCategory === "money",
          atZoneCenter: atCenter
        });
      }
    }

    for (const quest of standaloneQuests) {
      if (seen.has(quest.questId)) continue;
      if (quest.locationLatitude == null || quest.locationLongitude == null) continue;
      seen.add(quest.questId);
      pins.push({
        questId: quest.questId,
        latitude: quest.locationLatitude,
        longitude: quest.locationLongitude,
        isMoney: quest.questCategory === "money",
        atZoneCenter: false
      });
    }

    return pins;
  }

  private disposeResource({ geometry, material }: DisposableResource) {
    const mat = material as THREE.Material & { map?: THREE.Texture | null };
    if (mat.map) {
      mat.map = null;
    }
    material.dispose();
    geometry.dispose();
  }

  private clearDetailMeshes() {
    for (const root of this.detailRoots) {
      this.scene.remove(root);
    }
    this.detailRoots = [];
    this.animNodes = [];
    for (const { points } of this.zoneParticles) {
      this.scene.remove(points);
      points.geometry.dispose();
      (points.material as THREE.Material).dispose();
    }
    this.zoneParticles = [];
    for (const resource of this.detailDisposable) {
      this.disposeResource(resource);
    }
    this.detailDisposable = [];
  }

  private clearNearbyPlayers() {
    for (const root of this.nearbyPlayerRoots) {
      this.scene.remove(root);
    }
    this.nearbyPlayerRoots = [];
    for (const mixer of this.nearbyPlayerMixers) {
      mixer.stopAllAction();
    }
    this.nearbyPlayerMixers = [];
  }

  private computeRebuildKey(
    nearZones: ZoneSummary[],
    nearQuests: QuestPinData[],
    player: Coordinates
  ) {
    const gridLat = Math.round(player.latitude / THREELAYER_REBUILD_GRID);
    const gridLng = Math.round(player.longitude / THREELAYER_REBUILD_GRID);
    const zoneIds = nearZones.map((zone) => zone.zoneId).sort().join(",");
    const questIds = nearQuests.map((quest) => quest.questId).sort().join(",");
    return `${zoneIds}|${questIds}|${gridLat},${gridLng}`;
  }

  private pickNearZones(): ZoneSummary[] {
    return this.zones
      .map((zone) => ({
        zone,
        distance: distanceMeters(this.playerPos, {
          latitude: zone.latitude,
          longitude: zone.longitude
        })
      }))
      .filter((entry) => entry.distance <= THREELAYER_NEAR_RADIUS_M)
      .sort((left, right) => left.distance - right.distance)
      .slice(0, THREELAYER_MAX_NEAR_ZONES)
      .map((entry) => entry.zone);
  }

  private pickNearQuestPins(): QuestPinData[] {
    return this.questPins
      .map((quest) => ({
        quest,
        distance: distanceMeters(this.playerPos, {
          latitude: quest.latitude,
          longitude: quest.longitude
        })
      }))
      .filter((entry) => entry.distance <= THREELAYER_NEAR_RADIUS_M)
      .sort((left, right) => left.distance - right.distance)
      .slice(0, THREELAYER_MAX_NEAR_QUEST_PINS)
      .map((entry) => entry.quest);
  }

  private pickNearNearbyPlayers(): MapPlayerPresence[] {
    return this.nearbyPlayers
      .map((player) => ({
        player,
        distance: distanceMeters(this.playerPos, {
          latitude: player.latitude,
          longitude: player.longitude
        })
      }))
      .filter((entry) => entry.distance <= THREELAYER_NEAR_RADIUS_M)
      .sort((left, right) => left.distance - right.distance)
      .slice(0, MAX_NEARBY_PLAYER_MODELS)
      .map((entry) => entry.player);
  }

  private prepareModelInstance(key: ModelAssetKey): PreparedModelInstance | null {
    const asset = this.loadedAssets[key];
    if (!asset) {
      return null;
    }

    const clonedScene = cloneSkeleton(asset.scene) as THREE.Group;
    sanitizeObject(clonedScene);

    const root = new THREE.Group();
    root.add(clonedScene);

    clonedScene.rotation.x = MODEL_ASSETS[key].pitchOffset;
    clonedScene.rotation.z = MODEL_ASSETS[key].yawOffset;
    normalizeModelInstance(clonedScene, MODEL_ASSETS[key].targetHeight);

    const clip = pickAnimationClip(asset.animations, MODEL_ASSETS[key].preferredAnimations);
    if (!clip) {
      return { root };
    }

    const mixer = new THREE.AnimationMixer(clonedScene);
    const action = mixer.clipAction(clip);
    action.reset().play();

    return { root, mixer };
  }

  private refreshPlayerVisual() {
    this.playerRoot.clear();
    const ghost = buildGhostLocalGroup(this.persistentDisposable);
    this.playerRoot.add(ghost);
  }

  private syncPlayerTransform() {
    applyMercatorPlacement(this.playerRoot, this.playerPos, 0, this.map);
    this.playerRoot.rotation.x = 0;
    this.playerRoot.rotation.y = 0;
    this.playerRoot.rotation.z = 0;
  }

  private zoneModelKey(zone: ZoneSummary): ModelAssetKey {
    return zone.zoneKind === "standard" || zone.zoneKind == null
      ? "zoneTree"
      : "zoneFountain";
  }

  private createZoneRoot(zone: ZoneSummary) {
    const root = new THREE.Group();
    applyMercatorPlacement(root, {
      latitude: zone.latitude,
      longitude: zone.longitude
    }, 0, this.map);

    const prepared = this.prepareModelInstance(this.zoneModelKey(zone));
    if (prepared) {
      prepared.root.scale.multiplyScalar(zoneModelScale(zone));
      prepared.root.rotation.z = ((hashId(zone.zoneId) % 360) * Math.PI) / 180;
      root.add(prepared.root);
      this.detailRoots.push(root);
      this.scene.add(root);
      return;
    }

    const scale = zoneModelScale(zone);
    const height = Math.max(18, Math.min(28, zone.radius * 0.2 + 14)) * scale;
    const geometry = createZoneBeaconGeometry();
    const material = new THREE.MeshBasicMaterial({
      color: zonePrimaryColor(zone)
    });
    const beacon = new THREE.Mesh(geometry, material);
    beacon.scale.setScalar(scale);
    beacon.position.set(0, 0, height);
    root.add(beacon);

    this.detailRoots.push(root);
    this.detailDisposable.push({ geometry, material });
    this.animNodes.push({
      object: beacon,
      ry: 0.32,
      phase: hashId(zone.zoneId) * 0.01
    });
    this.scene.add(root);
  }

  private createQuestRoot(pin: QuestPinData) {
    const root = new THREE.Group();
    applyMercatorPlacement(root, {
      latitude: pin.latitude,
      longitude: pin.longitude
    }, 0, this.map);

    const seed = hashId(pin.questId + "qp");
    let offsetEast = 0;
    let offsetNorth = 0;
    let height = 18;
    if (pin.atZoneCenter) {
      const angle = (seed % 360) * (Math.PI / 180);
      const orbitRadius = 20;
      offsetEast = Math.cos(angle) * orbitRadius;
      offsetNorth = Math.sin(angle) * orbitRadius;
      height = 14 + (seed % 6);
    }

    const geometry = new THREE.OctahedronGeometry(5.2, 0);
    const material = new THREE.MeshBasicMaterial({
      color: questPrimaryColor(pin.isMoney)
    });
    const questMesh = new THREE.Mesh(geometry, material);
    questMesh.position.set(offsetEast, offsetNorth, height);
    root.add(questMesh);

    this.detailRoots.push(root);
    this.detailDisposable.push({ geometry, material });
    this.animNodes.push({
      object: questMesh,
      ry: 0.6,
      phase: seed * 0.01
    });
    this.scene.add(root);
  }

  private buildDetailMeshes() {
    const nearZones = this.pickNearZones();
    const nearQuests = this.pickNearQuestPins();
    const rebuildKey = this.computeRebuildKey(nearZones, nearQuests, this.playerPos);
    if (rebuildKey === this.lastRebuildKey) {
      return;
    }

    this.lastRebuildKey = rebuildKey;
    this.clearDetailMeshes();

    if (process.env.NODE_ENV === "development") {
      // eslint-disable-next-line no-console -- temporary 3D diagnostics
      console.debug(
        `[ZoneThreeLayer] nearZones=${nearZones.length}, nearQuests=${nearQuests.length}, nearbyPlayers=${this.nearbyPlayers.length}`
      );
    }

    for (const zone of nearZones) {
      this.createZoneRoot(zone);
      if (zone.quests.length > 0) {
        this.createZoneParticles(zone);
      }
    }
    for (const quest of nearQuests) {
      this.createQuestRoot(quest);
    }
  }

  private createZoneParticles(zone: ZoneSummary) {
    const count = Math.min(8 + zone.quests.length * 3, 24);
    const positions = new Float32Array(count * 3);
    const rng = mulberry32Inline(hashId(zone.zoneId + "ptcl"));
    const spread = Math.max(20, zone.radius * 0.3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() - 0.5) * spread * 2;
      positions[i * 3 + 1] = (rng() - 0.5) * spread * 2;
      positions[i * 3 + 2] = 10 + rng() * 30;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));

    const color = zoneTierColor3D(zone);
    const mat = new THREE.PointsMaterial({
      size: 6,
      color,
      transparent: true,
      opacity: 0.6,
      sizeAttenuation: false,
      depthWrite: false
    });

    const points = new THREE.Points(geo, mat);
    applyMercatorPlacement(points, {
      latitude: zone.latitude,
      longitude: zone.longitude
    }, 0, this.map);

    this.scene.add(points);
    this.zoneParticles.push({
      points,
      basePositions: new Float32Array(positions),
      zonePos: { latitude: zone.latitude, longitude: zone.longitude }
    });
  }

  private rebuildNearbyPlayers() {
    this.clearNearbyPlayers();
    const nearPlayers = this.pickNearNearbyPlayers();
    const asset = this.loadedAssets.nearbyChicken;
    if (!asset) {
      return;
    }

    for (const player of nearPlayers) {
      const prepared = this.prepareModelInstance("nearbyChicken");
      if (!prepared) {
        continue;
      }

      const root = new THREE.Group();
      applyMercatorPlacement(root, {
        latitude: player.latitude,
        longitude: player.longitude
      }, 0, this.map);
      root.rotation.z = -THREE.MathUtils.degToRad(player.heading ?? 0);
      root.add(prepared.root);

      this.nearbyPlayerRoots.push(root);
      if (prepared.mixer) {
        this.nearbyPlayerMixers.push(prepared.mixer);
      }
      this.scene.add(root);
    }
  }

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;

    const savedProgram = gl.getParameter(gl.CURRENT_PROGRAM);
    const savedVAO = (gl as WebGL2RenderingContext).getParameter?.(
      (gl as WebGL2RenderingContext).VERTEX_ARRAY_BINDING
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl
    });
    this.renderer.autoClear = false;
    this.renderer.sortObjects = true;

    gl.useProgram(savedProgram);
    if (savedVAO !== undefined) {
      (gl as WebGL2RenderingContext).bindVertexArray?.(savedVAO);
    }

    this.lastRebuildKey = "";
    this.lastRenderAt = performance.now();
    this.refreshPlayerVisual();
    this.syncPlayerTransform();
    this.buildDetailMeshes();
    this.rebuildNearbyPlayers();
    this.map?.triggerRepaint();
  }

  onRemove() {
    this.disposed = true;
    this.clearDetailMeshes();
    this.clearNearbyPlayers();
    for (const resource of this.persistentDisposable) {
      this.disposeResource(resource);
    }
    this.persistentDisposable = [];
    this.scene.remove(this.playerRoot);
    this.renderer?.dispose();
    this.renderer = undefined;
    this.map = undefined;
  }

  render(
    _gl: WebGLRenderingContext | WebGL2RenderingContext,
    options: maplibregl.CustomRenderMethodInput
  ) {
    if (!this.renderer) {
      return;
    }

    const now = performance.now();
    const delta = Math.min((now - this.lastRenderAt) / 1000, 0.05);
    this.lastRenderAt = now;

    for (const { object, ry, phase } of this.animNodes) {
      object.rotation.x = 0;
      object.rotation.z = 0;
      object.rotation.y = now * 0.001 * ry + phase;
    }

    const ghostGroup = this.playerRoot.getObjectByName("ghostAvatar");
    if (ghostGroup) {
      const bob = Math.sin(now * 0.002) * 1.8;
      ghostGroup.position.z = bob;
    }

    for (const { points, basePositions } of this.zoneParticles) {
      const posAttr = points.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const count = arr.length / 3;
      for (let i = 0; i < count; i++) {
        arr[i * 3 + 2] = basePositions[i * 3 + 2] + Math.sin(now * 0.0015 + i * 1.7) * 4;
      }
      posAttr.needsUpdate = true;
    }

    for (const mixer of this.nearbyPlayerMixers) {
      mixer.update(delta);
    }

    const projectionData = options.defaultProjectionData as
      | { mainMatrix?: ArrayLike<number> }
      | undefined;
    const matrixInput = projectionData?.mainMatrix ?? options.modelViewProjectionMatrix;
    this.camera.projectionMatrix = new THREE.Matrix4().fromArray(Array.from(matrixInput));

    const gl = _gl as WebGL2RenderingContext;
    const savedProgram = gl.getParameter(gl.CURRENT_PROGRAM);
    const savedVAO = gl.getParameter?.(gl.VERTEX_ARRAY_BINDING);

    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);

    gl.useProgram(savedProgram);
    if (savedVAO !== undefined) {
      gl.bindVertexArray?.(savedVAO);
    }

    this.map?.triggerRepaint();
  }

  setData(
    zones: ZoneSummary[],
    standaloneQuests: QuestSummary[],
    playerPosition: Coordinates,
    nearbyPlayers: MapPlayerPresence[] = this.nearbyPlayers,
    zoneRings?: ZoneRingMap
  ) {
    this.zones = zones;
    if (zoneRings) this.zoneRings = zoneRings;
    this.questPins = this.extractQuestPins(zones, standaloneQuests);
    this.nearbyPlayers = nearbyPlayers;
    this.playerPos = playerPosition;
    this.syncPlayerTransform();
    if (!this.renderer) {
      return;
    }
    this.buildDetailMeshes();
    this.rebuildNearbyPlayers();
    this.map?.triggerRepaint();
  }

  updatePlayerPosition(position: Coordinates) {
    this.playerLastPos = this.playerPos;
    this.playerPos = position;
    this.syncPlayerTransform();
    this.map?.triggerRepaint();
  }

  /** @deprecated Use setData instead */
  setZones(zones: ZoneSummary[], playerPosition: Coordinates) {
    this.setData(zones, [], playerPosition, this.nearbyPlayers);
  }
}
