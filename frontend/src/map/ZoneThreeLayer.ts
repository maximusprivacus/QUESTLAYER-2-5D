import maplibregl from "maplibre-gl";
import * as THREE from "three";

import { PLZEN_CENTER } from "../game/constants";
import type { Coordinates, ZoneSummary } from "../game/types";
import { distanceMeters, metersOffsetFromCenter } from "../utils/geo";

const NEAR_RADIUS_M = 5500;
const MAX_NEAR_ZONES = 48;
const REBUILD_GRID = 0.004;

const DEFAULT_GLYPHS = ["🎮", "🏛️", "🌲", "⭐", "🎯", "🗝️", "🏕️", "🧭"];

function hashId(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function glyphForZone(zone: ZoneSummary): string {
  const g = zone.poiGlyph?.trim();
  if (g) return g.slice(0, 4);
  return DEFAULT_GLYPHS[hashId(zone.zoneId) % DEFAULT_GLYPHS.length];
}

function shapeTypeForZone(zone: ZoneSummary): number {
  return hashId(zone.zoneId + "shape") % 4;
}

function makeGlyphTexture(glyph: string, cache: Map<string, THREE.CanvasTexture>): THREE.CanvasTexture {
  const cached = cache.get(glyph);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const t = new THREE.CanvasTexture(canvas);
    cache.set(glyph, t);
    return t;
  }

  const grd = ctx.createRadialGradient(
    size * 0.35,
    size * 0.3,
    size * 0.05,
    size * 0.5,
    size * 0.5,
    size * 0.55
  );
  grd.addColorStop(0, "rgba(120,200,255,0.95)");
  grd.addColorStop(0.45, "rgba(30,45,80,0.92)");
  grd.addColorStop(1, "rgba(8,12,24,0.96)");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  ctx.font = `${Math.floor(size * 0.42)}px "Apple Color Emoji","Segoe UI Emoji",system-ui,sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.fillText(glyph, size / 2, size / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cache.set(glyph, tex);
  return tex;
}

function createShapeGeometry(kind: number): THREE.BufferGeometry {
  switch (kind) {
    case 1:
      return new THREE.CylinderGeometry(5.5, 5.5, 1.8, 40);
    case 2:
      return new THREE.SphereGeometry(6.2, 20, 16);
    case 3:
      return new THREE.TetrahedronGeometry(7.5);
    default:
      return new THREE.BoxGeometry(9, 9, 9);
  }
}

type AnimMesh = {
  mesh: THREE.Mesh;
  rx: number;
  ry: number;
  phase: number;
};

export class ZoneThreeLayer implements maplibregl.CustomLayerInterface {
  id = "questlayer-3d-zones";
  type: "custom" = "custom";
  renderingMode: "3d" = "3d";

  private camera = new THREE.Camera();
  private scene = new THREE.Scene();
  private renderer?: THREE.WebGLRenderer;
  private map?: maplibregl.Map;
  private origin: maplibregl.MercatorCoordinate;
  private meterScale: number;
  private zones: ZoneSummary[];
  private playerPos: Coordinates;
  private lastRebuildKey = "";
  private animMeshes: AnimMesh[] = [];
  private disposable: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
  private textureCache = new Map<string, THREE.CanvasTexture>();

  constructor(zones: ZoneSummary[], playerPos: Coordinates = PLZEN_CENTER) {
    this.zones = zones;
    this.playerPos = playerPos;
    this.origin = maplibregl.MercatorCoordinate.fromLngLat(
      { lng: PLZEN_CENTER.longitude, lat: PLZEN_CENTER.latitude },
      0
    );
    this.meterScale = this.origin.meterInMercatorCoordinateUnits();
    this.scene.add(new THREE.HemisphereLight(0xa8d8ff, 0x0a0c14, 1.05));
    const key = new THREE.DirectionalLight(0xffffff, 0.85);
    key.position.set(80, 120, 140);
    this.scene.add(key);
    const pulse = new THREE.PointLight(0x6af0d2, 1.4, 420);
    pulse.position.set(0, 0, 95);
    this.scene.add(pulse);
  }

  private clearDetailMeshes() {
    for (const { mesh } of this.animMeshes) {
      this.scene.remove(mesh);
    }
    this.animMeshes = [];
    for (const d of this.disposable) {
      d.geometry.dispose();
      const m = d.material as THREE.MeshPhongMaterial;
      if (m.map) m.map = null;
      m.dispose();
    }
    this.disposable = [];
  }

  private computeRebuildKey(nearZones: ZoneSummary[], player: Coordinates): string {
    const gridLat = Math.round(player.latitude / REBUILD_GRID);
    const gridLng = Math.round(player.longitude / REBUILD_GRID);
    const ids = nearZones
      .map((z) => z.zoneId)
      .sort()
      .join(",");
    return `${ids}|${gridLat},${gridLng}|${nearZones.length}`;
  }

  private pickNearZones(): ZoneSummary[] {
    const withDist = this.zones
      .map((z) => ({
        z,
        d: distanceMeters(this.playerPos, { latitude: z.latitude, longitude: z.longitude })
      }))
      .filter((x) => x.d <= NEAR_RADIUS_M)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_NEAR_ZONES)
      .map((x) => x.z);
    return withDist;
  }

  private buildDetailMeshes() {
    const near = this.pickNearZones();
    const key = this.computeRebuildKey(near, this.playerPos);
    if (key === this.lastRebuildKey) {
      return;
    }
    this.lastRebuildKey = key;
    this.clearDetailMeshes();

    if (process.env.NODE_ENV === "development") {
      // eslint-disable-next-line no-console -- demo 3D diagnostics
      console.debug(
        `[ZoneThreeLayer] nearZones=${near.length} (≤${NEAR_RADIUS_M}m, max ${MAX_NEAR_ZONES}); total loaded=${this.zones.length}`
      );
    }

    near.forEach((zone) => {
      const { east, north } = metersOffsetFromCenter(PLZEN_CENTER, {
        latitude: zone.latitude,
        longitude: zone.longitude
      });
      const h = Math.max(14, Math.min(26, zone.radius * 0.18 + 12));
      const kind = shapeTypeForZone(zone);
      const geom = createShapeGeometry(kind);
      const glyph = glyphForZone(zone);
      const tex = makeGlyphTexture(glyph, this.textureCache);
      const mat = new THREE.MeshPhongMaterial({
        map: tex,
        transparent: true,
        opacity: 0.94,
        shininess: 48,
        specular: new THREE.Color(0x6688aa),
        emissive: new THREE.Color(0x050810),
        emissiveIntensity: 0.25
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(east, north, h);
      if (kind === 1) {
        mesh.rotation.x = Math.PI / 2;
      }
      this.scene.add(mesh);
      this.disposable.push({ geometry: geom, material: mat });
      this.animMeshes.push({
        mesh,
        rx: 0.35 + (hashId(zone.zoneId) % 100) * 0.002,
        ry: 0.55 + (hashId(zone.zoneId + "y") % 100) * 0.003,
        phase: hashId(zone.zoneId + "p") * 0.01
      });
    });
  }

  onAdd(map: maplibregl.Map, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl,
      antialias: true
    });
    this.renderer.autoClear = false;
    this.buildDetailMeshes();
  }

  render(
    _gl: WebGLRenderingContext | WebGL2RenderingContext,
    options: maplibregl.CustomRenderMethodInput
  ) {
    if (!this.renderer) {
      return;
    }

    const t = performance.now() * 0.001;

    for (const { mesh, rx, ry, phase } of this.animMeshes) {
      mesh.rotation.x = t * rx + phase;
      mesh.rotation.y = t * ry + phase * 1.7;
      mesh.rotation.z = t * 0.08 * rx;
    }

    const mercatorMatrix = new THREE.Matrix4().fromArray(options.modelViewProjectionMatrix);
    const rootMatrix = new THREE.Matrix4()
      .makeTranslation(this.origin.x, this.origin.y, this.origin.z)
      .scale(new THREE.Vector3(this.meterScale, -this.meterScale, this.meterScale));

    this.camera.projectionMatrix = mercatorMatrix.multiply(rootMatrix);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
    this.map?.triggerRepaint();
  }

  setZones(zones: ZoneSummary[], playerPosition: Coordinates) {
    this.zones = zones;
    this.playerPos = playerPosition;
    if (!this.renderer) {
      return;
    }
    this.buildDetailMeshes();
    this.map?.triggerRepaint();
  }
}
