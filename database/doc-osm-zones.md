# OSM-aware zone polygons (optional pipeline)

Zóny se ve výchozím seedu generují jako **zaoblené polygony** kolem středu (`buildZonePolygonGeoJson` v `database/seed.ts`), uložené v `zone_geometries.polygon_json`, aby server i mapa sdílely stejný tvar (point-in-polygon, překryvy odměn).

## Cíl fáze OSM

1. Stáhnout multipolygony vody / neprůchodných ploch v bboxu (Plzeň) — např. **Overpass API**.
2. Pro každou seed zónu: kruh nebo blob **odečíst od vody** (`@turf/difference` nebo PostGIS `ST_Difference`).
3. Výsledek zapsat do `zone_geometries.polygon_json` (`geometry_kind = 'polygon'`).

## Příklad Overpass (vodní plochy)

```text
[out:json][timeout:120];
(
  way["natural"="water"](49.70,13.30,49.80,13.45);
  way["waterway"="riverbank"](49.70,13.30,49.80,13.45);
  relation["natural"="water"](49.70,13.30,49.80,13.45);
);
out geom;
```

Export do GeoJSON (osmtogeojson / overpass-turbo), uložit např. jako `data/plzen-osm-water.geojson`.

## Skript

`scripts/osm-clip-zones.mjs` — zástupce; po `npm i @turf/turf` lze doplnit načtení zón z DB, buffer kolem středu a `turf.difference` proti sjednocené vodní geometrii.
