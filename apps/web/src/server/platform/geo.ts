import { sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: [number, number][][];
}

/**
 * SQL value for a `geography` column from GeoJSON. Typed `never` because the
 * column's TypeScript data type is intentionally unusable (geography values
 * are only written and read through these helpers).
 */
export function geographyFromGeoJson(geojson: GeoJsonPolygon): never {
  return sql`extensions.st_geomfromgeojson(${JSON.stringify(geojson)})::extensions.geography` as never;
}

/** Selects a geography column back as parsed GeoJSON. */
export function geoJsonOf(column: AnyPgColumn): SQL<GeoJsonPolygon | null> {
  return sql`extensions.st_asgeojson(${column})::json`.mapWith((v: unknown) =>
    v == null ? null : ((typeof v === 'string' ? JSON.parse(v) : v) as GeoJsonPolygon),
  );
}

/** A point literal for distance / containment queries. */
export function pointSql(lat: number, lng: number): SQL {
  return sql`extensions.st_setsrid(extensions.st_makepoint(${lng}, ${lat}), 4326)::extensions.geography`;
}
