import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { F6AllocationViewRecord } from '../../types/planning'
import { formatCoordinates } from '../../utils/formatters'
import {
  decideF6ViewportFit,
  MAP_NODE_ROLE_META,
  selectFocusMapElements,
  type F6MapModel,
  type F6MapNode,
  type F6ViewportState,
} from '../../utils/resultsViewHelpers'
import {
  isSegmentHighlighted,
  type F6AggregatedRouteSegment,
  type F6FullRouteNetwork,
  type F6MapFilterState,
} from '../../utils/f6FullRouteMap'
import { InfoIcon, NavIcon } from '../icons/AppIcons'
import { StatusBadge } from '../ui/StatusBadge'
import {
  buildGentleSchematicCurve,
  buildIsometricBargeSvg,
  buildIsometricTruckSvg,
  computeVehicleTransform,
  samplePolylineAtProgress,
  type LatLngTuple,
} from './IsometricVehicles'

type CorridorLeafletMapProps = {
  mapModel: F6MapModel
  selectedAllocation: F6AllocationViewRecord | null
  selectedAllocations?: F6AllocationViewRecord[]
  selectedNodeCode: string | null
  onSelectNode: (nodeCode: string | null) => void
  onSelectShipment: (shipmentId: string) => void
  /** `catalog` shows F1 locations without a plan: no journey or schematic controls. */
  variant?: 'plan' | 'catalog'
  routeNetwork?: F6FullRouteNetwork | null
  filter?: F6MapFilterState
  selectedSegmentId?: string | null
  onSelectSegment?: (segmentId: string | null) => void
  isExpanded?: boolean
  onToggleExpand?: () => void
}

type FloatingTooltipState = {
  id: string
  badge: string
  title: string
  metaLines: Array<{ label: string; value: string }>
  note: string
  accent: string
}

type VehicleTrackSpec = {
  id: string
  segmentId: string | null
  fromCode: string
  toCode: string
  shipmentIds: string[]
  mode: 'road' | 'barge'
  points: LatLngTuple[]
  tripId: string | null
  phaseOffset: number
  shipmentInfo: string
  containerInfo: string
  teuInfo: string
  transportModeInfo: string
}

type NodeMarkerBinding = { node: F6MapNode; marker: L.Marker }

type VehicleBinding = {
  track: VehicleTrackSpec
  marker: L.Marker
}

const ROUTE_SHADOW_PANE = 'f6RouteShadowPane'
const ROUTE_BODY_PANE = 'f6RouteBodyPane'
const ROUTE_HIGHLIGHT_PANE = 'f6RouteHighlightPane'
const ARROWS_PANE = 'f6ArrowsPane'
const VEHICLES_PANE = 'f6VehiclesPane'
const MARKERS_PANE = 'f6MarkersPane'
const DEFAULT_MAP_FILTER: F6MapFilterState = { kind: 'all' }
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const ROAD_COLOR = 'var(--road-color)'
const ROAD_BEVEL_COLOR = '#0F52A8'
const ROAD_SHEEN_COLOR = '#93D5FF'
const BARGE_COLOR = 'var(--barge-color)'
const BARGE_BEVEL_COLOR = '#047857'
const BARGE_SHEEN_COLOR = '#A7F3D0'
const TRANSFER_COLOR = 'var(--status-warning)'
const TRANSFER_BEVEL_COLOR = '#B45309'
const TRANSFER_SHEEN_COLOR = '#FDE68A'

type LabelDir = 'top' | 'bottom' | 'left' | 'right'

const LIGHT_NODE_STYLE: Record<
  F6MapNode['role'],
  { color: string; pulseRgba: string; labelPos: LabelDir }
> = {
  kcn: {
    color: '#2589F5',
    pulseRgba: 'rgba(37, 137, 245, 0.28)',
    labelPos: 'top',
  },
  icd_gate: {
    color: '#F59E0B',
    pulseRgba: 'rgba(245, 158, 11, 0.28)',
    labelPos: 'top',
  },
  icd_berth: {
    color: '#10B981',
    pulseRgba: 'rgba(16, 185, 129, 0.3)',
    labelPos: 'bottom',
  },
  port_gate: {
    color: '#F59E0B',
    pulseRgba: 'rgba(245, 158, 11, 0.28)',
    labelPos: 'top',
  },
  port_berth: {
    color: '#10B981',
    pulseRgba: 'rgba(16, 185, 129, 0.3)',
    labelPos: 'bottom',
  },
  other: {
    color: '#475569',
    pulseRgba: 'rgba(71, 85, 105, 0.2)',
    labelPos: 'right',
  },
}

const EMPTY_VIEWPORT: F6ViewportState = {
  initialized: false,
  selectionKey: null,
  fittedSelection: false,
}

function getSegmentColor(seg: F6AggregatedRouteSegment): string {
  if (seg.segmentKind === 'icd_transfer' || seg.segmentKind === 'port_transfer') {
    return TRANSFER_COLOR
  }
  return seg.mode === 'barge' ? BARGE_COLOR : ROAD_COLOR
}

function getSegmentBevelColor(seg: F6AggregatedRouteSegment): string {
  if (seg.segmentKind === 'icd_transfer' || seg.segmentKind === 'port_transfer') {
    return TRANSFER_BEVEL_COLOR
  }
  return seg.mode === 'barge' ? BARGE_BEVEL_COLOR : ROAD_BEVEL_COLOR
}

function getSegmentPulseColor(seg: F6AggregatedRouteSegment): string {
  if (seg.segmentKind === 'icd_transfer' || seg.segmentKind === 'port_transfer') {
    return TRANSFER_SHEEN_COLOR
  }
  return seg.mode === 'barge' ? BARGE_SHEEN_COLOR : ROAD_SHEEN_COLOR
}

function getRoleBadgeSvg(role: F6MapNode['role'], color: string): string {
  if (role === 'kcn') {
    return `<svg class="f6-mrt-node__icon" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2 14V7.5L5.8 9.6V7.5L9.6 9.6V6.2H14V14H2Z" stroke="${color}" stroke-width="1.35" stroke-linejoin="round"/><path d="M11 6.2V3H13V6.2" stroke="${color}" stroke-width="1.35" stroke-linecap="round"/></svg>`
  }
  if (role === 'icd_gate' || role === 'port_gate') {
    return `<svg class="f6-mrt-node__icon" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 13.5V4.5H13.5V13.5" stroke="${color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.2 13.5V8H10.8V13.5" stroke="${color}" stroke-width="1.35" stroke-linejoin="round"/><path d="M4.5 2.5H11.5" stroke="${color}" stroke-width="1.35" stroke-linecap="round"/></svg>`
  }
  if (role === 'icd_berth' || role === 'port_berth') {
    return `<svg class="f6-mrt-node__icon" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="4.2" r="1.5" stroke="${color}" stroke-width="1.3"/><path d="M8 5.8V12.5M4.2 9.2C4.2 11.4 5.9 12.8 8 12.8C10.1 12.8 11.8 11.4 11.8 9.2" stroke="${color}" stroke-width="1.35" stroke-linecap="round"/></svg>`
  }
  return `<svg class="f6-mrt-node__icon" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="3" stroke="${color}" stroke-width="1.4"/></svg>`
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** Formats human-friendly Vietnamese place names on the map without raw technical codes. */
function formatVietnameseMapLabel(node: F6MapNode, zoom: number): string {
  const isFar = zoom < 11
  if (node.code === 'ICD001_GATE' || node.role === 'icd_gate') {
    return isFar ? 'ICD Quế Võ' : 'Cổng xe ICD Quế Võ'
  }
  if (node.code === 'ICD001_BERTH' || node.role === 'icd_berth') {
    return 'Bến sà lan ICD Quế Võ'
  }
  if (node.code === 'PORT001_GATE' || node.role === 'port_gate') {
    return isFar ? 'Cảng TC-HICT' : 'Cổng cảng TC-HICT'
  }
  if (node.code === 'PORT001_BERTH' || node.role === 'port_berth') {
    return 'Bến sà lan TC-HICT'
  }
  const cleanName = node.name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*–\s*phân khu\s+/i, ' ')
    .trim()
  if (cleanName) return cleanName
  return MAP_NODE_ROLE_META[node.role].label
}

function createPinDivIcon(
  node: F6MapNode,
  labelText: string,
  labelPos: LabelDir,
  showLabel: boolean,
  isHighlighted: boolean,
  isSelectedNode: boolean,
  isDimmed: boolean,
  isFocusActive: boolean,
): L.DivIcon {
  const style = LIGHT_NODE_STYLE[node.role]
  const cls = [
    'f6-mrt-node',
    'f6-mrt-node--light',
    `f6-mrt-node--${labelPos}`,
    isHighlighted ? 'f6-mrt-node--highlighted' : '',
    isFocusActive && isHighlighted ? 'f6-mrt-node--lifted' : '',
    isSelectedNode ? 'f6-mrt-node--selected' : '',
    isDimmed ? 'f6-mrt-node--dimmed' : '',
    !showLabel ? 'f6-mrt-node--no-label' : '',
  ]
    .filter(Boolean)
    .join(' ')

  const safeLabel = escapeHtml(labelText)
  const roleIcon = getRoleBadgeSvg(node.role, style.color)
  return L.divIcon({
    className: 'f6-map-pin-wrapper',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
    popupAnchor: [0, -11],
    html: `<span class="${cls}" style="--node-color:${style.color};--node-glow:${style.pulseRgba}"><span class="f6-mrt-node__pulse"></span><span class="f6-mrt-node__dot"></span>${showLabel ? `<span class="f6-mrt-node__label">${roleIcon}<span>${safeLabel}</span></span>` : ''}</span>`,
  })
}

function createSlimChevronDivIcon(
  color: string,
  angleDeg: number,
): L.DivIcon {
  return L.divIcon({
    className: 'f6-map-arrow-wrapper',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<svg width="14" height="14" viewBox="0 0 24 24" style="transform: rotate(${angleDeg.toFixed(1)}deg); filter: drop-shadow(0 1px 1.5px rgba(255, 255, 255, 0.92));" aria-hidden="true"><path d="M5 15L12 7L19 15" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  })
}

function createVehicleDivIcon(
  mode: 'road' | 'barge',
  widthPx: number,
  isWestbound: boolean,
  headingDeg: number,
): L.DivIcon {
  const heightPx =
    mode === 'barge'
      ? Math.round((widthPx * 62) / 100)
      : Math.round((widthPx * 58) / 88)
  const svg =
    mode === 'barge'
      ? buildIsometricBargeSvg(widthPx, isWestbound, headingDeg)
      : buildIsometricTruckSvg(widthPx, isWestbound, headingDeg)

  return L.divIcon({
    className: 'f6-vehicle-marker-wrapper',
    iconSize: [widthPx, heightPx],
    iconAnchor: [widthPx / 2, heightPx / 2],
    html: svg,
  })
}

function buildPopupElement(
  node: F6MapNode,
  onFilterByNode: (nodeCode: string) => void,
): HTMLElement {
  const meta = MAP_NODE_ROLE_META[node.role]
  const container = document.createElement('div')
  container.className = 'f6-map-popup'

  const badge = document.createElement('div')
  badge.className = 'f6-map-popup__role'
  badge.textContent = `${meta.label} · ${node.code}`
  container.appendChild(badge)

  const title = document.createElement('strong')
  title.className = 'f6-map-popup__title'
  title.textContent = node.name
  container.appendChild(title)

  const details = document.createElement('div')
  details.className = 'f6-map-popup__meta'

  if (node.catalog) {
    const catalogLines: Array<[string, string]> = [
      ['Loại địa điểm', node.catalog.nodeTypeLabel],
      ['Tọa độ WGS84', formatCoordinates(node.latitude, node.longitude)],
      ['Xác minh', node.catalog.verificationLabel],
      ['Phê duyệt', node.catalog.approvalLabel],
      ['Nguồn', node.sourceName],
    ]
    if (node.catalog.warning) catalogLines.push(['Lưu ý', node.catalog.warning])
    for (const [label, value] of catalogLines) {
      const row = document.createElement('div')
      const keyEl = document.createElement('span')
      keyEl.textContent = `${label}: `
      const valEl = document.createElement('strong')
      valEl.textContent = value
      row.appendChild(keyEl)
      row.appendChild(valEl)
      details.appendChild(row)
    }
    container.appendChild(details)
    return container
  }

  const lines: Array<[string, string]> = [
    ['WGS84', formatCoordinates(node.latitude, node.longitude)],
    ['Xác minh', node.verificationStatus],
    ['Nhãn', `${node.dataLabel} (logistics_ready: ${String(node.logisticsReady)})`],
    ['Nguồn', node.sourceName],
    ['Số lô qua điểm', `${node.linkedShipmentIds.length} lô`],
  ]

  for (const [label, value] of lines) {
    const row = document.createElement('div')
    const keyEl = document.createElement('span')
    keyEl.textContent = `${label}: `
    const valEl = document.createElement('strong')
    valEl.textContent = value
    row.appendChild(keyEl)
    row.appendChild(valEl)
    details.appendChild(row)
  }
  container.appendChild(details)

  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'btn btn--secondary btn--sm f6-map-popup__btn'
  btn.textContent = 'Xem thông tin & lô liên quan'
  btn.addEventListener('click', () => onFilterByNode(node.code))
  container.appendChild(btn)

  return container
}

function buildOffsetCurve(
  start: [number, number],
  end: [number, number],
  offsetIndex: number,
): [number, number][] {
  const lat1 = start[0]
  const lon1 = start[1]
  const lat2 = end[0]
  const lon2 = end[1]
  const dLat = lat2 - lat1
  const dLon = lon2 - lon1
  const len = Math.hypot(dLat, dLon)
  if (len === 0) return [start, end]
  const nx = -dLon / len
  const ny = dLat / len
  const signedOffset =
    (offsetIndex % 2 === 0 ? 1 : -1) * (0.025 + Math.floor(offsetIndex / 2) * 0.022)
  const pts: [number, number][] = []
  const steps = 16
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const arch = Math.sin(Math.PI * t) * signedOffset
    pts.push([lat1 + dLat * t + nx * arch, lon1 + dLon * t + ny * arch])
  }
  return pts
}

function finishPendingZoomAnimation(map: L.Map): void {
  const internals = map as unknown as {
    _animatingZoom?: boolean
    _onZoomTransitionEnd?: () => void
  }
  if (internals._animatingZoom && typeof internals._onZoomTransitionEnd === 'function') {
    internals._onZoomTransitionEnd()
  }
}

/**
 * Fits the map viewport cleanly so the displayed corridor routes occupy ~75-85% of map width.
 */
function fitPointsBalanced(
  map: L.Map,
  points: LatLngTuple[],
  maxZoom = 12,
): void {
  if (points.length === 0) return
  const bounds = L.latLngBounds(points)
  const size = map.getSize()
  const padX = Math.max(32, Math.round((size.x || 800) * 0.1))
  const padTop = Math.max(32, Math.round((size.y || 560) * 0.11))
  const padBottom = Math.max(68, Math.round((size.y || 560) * 0.15))
  map.fitBounds(bounds, {
    paddingTopLeft: [padX, padTop],
    paddingBottomRight: [padX, padBottom],
    maxZoom,
  })
}

function computeVehicleWidthPx(
  map: L.Map,
  points: LatLngTuple[],
  mode: 'road' | 'barge',
): { widthPx: number; pixelLength: number } {
  const first = points[0]
  const last = points[points.length - 1]
  if (!first || !last) return { widthPx: mode === 'barge' ? 58 : 48, pixelLength: 0 }
  const pStart = map.latLngToLayerPoint(first)
  const pEnd = map.latLngToLayerPoint(last)
  const pixelLength = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y)
  const minW = mode === 'barge' ? 54 : 46
  const maxW = mode === 'barge' ? 66 : 56
  const widthPx = Math.max(minW, Math.min(maxW, Math.round(pixelLength * 0.48)))
  return { widthPx, pixelLength }
}

function vehicleProgress(track: VehicleTrackSpec, elapsed: number): number {
  const cycleSec = track.mode === 'barge' ? 14 : 10
  return (track.phaseOffset + elapsed / cycleSec) % 1
}

function sampleMapTrack(map: L.Map, points: LatLngTuple[], progress: number) {
  // Interpolate in the map's CRS so the resulting LatLng lies on the same straight
  // projected segment as the polyline. Zoom zero keeps this independent of the viewport.
  return samplePolylineAtProgress(points, progress, (from, to, fraction) => {
    const start = map.project(from, 0)
    const end = map.project(to, 0)
    const position = map.unproject(start.add(end.subtract(start).multiplyBy(fraction)), 0)
    return [position.lat, position.lng]
  })
}

function angleFromTrackAtT(points: LatLngTuple[], t: number): number {
  const idx = Math.min(points.length - 2, Math.max(0, Math.floor((points.length - 1) * t)))
  const p0 = points[idx]
  const p1 = points[idx + 1]
  if (!p0 || !p1) return 0
  const midLat = (p0[0] + p1[0]) / 2
  const cosLat = Math.cos((midLat * Math.PI) / 180)
  const dLat = p1[0] - p0[0]
  const dLng = (p1[1] - p0[1]) * Math.max(0.2, cosLat)
  return (Math.atan2(dLng, dLat) * 180) / Math.PI
}

function formatAllocationVehicleContainers(row: F6AllocationViewRecord): string {
  const total = row.containerCount
  const c20 = row.containers20ft
  const c40 = row.containers40ft
  if (total === null && c20 === null && c40 === null) return 'Chưa có dữ liệu'
  if (c20 !== null && c40 !== null) {
    return `${total ?? c20 + c40} cont (${c20}×20ft · ${c40}×40ft)`
  }
  return `${total ?? '—'} container`
}

function summarizeSelectedSegmentShipments(
  seg: F6AggregatedRouteSegment,
  selectedIds: Set<string>,
): { shipmentInfo: string; containerInfo: string; teuInfo: string } {
  const matching =
    selectedIds.size > 0
      ? seg.allocations.filter((a) => selectedIds.has(a.shipmentId))
      : seg.allocations
  if (matching.length === 1) {
    const one = matching[0]
    return {
      shipmentInfo: `Lô ${one.shipmentReferenceCode ?? one.shipmentId}`,
      containerInfo: formatAllocationVehicleContainers(one),
      teuInfo: `${one.teuTotal ?? '—'} TEU`,
    }
  }
  let contTotal = 0
  let hasCont = false
  let teuTotal = 0
  let hasTeu = false
  for (const row of matching) {
    if (row.containerCount !== null) {
      contTotal += row.containerCount
      hasCont = true
    }
    if (row.teuTotal !== null) {
      teuTotal += row.teuTotal
      hasTeu = true
    }
  }
  return {
    shipmentInfo: `${matching.length} lô (${seg.fromName} → ${seg.toName})`,
    containerInfo: hasCont ? `${contTotal} container` : 'Chưa có dữ liệu',
    teuInfo: hasTeu ? `${teuTotal} TEU` : '— TEU',
  }
}

export default function CorridorLeafletMap({
  mapModel,
  selectedAllocation,
  selectedAllocations,
  selectedNodeCode,
  onSelectNode,
  onSelectShipment,
  variant = 'plan',
  routeNetwork = null,
  filter = DEFAULT_MAP_FILTER,
  selectedSegmentId = null,
  onSelectSegment,
  isExpanded = false,
  onToggleExpand,
}: CorridorLeafletMapProps) {
  const isCatalog = variant === 'catalog'
  const stageShellRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const nodeMarkersRef = useRef(new Map<string, NodeMarkerBinding>())
  const routeShadowLayerRef = useRef<L.LayerGroup | null>(null)
  const routeBodyLayerRef = useRef<L.LayerGroup | null>(null)
  const routeHighlightLayerRef = useRef<L.LayerGroup | null>(null)
  const routeRenderersRef = useRef<{ shadow: L.SVG; body: L.SVG; highlight: L.SVG } | null>(null)
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null)
  const arrowsLayerRef = useRef<L.LayerGroup | null>(null)
  const activeTracksRef = useRef<VehicleTrackSpec[]>([])
  const activeVehicleBindingsRef = useRef<VehicleBinding[]>([])
  const animationElapsedSecRef = useRef(0)
  const isMapZoomingRef = useRef(false)
  const pendingOverlayRefreshRef = useRef(false)
  const [overlayRevision, setOverlayRevision] = useState(0)
  const viewportRef = useRef(EMPTY_VIEWPORT)
  const lastFilterScopeKeyRef = useRef<string | null>(null)
  const visibleRoutePointsRef = useRef<LatLngTuple[]>([])
  const hasTileLoadedRef = useRef(false)
  const tileErrorCountRef = useRef(0)

  const onSelectNodeRef = useRef(onSelectNode)
  const onSelectShipmentRef = useRef(onSelectShipment)
  const onSelectSegmentRef = useRef(onSelectSegment)
  const selectedNodeCodeRef = useRef(selectedNodeCode)
  useEffect(() => {
    onSelectNodeRef.current = onSelectNode
    onSelectShipmentRef.current = onSelectShipment
    onSelectSegmentRef.current = onSelectSegment
    selectedNodeCodeRef.current = selectedNodeCode
  }, [onSelectNode, onSelectShipment, onSelectSegment, selectedNodeCode])

  const [tileOfflineNotice, setTileOfflineNotice] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isAnimationEnabled, setIsAnimationEnabled] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true
    return !window.matchMedia(REDUCED_MOTION_QUERY).matches
  })
  const [isAnimationPaused, setIsAnimationPaused] = useState(false)
  const [hoveredTip, setHoveredTip] = useState<FloatingTooltipState | null>(null)
  const [tooltipVisible, setTooltipVisible] = useState(false)
  const hoveredTipIdRef = useRef<string | null>(null)

  const effectiveAllocations = useMemo(() => {
    if (selectedAllocations && selectedAllocations.length > 0) return selectedAllocations
    return selectedAllocation ? [selectedAllocation] : []
  }, [selectedAllocation, selectedAllocations])

  const selectedShipmentIds = useMemo(
    () => effectiveAllocations.map((a) => a.shipmentId),
    [effectiveAllocations],
  )
  const selectedShipmentIdSet = useMemo(
    () => new Set(selectedShipmentIds),
    [selectedShipmentIds],
  )

  const isBaseMapOnly =
    !isCatalog &&
    selectedShipmentIds.length === 0 &&
    !selectedSegmentId &&
    !selectedNodeCode &&
    filter.kind === 'none'

  const positionTooltipAtClient = useCallback((clientX: number, clientY: number) => {
    const stage = stageRef.current
    const tip = tooltipRef.current
    if (!stage || !tip) return
    const rect = stage.getBoundingClientRect()
    const tipW = tip.offsetWidth || 255
    const tipH = tip.offsetHeight || 110
    const offset = 14

    let x = clientX - rect.left + offset
    let y = clientY - rect.top + offset
    if (x + tipW > rect.width - 10) {
      x = clientX - rect.left - tipW - offset
    }
    if (y + tipH > rect.height - 10) {
      y = clientY - rect.top - tipH - offset
    }
    x = Math.max(8, Math.min(x, Math.max(8, rect.width - tipW - 8)))
    y = Math.max(8, Math.min(y, Math.max(8, rect.height - tipH - 8)))
    tip.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
  }, [])

  const showFloatingTip = useCallback(
    (tip: FloatingTooltipState, clientX: number, clientY: number) => {
      if (hoveredTipIdRef.current !== tip.id) {
        hoveredTipIdRef.current = tip.id
        setHoveredTip(tip)
      }
      setTooltipVisible(true)
      positionTooltipAtClient(clientX, clientY)
    },
    [positionTooltipAtClient],
  )

  const moveFloatingTip = useCallback(
    (clientX: number, clientY: number) => {
      positionTooltipAtClient(clientX, clientY)
    },
    [positionTooltipAtClient],
  )

  const hideFloatingTip = useCallback(() => {
    hoveredTipIdRef.current = null
    setTooltipVisible(false)
  }, [])

  // Merge journey nodes across ALL currently selected shipments so shared & individual endpoints light up
  const selectionFocusSummary = useMemo(() => {
    const journeyNodeCodes = new Set<string>()
    const allVisibleLegs: Array<{
      allocation: F6AllocationViewRecord
      leg: ReturnType<typeof selectFocusMapElements>['visibleLegs'][number]
    }> = []

    for (const alloc of effectiveAllocations) {
      const focus = selectFocusMapElements(mapModel, alloc, true)
      for (const code of focus.journeyNodeCodes) {
        journeyNodeCodes.add(code)
      }
      for (const leg of focus.visibleLegs) {
        allVisibleLegs.push({ allocation: alloc, leg })
      }
    }

    return { journeyNodeCodes, allVisibleLegs }
  }, [effectiveAllocations, mapModel])

  const activeDataScope = useMemo(() => {
    const activeSegIds = new Set<string>()
    const activeNodeCodes = new Set<string>()
    const hasFilter = filter.kind !== 'all' && filter.kind !== 'none'
    const isScopedSelection = Boolean(
      selectedShipmentIds.length > 0 ||
        selectedSegmentId ||
        selectedNodeCode ||
        hasFilter,
    )

    if (routeNetwork) {
      for (const seg of routeNetwork.segments) {
        let matches = false
        if (selectedSegmentId) {
          matches = seg.id === selectedSegmentId
        } else if (selectedShipmentIds.length > 0) {
          matches = seg.shipmentIds.some((id) => selectedShipmentIdSet.has(id))
        } else if (selectedNodeCode) {
          matches = seg.fromCode === selectedNodeCode || seg.toCode === selectedNodeCode
        } else if (filter.kind !== 'none') {
          matches = isSegmentHighlighted(seg, filter, null, null)
        }
        if (matches) {
          activeSegIds.add(seg.id)
          activeNodeCodes.add(seg.fromCode)
          activeNodeCodes.add(seg.toCode)
        }
      }
    }

    for (const code of selectionFocusSummary.journeyNodeCodes) {
      activeNodeCodes.add(code)
    }
    if (selectedNodeCode) {
      activeNodeCodes.add(selectedNodeCode)
    }

    return { isScopedSelection, activeSegIds, activeNodeCodes }
  }, [
    filter,
    routeNetwork,
    selectedNodeCode,
    selectedSegmentId,
    selectedShipmentIdSet,
    selectedShipmentIds.length,
    selectionFocusSummary.journeyNodeCodes,
  ])

  const hasNodes = mapModel.nodes.length > 0
  const selectionKey =
    selectedShipmentIds.length > 0 && effectiveAllocations[0]
      ? `${effectiveAllocations[0].planId}:${[...selectedShipmentIds].sort().join(',')}`
      : null
  const journeyNodes = useMemo(
    () => mapModel.nodes.filter((node) => activeDataScope.activeNodeCodes.has(node.code)),
    [activeDataScope.activeNodeCodes, mapModel.nodes],
  )

  const hasDisplayedRoutes = useMemo(() => {
    if (isBaseMapOnly || isCatalog) return false
    if (activeDataScope.activeSegIds.size > 0) return true
    return selectedShipmentIds.length > 0 && selectionFocusSummary.allVisibleLegs.length > 0
  }, [
    activeDataScope.activeSegIds.size,
    isBaseMapOnly,
    isCatalog,
    selectedShipmentIds.length,
    selectionFocusSummary.allVisibleLegs.length,
  ])

  /** Renders raised circular pins, role badges, and anti-overlap Vietnamese labels. */
  const syncNodeIcons = useCallback(
    (map: L.Map) => {
      if (isMapZoomingRef.current) return
      const zoom = map.getZoom()
      const isFarZoom = zoom < 11

      if (isBaseMapOnly) {
        for (const node of mapModel.nodes) {
          const marker = nodeMarkersRef.current.get(node.code)?.marker
          if (marker) marker.setOpacity(0)
        }
        return
      }

      const orderedNodes = [...mapModel.nodes].sort((a, b) => {
        const score = (n: F6MapNode): number => {
          if (selectedNodeCode === n.code) return 0
          if (activeDataScope.activeNodeCodes.has(n.code)) return 1
          if (n.role === 'icd_gate' || n.role === 'port_gate') return 2
          if (n.role === 'kcn' && n.linkedShipmentIds.length > 0) return 3
          if (n.role === 'icd_berth' || n.role === 'port_berth') return 4
          return 5
        }
        return score(a) - score(b)
      })

      const placedBoxes: Array<{ cx: number; cy: number; halfW: number; halfH: number }> = []

      const labelCenterForDir = (
        pt: L.Point,
        dir: LabelDir,
        halfW: number,
      ): { x: number; y: number } => {
        if (dir === 'right') return { x: pt.x + halfW + 16, y: pt.y }
        if (dir === 'left') return { x: pt.x - (halfW + 16), y: pt.y }
        if (dir === 'top') return { x: pt.x, y: pt.y - 25 }
        return { x: pt.x, y: pt.y + 25 }
      }

      const overlapsPlaced = (cx: number, cy: number, halfW: number, halfH: number): boolean =>
        placedBoxes.some(
          (b) =>
            Math.abs(b.cx - cx) < b.halfW + halfW - 4 &&
            Math.abs(b.cy - cy) < b.halfH + halfH - 2,
        )

      for (const node of orderedNodes) {
        const marker = nodeMarkersRef.current.get(node.code)?.marker
        if (!marker) continue
        marker.setOpacity(1)

        const isNodeActive =
          activeDataScope.isScopedSelection && activeDataScope.activeNodeCodes.has(node.code)
        const isSelected = selectedNodeCode === node.code
        const isDimmed = activeDataScope.isScopedSelection && !isNodeActive

        const labelText = formatVietnameseMapLabel(node, zoom)
        const estHalfW = Math.min(115, Math.max(48, labelText.length * 3.5 + 18))
        const estHalfH = 14

        const pt = map.latLngToLayerPoint(marker.getLatLng())
        const defaultPos = LIGHT_NODE_STYLE[node.role].labelPos
        const altCandidates: LabelDir[] = Array.from(
          new Set<LabelDir>([defaultPos, 'top', 'bottom', 'right', 'left']),
        )

        let chosenDir: LabelDir = defaultPos
        let chosenCenter = labelCenterForDir(pt, defaultPos, estHalfW)

        let showLabel = true
        if (isDimmed) {
          showLabel = false
        } else if (isFarZoom && !isNodeActive && !isSelected) {
          if (node.role === 'icd_berth' || node.role === 'port_berth') {
            showLabel = false
          } else if (node.role === 'kcn' && node.linkedShipmentIds.length === 0 && !isCatalog) {
            showLabel = false
          }
        }

        if (showLabel) {
          const freeDir = altCandidates.find((dir) => {
            const c = labelCenterForDir(pt, dir, estHalfW)
            return !overlapsPlaced(c.x, c.y, estHalfW, estHalfH)
          })
          if (freeDir) {
            chosenDir = freeDir
            chosenCenter = labelCenterForDir(pt, freeDir, estHalfW)
          } else if (!isSelected && !isNodeActive) {
            showLabel = false
          }
        }

        if (showLabel) {
          placedBoxes.push({
            cx: chosenCenter.x,
            cy: chosenCenter.y,
            halfW: estHalfW,
            halfH: estHalfH,
          })
        }

        marker.setIcon(
          createPinDivIcon(
            node,
            labelText,
            chosenDir,
            showLabel,
            isNodeActive,
            isSelected,
            isDimmed,
            activeDataScope.isScopedSelection,
          ),
        )
        marker.setZIndexOffset(
          isSelected ? 780 : isNodeActive ? 710 : isDimmed ? 80 : showLabel ? 320 : 140,
        )
      }
    },
    [
      activeDataScope.activeNodeCodes,
      activeDataScope.isScopedSelection,
      isBaseMapOnly,
      isCatalog,
      mapModel.nodes,
      selectedNodeCode,
    ],
  )

  const renderVehiclesAndArrows = useCallback(
    (map: L.Map, tracks: VehicleTrackSpec[], usePausedOrElapsed: boolean) => {
      const vehiclesLayer = vehiclesLayerRef.current
      const arrowsLayer = arrowsLayerRef.current
      if (!vehiclesLayer || !arrowsLayer) return
      vehiclesLayer.clearLayers()
      arrowsLayer.clearLayers()
      activeVehicleBindingsRef.current = []

      for (const track of tracks) {
        const { widthPx, pixelLength } = computeVehicleWidthPx(
          map,
          track.points,
          track.mode,
        )
        const progress = usePausedOrElapsed ? vehicleProgress(track, animationElapsedSecRef.current) : 0.48
        const sample = sampleMapTrack(map, track.points, progress)
        if (!sample) continue

        const vehicleMarker = L.marker(sample.latLng, {
          pane: VEHICLES_PANE,
          icon: createVehicleDivIcon(
            track.mode,
            widthPx,
            sample.isWestbound,
            sample.headingDeg,
          ),
          zIndexOffset: 640,
        })

        const tipPayload: FloatingTooltipState = {
          id: `vehicle:${track.id}`,
          badge: track.mode === 'barge' ? 'Sà lan chở container' : 'Xe đầu kéo container',
          title: track.shipmentInfo,
          metaLines: [
            { label: 'Số container', value: track.containerInfo },
            { label: 'Khối lượng TEU', value: track.teuInfo },
            { label: 'Phương thức', value: track.transportModeInfo },
          ],
          note: 'Mô phỏng luồng tuyến · không phải GPS trực tiếp',
          accent: track.mode === 'barge' ? BARGE_COLOR : ROAD_COLOR,
        }
        // Hover ONLY manages tooltip display, never changes route/node focus state
        vehicleMarker.on('mouseover', (e) => {
          const ev = e.originalEvent as MouseEvent | undefined
          if (ev) showFloatingTip(tipPayload, ev.clientX, ev.clientY)
        })
        vehicleMarker.on('mousemove', (e) => {
          const ev = e.originalEvent as MouseEvent | undefined
          if (ev) moveFloatingTip(ev.clientX, ev.clientY)
        })
        vehicleMarker.on('mouseout', hideFloatingTip)
        vehicleMarker.addTo(vehiclesLayer)

        activeVehicleBindingsRef.current.push({ track, marker: vehicleMarker })

        if (pixelLength >= 58) {
          const arrowSample = sampleMapTrack(map, track.points, 0.8)
          if (arrowSample) {
            const angle = angleFromTrackAtT(track.points, 0.8)
            L.marker(arrowSample.latLng, {
              pane: ARROWS_PANE,
              icon: createSlimChevronDivIcon(
                track.mode === 'barge' ? BARGE_COLOR : ROAD_COLOR,
                angle,
              ),
              interactive: false,
              keyboard: false,
              zIndexOffset: 480,
            }).addTo(arrowsLayer)
          }
        }
      }
    },
    [hideFloatingTip, moveFloatingTip, showFloatingTip],
  )

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const nodeMarkers = nodeMarkersRef.current

    hasTileLoadedRef.current = false
    tileErrorCountRef.current = 0

    const map = L.map(el, {
      center: [20.98, 106.42],
      zoom: 10,
      minZoom: 7,
      maxZoom: 18,
      zoomControl: true,
      trackResize: false,
      zoomAnimationThreshold: 1,
      zoomAnimation: !window.matchMedia?.(REDUCED_MOTION_QUERY).matches,
    })

    const routeShadowPane = map.createPane(ROUTE_SHADOW_PANE)
    routeShadowPane.style.zIndex = '410'
    routeShadowPane.style.pointerEvents = 'none'

    const routeBodyPane = map.createPane(ROUTE_BODY_PANE)
    routeBodyPane.style.zIndex = '430'

    const routeHighlightPane = map.createPane(ROUTE_HIGHLIGHT_PANE)
    routeHighlightPane.style.zIndex = '450'
    routeHighlightPane.style.pointerEvents = 'none'

    const arrowsPane = map.createPane(ARROWS_PANE)
    arrowsPane.style.zIndex = '470'
    arrowsPane.style.pointerEvents = 'none'

    const vehiclesPane = map.createPane(VEHICLES_PANE)
    vehiclesPane.style.zIndex = '560'

    const markersPane = map.createPane(MARKERS_PANE)
    markersPane.style.zIndex = '650'

    const tileLayer = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 18,
      },
    )

    tileLayer.on('tileload', () => {
      hasTileLoadedRef.current = true
      tileErrorCountRef.current = 0
      setTileOfflineNotice(false)
    })

    tileLayer.on('tileerror', () => {
      tileErrorCountRef.current += 1
      if (!hasTileLoadedRef.current && tileErrorCountRef.current >= 2) {
        setTileOfflineNotice(true)
      }
    })

    tileLayer.addTo(map)

    const routeShadowLayer = L.layerGroup().addTo(map)
    const routeBodyLayer = L.layerGroup().addTo(map)
    const routeHighlightLayer = L.layerGroup().addTo(map)
    const vehiclesLayer = L.layerGroup().addTo(map)
    const arrowsLayer = L.layerGroup().addTo(map)
    const markersLayer = L.layerGroup().addTo(map)

    mapRef.current = map
    routeShadowLayerRef.current = routeShadowLayer
    routeBodyLayerRef.current = routeBodyLayer
    routeHighlightLayerRef.current = routeHighlightLayer
    // Keep off-screen segments available as zooming out or dragging reveals them.
    routeRenderersRef.current = {
      shadow: L.svg({ pane: ROUTE_SHADOW_PANE, padding: 1 }),
      body: L.svg({ pane: ROUTE_BODY_PANE, padding: 1 }),
      highlight: L.svg({ pane: ROUTE_HIGHLIGHT_PANE, padding: 1 }),
    }
    vehiclesLayerRef.current = vehiclesLayer
    arrowsLayerRef.current = arrowsLayer
    markersLayerRef.current = markersLayer

    // Leaflet projects the layers on zoom and pans them together on move. Observe
    // the actual container because React layout changes need not resize the window.
    const invalidateSize = () => {
      if (isMapZoomingRef.current || !el.clientWidth || !el.clientHeight) return
      map.invalidateSize({ pan: false })
    }
    const resizeObserver = new ResizeObserver(invalidateSize)
    resizeObserver.observe(el)

    let resizeFrame = 0
    const resizeAfterZoom = () => {
      window.cancelAnimationFrame(resizeFrame)
      resizeFrame = window.requestAnimationFrame(invalidateSize)
    }
    map.on('zoomend', resizeAfterZoom)

    return () => {
      resizeObserver.disconnect()
      window.cancelAnimationFrame(resizeFrame)
      tileLayer.off()
      map.off()
      finishPendingZoomAnimation(map)
      map.stop()
      map.remove()
      mapRef.current = null
      routeShadowLayerRef.current = null
      routeBodyLayerRef.current = null
      routeHighlightLayerRef.current = null
      routeRenderersRef.current = null
      vehiclesLayerRef.current = null
      arrowsLayerRef.current = null
      markersLayerRef.current = null
      nodeMarkers.clear()
      activeTracksRef.current = []
      activeVehicleBindingsRef.current = []
      isMapZoomingRef.current = false
      pendingOverlayRefreshRef.current = false
      viewportRef.current = EMPTY_VIEWPORT
      lastFilterScopeKeyRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const handleZoomStart = () => {
      isMapZoomingRef.current = true
    }
    const handleZoomEnd = () => {
      isMapZoomingRef.current = false
      if (pendingOverlayRefreshRef.current) {
        pendingOverlayRefreshRef.current = false
        setOverlayRevision((revision) => revision + 1)
        return
      }
      renderVehiclesAndArrows(map, activeTracksRef.current, isAnimationEnabled)
      syncNodeIcons(map)
    }
    const handleResize = () => syncNodeIcons(map)
    map.on('zoomstart', handleZoomStart)
    map.on('zoomend', handleZoomEnd)
    map.on('resize', handleResize)
    return () => {
      map.off('zoomstart', handleZoomStart)
      map.off('zoomend', handleZoomEnd)
      map.off('resize', handleResize)
    }
  }, [isAnimationEnabled, renderVehiclesAndArrows, syncNodeIcons])

  // Data-driven layered rendering: Route shadow -> Route body (3D ribbon) -> Route highlight -> Vehicles -> Markers
  useEffect(() => {
    const map = mapRef.current
    const routeShadowLayer = routeShadowLayerRef.current
    const routeBodyLayer = routeBodyLayerRef.current
    const routeHighlightLayer = routeHighlightLayerRef.current
    const renderers = routeRenderersRef.current
    if (!map || !routeShadowLayer || !routeBodyLayer || !routeHighlightLayer || !renderers) return

    if (isMapZoomingRef.current) {
      pendingOverlayRefreshRef.current = true
      return
    }

    routeShadowLayer.clearLayers()
    routeBodyLayer.clearLayers()
    routeHighlightLayer.clearLayers()

    type RenderedSegment = { seg: F6AggregatedRouteSegment; points: LatLngTuple[] }
    const activeRoadSegments: RenderedSegment[] = []
    const activeBargeSegments: RenderedSegment[] = []
    const visiblePts: LatLngTuple[] = []

    if (isBaseMapOnly) {
      visibleRoutePointsRef.current = []
      activeTracksRef.current = []
      renderVehiclesAndArrows(map, [], isAnimationEnabled)
      syncNodeIcons(map)
      return
    }

    if (!isCatalog && routeNetwork && routeNetwork.segments.length > 0) {
      let bargeCurveIdx = 0
      const renderedSegments = routeNetwork.segments.map((seg): RenderedSegment => {
        const points = seg.geometryKind === 'schematic' && seg.segmentKind === 'barge_waterway'
          ? buildOffsetCurve(seg.positions[0], seg.positions[1], bargeCurveIdx++)
          : seg.positions
        return { seg, points }
      })
      renderedSegments.sort((a, b) =>
        Number(activeDataScope.activeSegIds.has(a.seg.id)) - Number(activeDataScope.activeSegIds.has(b.seg.id)),
      )

      for (const { seg, points } of renderedSegments) {
        const color = getSegmentColor(seg)
        const bevelColor = getSegmentBevelColor(seg)
        const pulseColor = getSegmentPulseColor(seg)
        const isActive = activeDataScope.activeSegIds.has(seg.id)
        const isScoped = activeDataScope.isScopedSelection

        const isDashed = seg.geometryKind === 'schematic'
        const dashArray = !isDashed
          ? undefined
          : seg.segmentKind === 'barge_waterway'
            ? '11 7'
            : '5 5'
        const pathOptions: L.PolylineOptions = {
          dashArray,
          lineCap: 'round',
          lineJoin: 'round',
          smoothFactor: 0,
          noClip: true,
        }

        if (isActive) {
          visiblePts.push(...points)

          // 1) Route Shadow Layer (multi-pass soft drop shadow creating 3D elevation off basemap)
          L.polyline(points, {
            pane: ROUTE_SHADOW_PANE,
            renderer: renderers.shadow,
            color: '#0f172a',
            weight: isScoped ? 14 : 10,
            opacity: isScoped ? 0.1 : 0.06,
            ...pathOptions,
            interactive: false,
            className: 'f6-ribbon-shadow-outer',
          }).addTo(routeShadowLayer)

          L.polyline(points, {
            pane: ROUTE_SHADOW_PANE,
            renderer: renderers.shadow,
            color: '#0f2033',
            weight: isScoped ? 9 : 6.5,
            opacity: isScoped ? 0.22 : 0.13,
            ...pathOptions,
            interactive: false,
            className: 'f6-ribbon-shadow-inner',
          }).addTo(routeShadowLayer)

          // 2) Route body: a light rim and a darker bevel around the same centerline
          L.polyline(points, {
            pane: ROUTE_BODY_PANE,
            renderer: renderers.body,
            color: '#ffffff',
            weight: isScoped ? 8.2 : 6.0,
            opacity: 0.94,
            ...pathOptions,
            interactive: false,
          }).addTo(routeBodyLayer)

          L.polyline(points, {
            pane: ROUTE_BODY_PANE,
            renderer: renderers.body,
            color: bevelColor,
            weight: isScoped ? 5.6 : 3.8,
            opacity: 0.96,
            ...pathOptions,
            interactive: false,
          }).addTo(routeBodyLayer)
        }

        // Main interactive top face of the 3D ribbon (or subtle dimmed context line)
        const line = L.polyline(points, {
          pane: ROUTE_BODY_PANE,
          renderer: renderers.body,
          color,
          weight: isActive ? (isScoped ? 4.4 : 2.9) : 1.4,
          opacity: isActive ? (isScoped ? 0.98 : 0.88) : 0.12,
          ...pathOptions,
          className: isActive ? undefined : 'f6-route--dimmed',
        })

        const segmentLabel =
          seg.segmentKind === 'icd_transfer' || seg.segmentKind === 'port_transfer'
            ? 'Trung chuyển cổng – bến'
            : seg.mode === 'barge'
              ? `Đường thủy sà lan${seg.tripLabel ? ` · Chuyến ${seg.tripLabel}` : ''}`
              : 'Đường bộ xe tải'
        const geomTag =
          seg.geometryKind === 'osm_verified'
            ? `OSM thực tế${seg.distanceKm ? ` · ${seg.distanceKm} km` : ''}`
            : 'Minh họa nét đứt (chưa có geometry thực tế)'
        const tipPayload: FloatingTooltipState = {
          id: `seg:${seg.id}`,
          badge: segmentLabel,
          title: `${seg.fromName} → ${seg.toName}`,
          metaLines: [
            { label: 'Sản lượng', value: `${seg.lotCount} lô · ${seg.containerCount ?? '—'} cont · ${seg.teuTotal ?? '—'} TEU` },
            { label: 'Hình học', value: geomTag },
          ],
          note: 'Bấm vào tuyến để xem thông số chi tiết',
          accent: color,
        }

        // Hover ONLY displays tooltip; click selects segment
        line.on('mouseover', (e) => {
          const ev = e.originalEvent as MouseEvent | undefined
          if (ev) showFloatingTip(tipPayload, ev.clientX, ev.clientY)
        })
        line.on('mousemove', (e) => {
          const ev = e.originalEvent as MouseEvent | undefined
          if (ev) moveFloatingTip(ev.clientX, ev.clientY)
        })
        line.on('mouseout', hideFloatingTip)
        line.on('click', () => {
          onSelectSegmentRef.current?.(seg.id)
        })
        line.addTo(routeBodyLayer)

        if (isActive) {
          // 3) Route Highlight Layer (specular top rim + gentle flowing light dash)
          L.polyline(points, {
            pane: ROUTE_HIGHLIGHT_PANE,
            renderer: renderers.highlight,
            color: pulseColor,
            weight: isScoped ? 1.5 : 1.1,
            opacity: isScoped ? 0.78 : 0.56,
            ...pathOptions,
            interactive: false,
          }).addTo(routeHighlightLayer)

          if (isAnimationEnabled && !isAnimationPaused) {
            L.polyline(points, {
              pane: ROUTE_HIGHLIGHT_PANE,
              renderer: renderers.highlight,
              color: '#ffffff',
              weight: isScoped ? 2.0 : 1.6,
              opacity: 0.72,
              ...pathOptions,
              dashArray: isDashed ? '8 24' : '12 28',
              interactive: false,
              className: 'f6-route-light-flow',
            }).addTo(routeHighlightLayer)
          }
        }

        if (isActive) {
          if (seg.segmentKind === 'road_direct' || seg.segmentKind === 'road_feeder') {
            activeRoadSegments.push({ seg, points })
          } else if (seg.segmentKind === 'barge_waterway') {
            activeBargeSegments.push({ seg, points })
          }
        }
      }
    }

    // Build moving 3D vehicle tracks purely from selected/filtered data
    const tracks: VehicleTrackSpec[] = []
    if (selectedShipmentIds.length > 0) {
      // Every selected segment spawns its 3D truck or barge; shared segments remain active while any selected lot uses them
      activeBargeSegments.forEach(({ seg, points }, index) => {
        if (points.length < 2) return
        const info = summarizeSelectedSegmentShipments(seg, selectedShipmentIdSet)
        tracks.push({
          id: `sel:${seg.id}`,
          segmentId: seg.id,
          fromCode: seg.fromCode,
          toCode: seg.toCode,
          shipmentIds: seg.shipmentIds,
          mode: 'barge',
          points,
          tripId: seg.tripId,
          phaseOffset: (0.14 + index * 0.21) % 1,
          shipmentInfo: info.shipmentInfo,
          containerInfo: info.containerInfo,
          teuInfo: info.teuInfo,
          transportModeInfo: `Sà lan (Đa phương thức${seg.tripLabel ? ` · Chuyến ${seg.tripLabel}` : ''})`,
        })
      })
      activeRoadSegments.forEach(({ seg, points }, index) => {
        if (points.length < 2) return
        const info = summarizeSelectedSegmentShipments(seg, selectedShipmentIdSet)
        tracks.push({
          id: `sel:${seg.id}`,
          segmentId: seg.id,
          fromCode: seg.fromCode,
          toCode: seg.toCode,
          shipmentIds: seg.shipmentIds,
          mode: 'road',
          points,
          tripId: null,
          phaseOffset: (0.08 + index * 0.19) % 1,
          shipmentInfo: info.shipmentInfo,
          containerInfo: info.containerInfo,
          teuInfo: info.teuInfo,
          transportModeInfo:
            seg.segmentKind === 'road_direct'
              ? 'Xe đầu kéo (Đường bộ trực tiếp · OSM)'
              : 'Xe đầu kéo (Chặng gom ra ICD · OSM)',
        })
      })

      // Fallback if selected allocations lack matched segments in routeNetwork (e.g. missing intermediate nodes)
      if (tracks.length === 0) {
        selectionFocusSummary.allVisibleLegs.forEach(({ allocation, leg }, index) => {
          const points = buildGentleSchematicCurve(leg.positions[0], leg.positions[1], leg.mode).points
          L.polyline(points, {
            pane: ROUTE_BODY_PANE,
            renderer: renderers.body,
            color: leg.mode === 'barge' ? BARGE_COLOR : ROAD_COLOR,
            weight: 3,
            dashArray: '7 6',
            interactive: false,
            smoothFactor: 0,
            noClip: true,
          }).addTo(routeBodyLayer)
          visiblePts.push(...points)
          tracks.push({
            id: `fallback:${allocation.allocationId}:${index}`,
            segmentId: null,
            fromCode: leg.fromCode,
            toCode: leg.toCode,
            shipmentIds: [allocation.shipmentId],
            mode: leg.mode,
            points,
            tripId: leg.tripId,
            phaseOffset: (index * 0.25) % 1,
            shipmentInfo: `Lô ${allocation.shipmentReferenceCode ?? allocation.shipmentId}`,
            containerInfo: formatAllocationVehicleContainers(allocation),
            teuInfo: `${allocation.teuTotal ?? '—'} TEU`,
            transportModeInfo:
              leg.mode === 'barge'
                ? `Sà lan (${allocation.bargeTripSummary?.code ?? leg.tripId ?? '—'})`
                : 'Xe đầu kéo container',
          })
        })
      }
    } else if (!isCatalog && routeNetwork) {
      activeBargeSegments.slice(0, 4).forEach(({ seg, points }, index) => {
        if (points.length < 2) return
        const info = summarizeSelectedSegmentShipments(seg, selectedShipmentIdSet)
        tracks.push({
          id: `overview:${seg.id}`,
          segmentId: seg.id,
          fromCode: seg.fromCode,
          toCode: seg.toCode,
          shipmentIds: seg.shipmentIds,
          mode: 'barge',
          points,
          tripId: seg.tripId,
          phaseOffset: (0.15 + index * 0.23) % 1,
          shipmentInfo: info.shipmentInfo,
          containerInfo: info.containerInfo,
          teuInfo: info.teuInfo,
          transportModeInfo: `Sà lan đường thủy${seg.tripLabel ? ` · Chuyến ${seg.tripLabel}` : ''}`,
        })
      })
      activeRoadSegments.slice(0, 4).forEach(({ seg, points }, index) => {
        if (points.length < 2) return
        const info = summarizeSelectedSegmentShipments(seg, selectedShipmentIdSet)
        tracks.push({
          id: `overview:${seg.id}`,
          segmentId: seg.id,
          fromCode: seg.fromCode,
          toCode: seg.toCode,
          shipmentIds: seg.shipmentIds,
          mode: 'road',
          points,
          tripId: null,
          phaseOffset: (0.1 + index * 0.24) % 1,
          shipmentInfo: info.shipmentInfo,
          containerInfo: info.containerInfo,
          teuInfo: info.teuInfo,
          transportModeInfo:
            seg.segmentKind === 'road_direct'
              ? 'Xe đầu kéo (Đường bộ trực tiếp · OSM)'
              : 'Xe đầu kéo (Chặng gom ra ICD · OSM)',
        })
      })
    }

    visibleRoutePointsRef.current = visiblePts
    activeTracksRef.current = tracks
    renderVehiclesAndArrows(map, tracks, isAnimationEnabled)
    syncNodeIcons(map)
  }, [
    activeDataScope.activeSegIds,
    activeDataScope.isScopedSelection,
    filter,
    hideFloatingTip,
    isAnimationEnabled,
    isAnimationPaused,
    isBaseMapOnly,
    isCatalog,
    moveFloatingTip,
    overlayRevision,
    renderVehiclesAndArrows,
    routeNetwork,
    selectedSegmentId,
    selectedShipmentIdSet,
    selectedShipmentIds.length,
    selectionFocusSummary.allVisibleLegs,
    showFloatingTip,
    syncNodeIcons,
  ])

  // Smooth imperative vehicle motion along active routes; never resets zoom
  useEffect(() => {
    const map = mapRef.current
    if (!map || !isAnimationEnabled || isAnimationPaused) return
    let rafId = 0
    let lastTick = performance.now()

    const tick = (now: number) => {
      // Let Leaflet move marker anchors and route renderers together through the zoom.
      // Calling setLatLng here would retarget the marker transform mid-transition.
      if (isMapZoomingRef.current) {
        lastTick = now
      } else if (now - lastTick >= 40) {
        const elapsed = animationElapsedSecRef.current + (now - lastTick) / 1000
        lastTick = now
        animationElapsedSecRef.current = elapsed

        for (const binding of activeVehicleBindingsRef.current) {
          const progress = vehicleProgress(binding.track, elapsed)
          const sample = sampleMapTrack(map, binding.track.points, progress)
          if (!sample) continue
          binding.marker.setLatLng(sample.latLng)
          const el = binding.marker.getElement()
          const rotator = el?.querySelector('.f6-veh-rotator') as HTMLElement | null
          if (rotator) {
            rotator.style.transform = computeVehicleTransform(sample.headingDeg)
          }
        }
      }
      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(rafId)
    }
  }, [
    isAnimationEnabled,
    isAnimationPaused,
    selectedShipmentIds,
    selectedSegmentId,
    filter,
    routeNetwork,
  ])

  // Reuse each Leaflet marker when filtering changes the map model. Removing it
  // would also close the popup that Leaflet has just opened for that checkpoint.
  useEffect(() => {
    const markersLayer = markersLayerRef.current
    const map = mapRef.current
    if (!markersLayer || !map) return
    if (isMapZoomingRef.current) {
      pendingOverlayRefreshRef.current = true
      return
    }

    const markers = nodeMarkersRef.current
    const nodesByCode = new Map(mapModel.nodes.map((node) => [node.code, node]))
    for (const [code, binding] of markers) {
      if (nodesByCode.get(code)?.id === binding.node.id) continue
      markersLayer.removeLayer(binding.marker)
      markers.delete(code)
    }

    for (const node of nodesByCode.values()) {
      const position: LatLngTuple = [node.latitude, node.longitude]
      const existing = markers.get(node.code)
      if (existing) {
        existing.node = node
        if (!existing.marker.getLatLng().equals(position, 0)) {
          existing.marker.setLatLng(position)
        }
        if (existing.marker.isPopupOpen()) existing.marker.getPopup()?.update()
        continue
      }

      const marker = L.marker(position, { pane: MARKERS_PANE })
      const binding: NodeMarkerBinding = { node, marker }
      marker.bindPopup(() =>
        buildPopupElement(binding.node, (code) => {
          onSelectNodeRef.current(selectedNodeCodeRef.current === code ? null : code)
        }),
      )

      marker.on('mouseover', (e) => {
        const ev = e.originalEvent as MouseEvent | undefined
        if (!ev) return
        const checkpoint = binding.node
        const tipPayload: FloatingTooltipState = {
          id: 'node:' + checkpoint.code,
          badge: MAP_NODE_ROLE_META[checkpoint.role].label,
          title: formatVietnameseMapLabel(checkpoint, 12),
          metaLines: [
            { label: 'WGS84', value: formatCoordinates(checkpoint.latitude, checkpoint.longitude) },
            { label: 'Lô qua điểm', value: String(checkpoint.linkedShipmentIds.length) + ' lô' },
          ],
          note: 'Bấm để mở thông tin chi tiết & lô liên quan',
          accent: LIGHT_NODE_STYLE[checkpoint.role].color,
        }
        showFloatingTip(tipPayload, ev.clientX, ev.clientY)
      })
      marker.on('mousemove', (e) => {
        const ev = e.originalEvent as MouseEvent | undefined
        if (ev) moveFloatingTip(ev.clientX, ev.clientY)
      })
      marker.on('mouseout', hideFloatingTip)
      marker.on('click', () => onSelectNodeRef.current(binding.node.code))
      marker.addTo(markersLayer)
      markers.set(node.code, binding)
    }

    syncNodeIcons(map)
  }, [mapModel.nodes, hideFloatingTip, moveFloatingTip, overlayRevision, showFloatingTip, syncNodeIcons])

  const fitAllNodes = () => {
    const map = mapRef.current
    if (!map) return
    const pts =
      visibleRoutePointsRef.current.length >= 2
        ? visibleRoutePointsRef.current
        : mapModel.nodes.map((n) => [n.latitude, n.longitude] as LatLngTuple)
    fitPointsBalanced(map, pts, 12)
  }

  const fitSelectedJourney = () => {
    const map = mapRef.current
    if (!map) return
    const pts =
      visibleRoutePointsRef.current.length >= 2
        ? visibleRoutePointsRef.current
        : journeyNodes.map((n) => [n.latitude, n.longitude] as LatLngTuple)
    fitPointsBalanced(map, pts, 11)
  }

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(document.fullscreenElement === stageShellRef.current)
    }
    document.addEventListener('fullscreenchange', handleFsChange)
    return () => document.removeEventListener('fullscreenchange', handleFsChange)
  }, [])

  const toggleFullscreen = async () => {
    const shell = stageShellRef.current
    if (!shell) return
    try {
      if (document.fullscreenElement === shell) {
        await document.exitFullscreen()
      } else if (typeof shell.requestFullscreen === 'function') {
        await shell.requestFullscreen()
      } else {
        onToggleExpand?.()
      }
    } catch {
      onToggleExpand?.()
    }
  }

  const hasRoutes = Boolean(!isCatalog && routeNetwork && routeNetwork.segments.length > 0)

  // Fit bounds when data selection or filter scope changes (never resets during animation, hover, or entering base-map-only)
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (isMapZoomingRef.current) {
      pendingOverlayRefreshRef.current = true
      return
    }

    const filterKey =
      filter.kind === 'trip' ? `trip:${filter.tripId}` : filter.kind
    const scopeKey = `${selectionKey ?? 'overview'}|${filterKey}|${selectedSegmentId ?? 'none'}|${hasRoutes ? 'routes' : hasNodes ? 'nodes' : 'empty'}`

    const decision = decideF6ViewportFit(
      viewportRef.current,
      selectionKey,
      hasNodes,
      journeyNodes.length > 0,
    )
    viewportRef.current = decision.state

    if (isBaseMapOnly) {
      lastFilterScopeKeyRef.current = scopeKey
      return
    }

    if (decision.fit === 'journey') {
      lastFilterScopeKeyRef.current = scopeKey
      const pts =
        visibleRoutePointsRef.current.length >= 2
          ? visibleRoutePointsRef.current
          : journeyNodes.map((n) => [n.latitude, n.longitude] as LatLngTuple)
      fitPointsBalanced(map, pts, 11)
      syncNodeIcons(map)
      return
    }

    if (decision.fit === 'corridor' || (hasNodes && lastFilterScopeKeyRef.current !== scopeKey)) {
      lastFilterScopeKeyRef.current = scopeKey
      const pts =
        visibleRoutePointsRef.current.length >= 2
          ? visibleRoutePointsRef.current
          : mapModel.nodes.map((n) => [n.latitude, n.longitude] as LatLngTuple)
      fitPointsBalanced(map, pts, 12)
      syncNodeIcons(map)
    }
  }, [filter, hasNodes, hasRoutes, isBaseMapOnly, journeyNodes, mapModel.nodes, overlayRevision, selectedSegmentId, selectionKey, syncNodeIcons])

  return (
    <div
      ref={stageShellRef}
      className={`f6-map-shell f6-map-shell--light-network${isFullscreen ? ' f6-map-shell--fullscreen' : ''}`}
    >
      <div className="f6-map-toolbar">
        <div className="f6-map-toolbar__left">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={mapModel.nodes.length === 0}
            onClick={fitAllNodes}
          >
            <NavIcon pageId="results" size={14} />
            <span>Vừa khung ({mapModel.nodes.length} điểm)</span>
          </button>
          {!isCatalog && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={journeyNodes.length === 0 || isBaseMapOnly}
              onClick={fitSelectedJourney}
            >
              <span>Căn lô đang chọn</span>
            </button>
          )}
          {!isCatalog && (
            <>
              <button
                type="button"
                className={`f6-schematic-toggle${isAnimationEnabled ? ' f6-schematic-toggle--active' : ''}`}
                aria-pressed={isAnimationEnabled}
                onClick={() => {
                  setIsAnimationEnabled((prev) => {
                    const next = !prev
                    if (!next) {
                      setIsAnimationPaused(false)
                      animationElapsedSecRef.current = 0
                    }
                    return next
                  })
                }}
              >
                <span>{isAnimationEnabled ? 'Animation: Bật' : 'Animation: Tắt'}</span>
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={!isAnimationEnabled}
                aria-pressed={isAnimationPaused}
                onClick={() => setIsAnimationPaused((prev) => !prev)}
              >
                <span>{isAnimationPaused ? 'Tiếp tục' : 'Tạm dừng'}</span>
              </button>
            </>
          )}
          {!isCatalog && routeNetwork && (
            <>
              <StatusBadge tone="info">
                {routeNetwork.osmRouteCount} tuyến OSM
              </StatusBadge>
              {routeNetwork.schematicSegmentCount > 0 && (
                <StatusBadge tone="neutral">
                  {routeNetwork.schematicSegmentCount} chặng minh họa
                </StatusBadge>
              )}
            </>
          )}
        </div>

        <div className="f6-map-toolbar__right">
          {!isCatalog && onToggleExpand && !isFullscreen && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={onToggleExpand}
            >
              {isExpanded ? 'Thu gọn bản đồ' : 'Mở rộng bản đồ'}
            </button>
          )}
          {!isCatalog && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={toggleFullscreen}
            >
              {isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            </button>
          )}
        </div>
      </div>

      {!isCatalog && routeNetwork && routeNetwork.missingGeometryNotes.length > 0 && (
        <div className="f6-schematic-notice" role="note">
          <InfoIcon size={14} />
          <span>
            <strong>Nét liền xanh dương:</strong> đường bộ OSM thực tế.{' '}
            <strong>Nét đứt emerald:</strong> sà lan (minh họa).{' '}
            <strong>Nét đứt vàng:</strong> trung chuyển cổng–bến (minh họa). Chuyển động phương tiện là mô phỏng luồng, không phải GPS trực tiếp.
          </span>
        </div>
      )}

      {tileOfflineNotice && (
        <div className="f6-schematic-notice" role="status">
          <InfoIcon size={14} />
          <span>
            Nền OpenStreetMap offline — vẫn giữ tọa độ WGS84 trên lưới phẳng.
          </span>
        </div>
      )}

      {!hasNodes && (
        <div className="f6-map-empty">
          Chưa có điểm tọa độ WGS84 từ nguồn dữ liệu đang chọn để vẽ bản đồ.
        </div>
      )}
      <div
        ref={stageRef}
        hidden={!hasNodes}
        className={`f6-leaflet-stage f6-leaflet-stage--light-network${hasDisplayedRoutes ? ' f6-leaflet-stage--routes-active' : ''}${tileOfflineNotice ? ' f6-leaflet-stage--offline' : ''}`}
        onMouseLeave={hideFloatingTip}
      >
        <div
          ref={containerRef}
          className="f6-leaflet-canvas"
          aria-label="Bản đồ hành lang Bắc Ninh – ICD Quế Võ – TC-HICT"
        />

        {isBaseMapOnly && (
          <div className="f6-basemap-hint" role="status">
            Đang hiển thị bản đồ nền. Chọn một hoặc nhiều lô hàng hoặc bấm <strong>Toàn bộ kế hoạch</strong> để xem hành trình.
          </div>
        )}

        <div
          ref={tooltipRef}
          className={`f6-light-tooltip${tooltipVisible && hoveredTip ? ' f6-light-tooltip--visible' : ''}`}
          role="status"
          aria-live="polite"
        >
          {hoveredTip && (
            <>
              <div className="f6-light-tooltip__head">
                <span
                  className="f6-light-tooltip__dot"
                  style={{ backgroundColor: hoveredTip.accent }}
                />
                <strong>{hoveredTip.badge}</strong>
              </div>
              <div className="f6-light-tooltip__title">{hoveredTip.title}</div>
              <div className="f6-light-tooltip__meta">
                {hoveredTip.metaLines.map((row) => (
                  <div key={row.label} className="f6-light-tooltip__row">
                    <span>{row.label}:</span>
                    <strong>{row.value}</strong>
                  </div>
                ))}
              </div>
              <div className="f6-light-tooltip__note">{hoveredTip.note}</div>
            </>
          )}
        </div>

        <div className="f6-floating-legend" aria-label="Chú giải bản đồ">
          <div className="f6-floating-legend__nodes">
            {(
              ['kcn', 'icd_gate', 'icd_berth', 'port_gate', 'port_berth'] as const
            ).map((role) => {
              const meta = MAP_NODE_ROLE_META[role]
              const st = LIGHT_NODE_STYLE[role]
              return (
                <span key={role} className="f6-legend-item" title={meta.label}>
                  <span
                    className="f6-legend-dot-swatch"
                    style={{
                      backgroundColor: st.color,
                      boxShadow: `0 0 0 2px #ffffff, 0 1px 3px rgba(15, 32, 51, 0.18)`,
                    }}
                  />
                  <span className="f6-legend-label">{meta.label}</span>
                </span>
              )
            })}
          </div>
          {!isCatalog && (
            <div className="f6-floating-legend__routes">
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--road-solid" />
                <span>Xe tải (OSM thực tế)</span>
              </span>
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--barge-dashed" />
                <span>Sà lan (Minh họa nét đứt)</span>
              </span>
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--transfer-dashed" />
                <span>Trung chuyển (Minh họa nét đứt)</span>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
