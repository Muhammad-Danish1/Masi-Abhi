/** Small geometry helpers for the area editor (no map vendor yet). */
export type Ring = [number, number][];
export type Polygon = { type: 'Polygon'; coordinates: Ring[] };

/** A closed ring of `points` around a centre, `radiusKm` out (lng/lat order, as GeoJSON). */
export function circle(lat: number, lng: number, radiusKm: number, points = 24): Polygon {
  const dLat = radiusKm / 110.574;
  const dLng = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  const ring: Ring = Array.from({ length: points }, (_, i) => {
    const a = (i / points) * 2 * Math.PI;
    return [round(lng + dLng * Math.cos(a)), round(lat + dLat * Math.sin(a))];
  });
  const first = ring[0];
  if (first) ring.push(first);
  return { type: 'Polygon', coordinates: [ring] };
}

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** Area of the outer ring in km² (equirectangular projection; fine at city scale). */
export function areaKm2(p: Polygon): number {
  const ring = p.coordinates[0] ?? [];
  if (ring.length < 4) return 0;
  const lat0 = ring.reduce((s, [, lat]) => s + lat, 0) / ring.length;
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110.574;
  let sum = 0;
  ring.slice(0, -1).forEach(([x1, y1], i) => {
    const [x2, y2] = ring[i + 1] ?? [x1, y1];
    sum += x1 * kx * (y2 * ky) - x2 * kx * (y1 * ky);
  });
  return Math.abs(sum) / 2;
}

/** Parses pasted GeoJSON (a Polygon, or a Feature with one); returns an error in words otherwise. */
export function parsePolygon(
  text: string,
): { ok: true; polygon: Polygon } | { ok: false; error: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'GeoJSON theek nahi — JSON parse nahi hua' };
  }
  const geom =
    (value as { type?: string; geometry?: unknown })?.type === 'Feature'
      ? (value as { geometry: unknown }).geometry
      : value;
  const g = geom as { type?: string; coordinates?: unknown };
  if (g?.type !== 'Polygon' || !Array.isArray(g.coordinates) || !Array.isArray(g.coordinates[0])) {
    return { ok: false, error: 'Sirf Polygon chahiye (type: "Polygon")' };
  }
  const ring = g.coordinates[0] as unknown[];
  if (ring.length < 4) return { ok: false, error: 'Kam az kam 3 points (aur band ring) chahiye' };
  for (const pt of ring) {
    if (
      !Array.isArray(pt) ||
      pt.length < 2 ||
      !pt.every((n) => typeof n === 'number' && Number.isFinite(n))
    ) {
      return { ok: false, error: 'Har point [lng, lat] number hona chahiye' };
    }
    const [lng = 0, lat = 0] = pt as number[];
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90)
      return { ok: false, error: 'Point dunya se bahar hai — [lng, lat] order check karein' };
  }
  const first = ring[0] as number[];
  const last = ring[ring.length - 1] as number[];
  if (first[0] !== last[0] || first[1] !== last[1])
    return { ok: false, error: 'Ring band karein — aakhri point pehle jaisa ho' };
  return {
    ok: true,
    polygon: {
      type: 'Polygon',
      coordinates: (g.coordinates as number[][][]).map((r) =>
        r.map(([a = 0, b = 0]) => [a, b] as [number, number]),
      ),
    },
  };
}

/** SVG path for a preview box of `w`×`h`, keeping the shape's proportions. */
export function previewPath(p: Polygon, w: number, h: number, pad = 16): string {
  const ring = p.coordinates[0] ?? [];
  if (ring.length === 0) return '';
  const lat0 = ring[0]?.[1] ?? 0;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const xs = ring.map(([lng]) => lng * k);
  const ys = ring.map(([, lat]) => lat);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const scale = Math.min((w - pad * 2) / (maxX - minX || 1), (h - pad * 2) / (maxY - minY || 1));
  const ox = (w - (maxX - minX) * scale) / 2;
  const oy = (h - (maxY - minY) * scale) / 2;
  return (
    ring
      .map(
        ([lng, lat], i) =>
          `${i === 0 ? 'M' : 'L'}${(ox + (lng * k - minX) * scale).toFixed(1)} ${(oy + (maxY - lat) * scale).toFixed(1)}`,
      )
      .join(' ') + ' Z'
  );
}

/** Centroid of the ring's points (for pre-filling the centre fields). */
export function centre(p: Polygon): { lat: number; lng: number } | null {
  const ring = (p.coordinates[0] ?? []).slice(0, -1);
  if (ring.length === 0) return null;
  return {
    lat: round(ring.reduce((s, [, lat]) => s + lat, 0) / ring.length),
    lng: round(ring.reduce((s, [lng]) => s + lng, 0) / ring.length),
  };
}
