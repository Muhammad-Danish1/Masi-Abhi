import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { mapSvg } from '@masi/ui-tokens/artwork';
import { colors } from '@/theme';

export interface MapPin {
  key: string;
  /** 0–1 across the map (left → right). */
  x: number;
  /** 0–1 down the map. */
  y: number;
  node: ReactNode;
}

/**
 * `.map` — the design's illustrated map with positioned pins. Stands in for a
 * live map until the Maps vendor (Google) key is configured; screens pass the
 * same pins either way.
 */
export function MapView({
  height = 260,
  pins = [],
  radius = 0,
  children,
  style,
}: {
  height?: number;
  pins?: MapPin[];
  radius?: number;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.map, { height, borderRadius: radius }, style]}>
      <SvgXml xml={mapSvg} width="100%" height="100%" style={StyleSheet.absoluteFill} />
      {pins.map((p) => (
        <View
          key={p.key}
          style={[styles.pin, { left: `${p.x * 100}%`, top: `${p.y * 100}%` }]}
          pointerEvents="box-none"
        >
          {p.node}
        </View>
      ))}
      {children}
    </View>
  );
}

/** Projects a point inside a lat/lng box onto 0–1 map coordinates. */
export function projectPoint(
  point: { lat: number; lng: number },
  center: { lat: number; lng: number },
  spanMeters = 3000,
): { x: number; y: number } {
  const metersPerDegLat = 111_320;
  const metersPerDegLng = 111_320 * Math.cos((center.lat * Math.PI) / 180);
  const dx = ((point.lng - center.lng) * metersPerDegLng) / spanMeters;
  const dy = ((center.lat - point.lat) * metersPerDegLat) / spanMeters;
  const clamp = (v: number) => Math.max(0.06, Math.min(0.94, v));
  return { x: clamp(0.5 + dx), y: clamp(0.5 + dy) };
}

const styles = StyleSheet.create({
  map: { position: 'relative', overflow: 'hidden', backgroundColor: colors.mapBg },
  pin: { position: 'absolute', transform: [{ translateX: '-50%' }, { translateY: '-50%' }] },
});
