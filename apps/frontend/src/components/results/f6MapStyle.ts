import type { F6MapNode } from '../../utils/resultsViewHelpers'
import type { F6AggregatedRouteSegment } from '../../utils/f6FullRouteMap'
import { F6_WATERWAY_REFERENCE, type F6WaterwayPiece } from '../../data/f6WaterwayReference'

/**
 * Visual rules of the F6 corridor map, kept apart from the Leaflet component so
 * they can be tested. They only decide how a segment is drawn; they never change
 * its endpoints, figures, distance, cost or emissions.
 */

export type RouteCategory = 'road_direct' | 'road_feeder' | 'barge' | 'transfer'

export type LabelDir = 'top' | 'bottom' | 'left' | 'right'

/**
 * Map-only mode palette. Route strokes, arrows and legend swatches all read these
 * constants so the map and its legend cannot drift apart.
 *  - navy solid: direct truck KCN → port
 *  - amber solid: truck KCN → ICD
 *  - teal dashed: barge (always dashed: the waterway is never a verified channel here)
 *  - gray dotted: transfers inside a terminal
 * Road lines are solid only for OSM road geometry; a schematic road keeps a dash.
 */
export const ROUTE_CATEGORY_STYLE: Record<
  RouteCategory,
  { color: string; label: string; baseWeight: number; dash: string | undefined; schematicDash: string }
> = {
  road_direct: { color: '#1E3A8A', label: 'Xe tải thẳng ra cảng', baseWeight: 3, dash: undefined, schematicDash: '6 5' },
  road_feeder: { color: '#D97706', label: 'Xe tải ra ICD', baseWeight: 3, dash: undefined, schematicDash: '6 5' },
  barge: { color: '#0D9488', label: 'Sà lan', baseWeight: 4, dash: '12 10', schematicDash: '12 10' },
  transfer: { color: '#64748B', label: 'Trung chuyển nội bộ', baseWeight: 2.5, dash: '0.5 5', schematicDash: '0.5 5' },
}

export const ROUTE_CATEGORY_ORDER: RouteCategory[] = ['road_direct', 'road_feeder', 'barge', 'transfer']

/** Compact points: KCN navy, ICD teal, port amber-brown. Berths are rings, gates solid dots. */
export const LIGHT_NODE_STYLE: Record<
  F6MapNode['role'],
  { color: string; ringRgba: string; labelPos: LabelDir; shape: 'solid' | 'ring' }
> = {
  kcn: { color: '#1E3A8A', ringRgba: 'rgba(30, 58, 138, 0.2)', labelPos: 'top', shape: 'solid' },
  icd_gate: { color: '#0F766E', ringRgba: 'rgba(15, 118, 110, 0.22)', labelPos: 'top', shape: 'solid' },
  icd_berth: { color: '#0F766E', ringRgba: 'rgba(15, 118, 110, 0.22)', labelPos: 'bottom', shape: 'ring' },
  port_gate: { color: '#B45309', ringRgba: 'rgba(180, 83, 9, 0.22)', labelPos: 'top', shape: 'solid' },
  port_berth: { color: '#B45309', ringRgba: 'rgba(180, 83, 9, 0.22)', labelPos: 'bottom', shape: 'ring' },
  other: { color: '#64748B', ringRgba: 'rgba(100, 116, 139, 0.2)', labelPos: 'right', shape: 'solid' },
}

export function getSegmentCategory(seg: F6AggregatedRouteSegment): RouteCategory {
  if (seg.segmentKind === 'icd_transfer' || seg.segmentKind === 'port_transfer') return 'transfer'
  if (seg.segmentKind === 'road_direct') return 'road_direct'
  if (seg.segmentKind === 'road_feeder') return 'road_feeder'
  return seg.mode === 'barge' ? 'barge' : 'road_direct'
}

/**
 * Road lines are solid only for OSM road geometry. Barge lines are always dashed and
 * transfers always dotted, whatever geometry is drawn under them.
 */
export function getSegmentDashArray(seg: F6AggregatedRouteSegment): string | undefined {
  const style = ROUTE_CATEGORY_STYLE[getSegmentCategory(seg)]
  if (seg.geometryKind === 'schematic') return style.schematicDash
  return style.dash
}

// Match the reference only to berths within the reviewed corridor.
export const WATERWAY_ACCESS_MAX_KM = 0.5
export const WATERWAY_GAP_MAX_KM = 20

export function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (v: number) => (v * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h))
}

// Draw only vertices supported by the saved OSM reference.
export function resolveWaterwayDisplayPieces(seg: F6AggregatedRouteSegment): F6WaterwayPiece[] | null {
  if (seg.segmentKind !== 'barge_waterway' || seg.geometryKind !== 'schematic') return null
  if (seg.fromCode !== F6_WATERWAY_REFERENCE.fromCode || seg.toCode !== F6_WATERWAY_REFERENCE.toCode) return null
  const first = seg.positions[0]
  const last = seg.positions[seg.positions.length - 1]
  const river = F6_WATERWAY_REFERENCE.river.coordinates
  const riverStart = river[0]
  const riverEnd = river[river.length - 1]
  if (!first || !last || !riverStart || !riverEnd || seg.positions.length < 2) return null
  if (haversineKm(first, riverStart) > WATERWAY_ACCESS_MAX_KM) return null
  if (haversineKm(riverEnd, last) > WATERWAY_GAP_MAX_KM) return null
  return [
    { kind: 'osm_river', coordinates: river.map(([lat, lng]) => [lat, lng] as [number, number]) },
  ]
}

export function describeSegmentGeometry(seg: F6AggregatedRouteSegment): string {
  if (seg.geometryKind === 'osm_verified') {
    return `Đường bộ OSM${seg.distanceKm !== null ? ` · ${seg.distanceKm} km` : ''}`
  }
  if (resolveWaterwayDisplayPieces(seg)) {
    return 'Tham chiếu GIS theo sông (OSM), chưa xác minh luồng. Thiếu hình học nối tới bến'
  }
  if (seg.segmentKind === 'barge_waterway') return 'Chưa có hình học đường thủy tham chiếu'
  return 'Minh họa (chưa có hình học thực tế)'
}

export function describeSegmentMode(seg: F6AggregatedRouteSegment): string {
  const category = getSegmentCategory(seg)
  if (category === 'transfer') return 'Trung chuyển nội bộ cổng – bến'
  if (category === 'barge') return `Sà lan${seg.tripLabel ? ` · Chuyến ${seg.tripLabel}` : ''}`
  if (category === 'road_feeder') return 'Xe tải ra ICD'
  return 'Xe tải thẳng ra cảng'
}

export type LegendRouteItem = {
  key: string
  category: RouteCategory
  dashed: boolean
  label: string
}

/** One legend entry per route style that actually occurs in the plan's segments. */
export function buildLegendRouteItems(segments: F6AggregatedRouteSegment[]): LegendRouteItem[] {
  const present = new Set<string>()
  for (const seg of segments) {
    const category = getSegmentCategory(seg)
    if (category === 'barge') {
      if (resolveWaterwayDisplayPieces(seg)) present.add('barge:gis')
    } else if (category === 'transfer') {
      present.add('transfer')
    } else if ((category === 'road_direct' || category === 'road_feeder') && seg.geometryKind === 'schematic') {
      present.add(`${category}:schematic`)
    } else {
      present.add(`${category}:osm`)
    }
  }
  const items: LegendRouteItem[] = []
  for (const category of ROUTE_CATEGORY_ORDER) {
    const label = ROUTE_CATEGORY_STYLE[category].label
    if (category === 'barge') {
      if (present.has('barge:gis')) {
        items.push({ key: 'barge:gis', category, dashed: true, label: 'Sà lan · theo sông OSM' })
      }
      continue
    }
    if (category === 'transfer') {
      if (present.has('transfer')) items.push({ key: 'transfer', category, dashed: true, label })
      continue
    }
    if (present.has(`${category}:osm`)) items.push({ key: `${category}:osm`, category, dashed: false, label })
    if (present.has(`${category}:schematic`)) {
      items.push({ key: `${category}:schematic`, category, dashed: true, label: `${label} · minh họa` })
    }
  }
  return items
}

/**
 * River name anchors for the drawn waterway: one per named OSM run, at the middle
 * vertex of that name's longest run. Unnamed OSM ways get no label.
 */
export function buildRiverLabelAnchors(): Array<{ name: string; position: [number, number] }> {
  const river = F6_WATERWAY_REFERENCE.river
  const best = new Map<string, { length: number; position: [number, number] }>()
  for (const run of F6_WATERWAY_REFERENCE.namedRuns) {
    if (!run.name) continue
    const length = run.toIndex - run.fromIndex
    const mid = river.coordinates[Math.floor((run.fromIndex + run.toIndex) / 2)]
    if (!mid) continue
    const current = best.get(run.name)
    if (!current || length > current.length) best.set(run.name, { length, position: mid })
  }
  // A single-vertex run (e.g. the very mouth) is too short to carry a readable label.
  return [...best.entries()]
    .filter(([, v]) => v.length >= 5)
    .map(([name, v]) => ({ name, position: v.position }))
}
