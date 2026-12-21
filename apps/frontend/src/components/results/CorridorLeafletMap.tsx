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
import {
  buildLegendRouteItems,
  buildRiverLabelAnchors,
  describeSegmentGeometry,
  describeSegmentMode,
  getSegmentCategory,
  getSegmentDashArray,
  LIGHT_NODE_STYLE,
  resolveWaterwayDisplayPieces,
  ROUTE_CATEGORY_STYLE,
  type LabelDir,
  type LegendRouteItem,
  type RouteCategory,
} from './f6MapStyle'
import { buildGentleSchematicCurve, type LatLngTuple } from './IsometricVehicles'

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

/** A drawn route whose direction chevrons are re-placed in screen space after each zoom. */
type ArrowTrack = { color: string; points: LatLngTuple[]; animate: boolean; offsetPx: number }

type NodeMarkerBinding = { node: F6MapNode; marker: L.Marker }

/** A map label that is not a point: a city, river name or GIS endpoint label. */
type MapTextLabel = { key: string; kind: 'river' | 'city' | 'gap'; text: string; marker: L.Marker }

const ROUTE_SHADOW_PANE = 'f6RouteShadowPane'
const ROUTE_BODY_PANE = 'f6RouteBodyPane'
const ARROWS_PANE = 'f6ArrowsPane'
const MAP_LABELS_PANE = 'f6MapLabelsPane'
const MARKERS_PANE = 'f6MarkersPane'
const DEFAULT_MAP_FILTER: F6MapFilterState = { kind: 'all' }
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

const ROAD_COLOR = ROUTE_CATEGORY_STYLE.road_direct.color
/** Extra stroke width of a route that is in focus (selected lot, segment, trip or mode filter). */
const FOCUS_WEIGHT_BOOST = 1.5
const ROUTE_WEIGHT_BOOST = 0.35
const ROUTE_CASING_WIDTH = 1.5
/** Screen distance between two direction chevrons on one route, and the shortest route that gets one. */
const ARROW_SPACING_PX = 150
const ARROW_MIN_ROUTE_PX = 56
const ARROW_MAX_PER_ROUTE = 4
/** River names are drawn only from this zoom; below it they would crowd the corridor. */
const RIVER_LABEL_MIN_ZOOM = 9

// GeoNames populated-place anchors for map labels only. These are not route points.
const CORRIDOR_CITY_LABELS: Array<{ name: string; position: LatLngTuple }> = [
  { name: 'Bắc Ninh', position: [21.18608, 106.07631] }, // https://www.geonames.org/1591449/
  { name: 'Hải Dương', position: [20.94099, 106.33302] }, // https://www.geonames.org/1581326/
  { name: 'Hải Phòng', position: [20.86481, 106.68345] }, // https://www.geonames.org/1581298/
]

const WATERWAY_END_LABEL = 'Hết dữ liệu GIS'
const WATERWAY_GAP_NOTICE = 'Đoạn cuối từ điểm đánh dấu đến bến TC-HICT chưa có hình học xác minh.'

/**
 * Standard OpenStreetMap raster tiles, as before. The plan map lightens them with a CSS
 * filter on the tile pane only. CARTO raster basemaps were evaluated on 2026-12-21 and
 * now return an "API KEY REQUIRED" tile without a key, so they are not used.
 */
const OSM_BASEMAP = {
  url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}
/** Invisible stroke that widens the click and hover target of a thin route line. */
const ROUTE_HIT_WEIGHT = 14

const LEGEND_POINT_ITEMS: Array<{ key: string; label: string; role: F6MapNode['role'] }> = [
  { key: 'kcn', label: 'KCN Bắc Ninh', role: 'kcn' },
  { key: 'icd', label: 'ICD Quế Võ', role: 'icd_gate' },
  { key: 'port', label: 'Cảng TC-HICT', role: 'port_gate' },
]

const EMPTY_VIEWPORT: F6ViewportState = {
  initialized: false,
  selectionKey: null,
  fittedSelection: false,
}

function RouteLineSwatch({
  category,
  dashed,
}: {
  category: RouteCategory
  dashed: boolean
}) {
  const style = ROUTE_CATEGORY_STYLE[category]
  const dash = dashed ? (style.dash ?? style.schematicDash) : undefined
  return (
    <svg className="f6-map-legend__line" width="28" height="8" viewBox="0 0 28 8" aria-hidden="true">
      <line x1="2" y1="4" x2="26" y2="4" stroke="#ffffff" strokeWidth={style.baseWeight + 2.5} strokeLinecap="round" />
      <line
        x1="2"
        y1="4"
        x2="26"
        y2="4"
        stroke={style.color}
        strokeWidth={style.baseWeight}
        strokeLinecap="round"
        strokeDasharray={dash}
      />
    </svg>
  )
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
    `f6-mrt-node--${style.shape}`,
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
  // The label stays in the DOM when hidden so keyboard focus can still reveal the name.
  return L.divIcon({
    className: 'f6-map-pin-wrapper',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    popupAnchor: [0, -11],
    html: `<span class="${cls}" style="--node-color:${style.color};--node-ring:${style.ringRgba}"><span class="f6-mrt-node__dot"></span><span class="f6-mrt-node__label">${roleIcon}<span>${safeLabel}</span></span></span>`,
  })
}

/** Small direction chevron; 0° points up the screen, angles turn clockwise. */
function createSlimChevronDivIcon(
  color: string,
  angleDeg: number,
  animate: boolean,
): L.DivIcon {
  return L.divIcon({
    className: animate ? 'f6-map-arrow-wrapper f6-map-arrow-wrapper--animated' : 'f6-map-arrow-wrapper',
    iconSize: [12, 12],
    iconAnchor: [6, 6],
    html: `<svg class="f6-map-arrow" width="12" height="12" viewBox="0 0 24 24" style="transform: rotate(${angleDeg.toFixed(1)}deg)" aria-hidden="true"><path d="M5 16L12 8L19 16" fill="none" stroke="#ffffff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 16L12 8L19 16" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  })
}

function createMapTextLabelIcon(kind: MapTextLabel['kind'], text: string): L.DivIcon {
  return L.divIcon({
    className: 'f6-map-text-label-wrapper',
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    html: `<span class="f6-map-text-label f6-map-text-label--${kind}">${escapeHtml(text)}</span>`,
  })
}

/** Rough on-screen half size of a map text label, matched to its CSS font size. */
function estimateTextLabelHalfSize(kind: MapTextLabel['kind'], text: string): { halfW: number; halfH: number } {
  const charW = kind === 'city' ? 5.1 : kind === 'river' ? 3.6 : 3.7
  return { halfW: Math.max(24, text.length * charW + 8), halfH: kind === 'city' ? 11 : 10 }
}

/**
 * Places chevrons along a drawn route at even screen spacing, so they stay small
 * and evenly spread at every zoom. Points are converted at the current zoom.
 */
function computeArrowPlacements(
  map: L.Map,
  points: LatLngTuple[],
  offsetPx: number,
): Array<{ latLng: L.LatLng; angleDeg: number }> {
  if (points.length < 2) return []
  const px = points.map((p) => map.latLngToLayerPoint(p))
  const cumulative: number[] = [0]
  for (let i = 1; i < px.length; i += 1) {
    cumulative.push(cumulative[i - 1] + px[i].distanceTo(px[i - 1]))
  }
  const total = cumulative[cumulative.length - 1]
  if (total < ARROW_MIN_ROUTE_PX) return []
  const count = Math.min(ARROW_MAX_PER_ROUTE, Math.max(1, Math.floor(total / ARROW_SPACING_PX)))
  const placements: Array<{ latLng: L.LatLng; angleDeg: number }> = []
  for (let k = 0; k < count; k += 1) {
    const target = (total * (k + 0.5)) / count
    let i = 1
    while (i < cumulative.length - 1 && cumulative[i] < target) i += 1
    const segLen = cumulative[i] - cumulative[i - 1]
    if (segLen <= 0) continue
    const t = (target - cumulative[i - 1]) / segLen
    const a = px[i - 1]
    const b = px[i]
    const point = L.point(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
    // Use a longer window around the point so a short zig-zag in the river does not flip the chevron.
    const from = px[Math.max(0, i - 3)]
    const to = px[Math.min(px.length - 1, i + 2)]
    const angleDeg = (Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI
    const angleRad = (angleDeg * Math.PI) / 180
    const offsetPoint = L.point(point.x + offsetPx * Math.cos(angleRad), point.y + offsetPx * Math.sin(angleRad))
    placements.push({ latLng: map.layerPointToLatLng(offsetPoint), angleDeg })
  }
  return placements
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
  const routeRenderersRef = useRef<{ shadow: L.SVG; body: L.SVG } | null>(null)
  const arrowsLayerRef = useRef<L.LayerGroup | null>(null)
  const mapLabelsLayerRef = useRef<L.LayerGroup | null>(null)
  const arrowTracksRef = useRef<ArrowTrack[]>([])
  const mapTextLabelsRef = useRef<MapTextLabel[]>([])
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
  // The legend starts folded on phone widths so it never covers the corridor there.
  const [isLegendOpen, setIsLegendOpen] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true
    return !window.matchMedia('(max-width: 600px)').matches
  })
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

  /** One legend row per mode and provenance that actually occurs in this plan's segments. */
  const legendRouteItems = useMemo(
    () => (isCatalog || !routeNetwork ? [] : buildLegendRouteItems(routeNetwork.segments)),
    [isCatalog, routeNetwork],
  )

  /** Compact on-map summary of the route or lot in focus, from the plan data only. */
  const focusCard = useMemo(() => {
    if (isCatalog || isBaseMapOnly) return null
    if (selectedSegmentId && routeNetwork) {
      const seg = routeNetwork.segments.find((s) => s.id === selectedSegmentId)
      if (!seg) return null
      const category = getSegmentCategory(seg)
      return {
        isSegment: true,
        category,
        dashed: seg.geometryKind === 'schematic',
        badge: describeSegmentMode(seg),
        title: `${seg.fromName} → ${seg.toName}`,
        rows: [
          { label: 'Sản lượng', value: `${seg.lotCount} lô · ${seg.containerCount ?? '—'} cont · ${seg.teuTotal ?? '—'} TEU` },
          { label: 'Hình học', value: describeSegmentGeometry(seg) },
        ],
      }
    }
    if (effectiveAllocations.length === 0 || !routeNetwork) return null
    const focusedSegments = routeNetwork.segments.filter((s) => activeDataScope.activeSegIds.has(s.id))
    const osmCount = focusedSegments.filter((s) => s.geometryKind === 'osm_verified').length
    const waterwaySegments = focusedSegments.filter((s) => s.segmentKind === 'barge_waterway')
    const referenceCount = waterwaySegments.filter((s) => resolveWaterwayDisplayPieces(s)).length
    const missingCount = waterwaySegments.length - referenceCount
    const schematicCount = focusedSegments.length - osmCount - waterwaySegments.length
    const geometrySummary = [
      `${focusedSegments.length} chặng`,
      osmCount > 0 ? `${osmCount} đường bộ OSM` : null,
      referenceCount > 0 ? `${referenceCount} tham chiếu sông OSM` : null,
      schematicCount > 0 ? `${schematicCount} minh họa` : null,
      missingCount > 0 ? `${missingCount} thiếu hình học` : null,
    ].filter(Boolean).join(' · ')
    const legRow = {
      label: 'Chặng',
      value: geometrySummary,
    }
    if (effectiveAllocations.length > 1) {
      return {
        isSegment: false,
        category: null,
        dashed: false,
        badge: 'Nhiều lô đang chọn',
        title: `${effectiveAllocations.length} lô hàng`,
        rows: [legRow],
      }
    }
    const one = effectiveAllocations[0]
    const isBarge = one.mode === 'barge'
    const tripCode = one.bargeTripSummary?.code ?? one.bargeTripId
    const rows = [
      { label: 'Container', value: formatAllocationVehicleContainers(one) },
      { label: 'TEU', value: `${one.teuTotal ?? '—'} TEU` },
      legRow,
    ]
    if (one.originNode && one.destinationNode) {
      rows.unshift({ label: 'Hành trình', value: `${one.originNode.code} → ${one.destinationNode.code}` })
    }
    return {
      isSegment: false,
      category: (isBarge ? 'barge' : 'road_direct') as RouteCategory,
      dashed: false,
      badge: isBarge ? `Kết hợp sà lan${tripCode ? ` · Chuyến ${tripCode}` : ''}` : 'Xe tải trực tiếp',
      title: `Lô ${one.shipmentReferenceCode ?? one.shipmentId}`,
      rows,
    }
  }, [
    activeDataScope.activeSegIds,
    effectiveAllocations,
    isBaseMapOnly,
    isCatalog,
    routeNetwork,
    selectedSegmentId,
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
        for (const label of mapTextLabelsRef.current) label.marker.setOpacity(0)
        return
      }

      // Label priority: selected point, then the corridor's primary gates, then the
      // points of the focused journey, then berths, then KCN origins.
      const orderedNodes = [...mapModel.nodes].sort((a, b) => {
        const score = (n: F6MapNode): number => {
          if (selectedNodeCode === n.code) return 0
          const isActive = activeDataScope.activeNodeCodes.has(n.code)
          const isGate = n.role === 'icd_gate' || n.role === 'port_gate'
          if (isGate && (isActive || !activeDataScope.isScopedSelection)) return 1
          if (isActive) return 2
          if (n.role === 'icd_berth' || n.role === 'port_berth') return 3
          if (n.role === 'kcn' && n.linkedShipmentIds.length > 0) return 4
          return 5
        }
        return score(a) - score(b)
      })

      const placedBoxes: Array<{ cx: number; cy: number; halfW: number; halfH: number }> = []
      const stageSize = map.getSize()
      // A label is placed only where its whole box stays inside the map, never cut by the edge.
      const fitsInStage = (cx: number, cy: number, halfW: number, halfH: number): boolean => {
        const c = map.layerPointToContainerPoint(L.point(cx, cy))
        return c.x - halfW >= 2 && c.x + halfW <= stageSize.x - 2 && c.y - halfH >= 2 && c.y + halfH <= stageSize.y - 2
      }

      const labelCenterForDir = (
        pt: L.Point,
        dir: LabelDir,
        halfW: number,
      ): { x: number; y: number } => {
        // Matches the CSS: side labels start 8 px from the point centre, top and
        // bottom labels sit about 18 px above or below it.
        if (dir === 'right') return { x: pt.x + halfW + 8, y: pt.y }
        if (dir === 'left') return { x: pt.x - (halfW + 8), y: pt.y }
        if (dir === 'top') return { x: pt.x, y: pt.y - 18 }
        return { x: pt.x, y: pt.y + 18 }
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
        const estHalfH = 12

        const pt = map.latLngToLayerPoint(marker.getLatLng())
        const defaultPos = LIGHT_NODE_STYLE[node.role].labelPos
        const altCandidates: LabelDir[] = Array.from(
          new Set<LabelDir>([defaultPos, 'top', 'bottom', 'right', 'left']),
        )

        let chosenDir: LabelDir = defaultPos
        let chosenCenter = labelCenterForDir(pt, defaultPos, estHalfW)

        // Overview at corridor zoom names only the gates and berths; the many KCN
        // origins stay compact dots whose names appear on hover, focus or selection.
        let showLabel = true
        if (isDimmed) {
          showLabel = false
        } else if (isFarZoom && !isNodeActive && !isSelected) {
          const isBerth = node.role === 'icd_berth' || node.role === 'port_berth'
          // The F1 catalog keeps its earlier rule: every KCN named, berths hidden when far.
          if (node.role === 'kcn') showLabel = isCatalog
          else if (isBerth && isCatalog) showLabel = false
        }

        if (showLabel) {
          const freeDir = altCandidates.find((dir) => {
            const c = labelCenterForDir(pt, dir, estHalfW)
            return !overlapsPlaced(c.x, c.y, estHalfW, estHalfH) && fitsInStage(c.x, c.y, estHalfW, estHalfH)
          })
          if (freeDir) {
            chosenDir = freeDir
            chosenCenter = labelCenterForDir(pt, freeDir, estHalfW)
          } else if (!isSelected) {
            // Never stack full labels: a crowded point keeps its dot and its hover name.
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
        marker
          .getElement()
          ?.setAttribute('aria-label', `${MAP_NODE_ROLE_META[node.role].label}: ${node.name} (${node.code})`)
      }

      // River names come after every point label and give way
      // to them: a name that would touch a point label, another name or the map edge is hidden.
      for (const label of mapTextLabelsRef.current) {
        const { halfW, halfH } = estimateTextLabelHalfSize(label.kind, label.text)
        const pt = map.latLngToLayerPoint(label.marker.getLatLng())
        if (label.kind === 'gap') pt.y -= 14
        const minZoom = label.kind === 'river' ? RIVER_LABEL_MIN_ZOOM : 0
        const visible =
          zoom >= minZoom && fitsInStage(pt.x, pt.y, halfW, halfH) && !overlapsPlaced(pt.x, pt.y, halfW, halfH)
        if (visible) placedBoxes.push({ cx: pt.x, cy: pt.y, halfW, halfH })
        label.marker.setOpacity(visible ? 1 : 0)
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

  /** Re-places the direction chevrons of the drawn routes for the current zoom. */
  const renderArrows = useCallback((map: L.Map, tracks: ArrowTrack[]) => {
    const arrowsLayer = arrowsLayerRef.current
    if (!arrowsLayer) return
    arrowsLayer.clearLayers()
    for (const track of tracks) {
      for (const placement of computeArrowPlacements(map, track.points, track.offsetPx)) {
        L.marker(placement.latLng, {
          pane: ARROWS_PANE,
          icon: createSlimChevronDivIcon(track.color, placement.angleDeg, track.animate),
          interactive: false,
          keyboard: false,
        }).addTo(arrowsLayer)
      }
    }
  }, [])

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

    const arrowsPane = map.createPane(ARROWS_PANE)
    arrowsPane.style.zIndex = '470'
    arrowsPane.style.pointerEvents = 'none'

    const mapLabelsPane = map.createPane(MAP_LABELS_PANE)
    mapLabelsPane.style.zIndex = '480'
    mapLabelsPane.style.pointerEvents = 'none'

    const markersPane = map.createPane(MARKERS_PANE)
    markersPane.style.zIndex = '650'

    const tileLayer = L.tileLayer(OSM_BASEMAP.url, {
      attribution: OSM_BASEMAP.attribution,
      maxZoom: 18,
    })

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
    const arrowsLayer = L.layerGroup().addTo(map)
    const mapLabelsLayer = L.layerGroup().addTo(map)
    const markersLayer = L.layerGroup().addTo(map)

    mapRef.current = map
    routeShadowLayerRef.current = routeShadowLayer
    routeBodyLayerRef.current = routeBodyLayer
    // Keep off-screen segments available as zooming out or dragging reveals them.
    routeRenderersRef.current = {
      shadow: L.svg({ pane: ROUTE_SHADOW_PANE, padding: 1 }),
      body: L.svg({ pane: ROUTE_BODY_PANE, padding: 1 }),
    }
    arrowsLayerRef.current = arrowsLayer
    mapLabelsLayerRef.current = mapLabelsLayer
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
      routeRenderersRef.current = null
      arrowsLayerRef.current = null
      mapLabelsLayerRef.current = null
      markersLayerRef.current = null
      nodeMarkers.clear()
      arrowTracksRef.current = []
      mapTextLabelsRef.current = []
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
      renderArrows(map, arrowTracksRef.current)
      syncNodeIcons(map)
    }
    const handleResize = () => syncNodeIcons(map)
    // Panning can push a river name against the map edge, so labels are re-checked after a move.
    const handleMoveEnd = () => {
      if (!isMapZoomingRef.current) syncNodeIcons(map)
    }
    map.on('zoomstart', handleZoomStart)
    map.on('zoomend', handleZoomEnd)
    map.on('resize', handleResize)
    map.on('moveend', handleMoveEnd)
    return () => {
      map.off('zoomstart', handleZoomStart)
      map.off('zoomend', handleZoomEnd)
      map.off('resize', handleResize)
      map.off('moveend', handleMoveEnd)
    }
  }, [renderArrows, syncNodeIcons])

  // Layered rendering: white casing -> route line -> chevrons -> labels -> markers.
  useEffect(() => {
    const map = mapRef.current
    const routeShadowLayer = routeShadowLayerRef.current
    const routeBodyLayer = routeBodyLayerRef.current
    const mapLabelsLayer = mapLabelsLayerRef.current
    const renderers = routeRenderersRef.current
    if (!map || !routeShadowLayer || !routeBodyLayer || !mapLabelsLayer || !renderers) return

    if (isMapZoomingRef.current) {
      pendingOverlayRefreshRef.current = true
      return
    }

    routeShadowLayer.clearLayers()
    routeBodyLayer.clearLayers()
    mapLabelsLayer.clearLayers()
    mapTextLabelsRef.current = []

    const arrowTracks: ArrowTrack[] = []
    const visiblePts: LatLngTuple[] = []

    const addMapLabel = (kind: MapTextLabel['kind'], text: string, position: LatLngTuple) => {
      const marker = L.marker(position, {
        pane: MAP_LABELS_PANE,
        icon: createMapTextLabelIcon(kind, text),
        interactive: false,
        keyboard: false,
        opacity: 0,
      }).addTo(mapLabelsLayer)
      mapTextLabelsRef.current.push({ key: `${kind}:${text}`, kind, text, marker })
    }

    if (isBaseMapOnly) {
      if (!isCatalog) {
        for (const { name, position } of CORRIDOR_CITY_LABELS) addMapLabel('city', name, position)
      }
      visibleRoutePointsRef.current = []
      arrowTracksRef.current = []
      renderArrows(map, [])
      syncNodeIcons(map)
      return
    }

    let hasActiveNetworkSegment = false
    let visibleGisEndpoint: LatLngTuple | undefined

    if (!isCatalog && routeNetwork && routeNetwork.segments.length > 0) {
      type RenderedSegment = {
        seg: F6AggregatedRouteSegment
        points: LatLngTuple[]
        sharedKey: string | null
      }
      const sharedGroups = new Map<string, RenderedSegment[]>()
      const drawnRoutes: RenderedSegment[][] = []
      for (const seg of routeNetwork.segments) {
        if (seg.segmentKind !== 'barge_waterway') {
          drawnRoutes.push([{ seg, points: seg.positions, sharedKey: null }])
          continue
        }
        const reference = resolveWaterwayDisplayPieces(seg)
        if (!reference) continue
        const sharedKey = `waterway:${seg.fromCode}:${seg.toCode}`
        const route = { seg, points: reference.flatMap((piece) => piece.coordinates), sharedKey }
        const group = sharedGroups.get(sharedKey)
        if (group) {
          group.push(route)
        } else {
          const newGroup = [route]
          sharedGroups.set(sharedKey, newGroup)
          drawnRoutes.push(newGroup)
        }
      }

      const isActiveSegment = ({ seg }: RenderedSegment) => activeDataScope.activeSegIds.has(seg.id)
      drawnRoutes.sort((a, b) => Number(a.some(isActiveSegment)) - Number(b.some(isActiveSegment)))

      for (const group of drawnRoutes) {
        // The shared river is drawn once, including when a single linked trip is in focus.
        const { seg, points, sharedKey } = group[0]
        const category = getSegmentCategory(seg)
        const categoryStyle = ROUTE_CATEGORY_STYLE[category]
        const color = categoryStyle.color
        const isActive = group.some(isActiveSegment)
        const isFocused = isActive && activeDataScope.isScopedSelection
        const dashArray = getSegmentDashArray(seg)
        const lineWeight = isActive
          ? Math.min(5, categoryStyle.baseWeight + ROUTE_WEIGHT_BOOST + (isFocused ? FOCUS_WEIGHT_BOOST : 0))
          : 2
        if (sharedKey) visibleGisEndpoint = points.at(-1)

        // The white casing and coloured stroke start at the same vertex and use the same dash.
        const pathOptions: L.PolylineOptions = {
          lineCap: 'round',
          lineJoin: 'round',
          smoothFactor: 0,
          noClip: true,
          dashArray,
          interactive: false,
        }

        if (isActive) {
          hasActiveNetworkSegment = true
          visiblePts.push(...points)
          if (sharedKey) {
            for (const active of group.filter(isActiveSegment)) visiblePts.push(...active.seg.positions)
          }
          L.polyline(points, {
            ...pathOptions,
            pane: ROUTE_SHADOW_PANE,
            renderer: renderers.shadow,
            color: '#ffffff',
            weight: lineWeight + ROUTE_CASING_WIDTH,
            opacity: 0.94,
            className: 'f6-route-casing',
          }).addTo(routeShadowLayer)

          // Animate the direction markers instead of laying another stroke over the route.
          arrowTracks.push({
            color,
            points,
            animate: isFocused && isAnimationEnabled && !isAnimationPaused,
            offsetPx: category === 'barge' ? 10 : 0,
          })
        }

        L.polyline(points, {
          ...pathOptions,
          pane: ROUTE_BODY_PANE,
          renderer: renderers.body,
          color,
          weight: lineWeight,
          opacity: isActive ? 1 : 0.27,
          className: [
            'f6-route',
            `f6-route--${category}`,
            dashArray ? 'f6-route--schematic' : 'f6-route--osm',
            isActive ? '' : 'f6-route--dimmed',
          ].filter(Boolean).join(' '),
        }).addTo(routeBodyLayer)

        if (sharedKey) continue
        const tipPayload: FloatingTooltipState = {
          id: `seg:${seg.id}`,
          badge: describeSegmentMode(seg),
          title: `${seg.fromName} → ${seg.toName}`,
          metaLines: [
            { label: 'Sản lượng', value: `${seg.lotCount} lô · ${seg.containerCount ?? '—'} cont · ${seg.teuTotal ?? '—'} TEU` },
            { label: 'Hình học', value: describeSegmentGeometry(seg) },
          ],
          note: 'Bấm vào tuyến để xem thông số chi tiết',
          accent: color,
        }
        addRouteHitTarget(points, color, tipPayload, () => onSelectSegmentRef.current?.(seg.id))
      }

      // Trips drawn on the same waterway reference overlap exactly, so they share one
      // hit target that names every trip and selects them in turn.
      for (const [key, group] of sharedGroups) {
        const first = group[0]
        const ids = group.map((r) => r.seg.id)
        const tipPayload: FloatingTooltipState = {
          id: `shared:${key}:${ids.join(',')}`,
          badge: group.length > 1 ? `Sà lan · ${group.length} chuyến chung tuyến` : describeSegmentMode(first.seg),
          title: `${first.seg.fromName} → ${first.seg.toName}`,
          metaLines: [
            ...group.map((r) => ({
              label: r.seg.tripLabel ? `Chuyến ${r.seg.tripLabel}` : 'Sản lượng',
              value: `${r.seg.lotCount} lô · ${r.seg.containerCount ?? '—'} cont · ${r.seg.teuTotal ?? '—'} TEU`,
            })),
            { label: 'Hình học', value: describeSegmentGeometry(first.seg) },
          ],
          note: group.length > 1 ? 'Bấm để chọn lần lượt từng chuyến' : 'Bấm vào tuyến để xem thông số chi tiết',
          accent: ROUTE_CATEGORY_STYLE.barge.color,
        }
        addRouteHitTarget(first.points, ROUTE_CATEGORY_STYLE.barge.color, tipPayload, () => {
          const current = selectedSegmentId ? ids.indexOf(selectedSegmentId) : -1
          onSelectSegmentRef.current?.(ids[(current + 1) % ids.length])
        })
      }
    }

    function addRouteHitTarget(
      points: LatLngTuple[],
      color: string,
      tipPayload: FloatingTooltipState,
      onClick: () => void,
    ) {
      if (!renderers || !routeBodyLayer) return
      // A wide transparent stroke over the drawn points makes thin lines easy to hit.
      const hitLine = L.polyline(points, {
        pane: ROUTE_BODY_PANE,
        renderer: renderers.body,
        color,
        weight: ROUTE_HIT_WEIGHT,
        opacity: 0,
        lineCap: 'round',
        lineJoin: 'round',
        smoothFactor: 0,
        noClip: true,
        className: 'f6-route-hit',
      })
      // Hover only shows the tooltip; a click selects the segment.
      hitLine.on('mouseover', (e) => {
        const ev = e.originalEvent as MouseEvent | undefined
        if (ev) showFloatingTip(tipPayload, ev.clientX, ev.clientY)
      })
      hitLine.on('mousemove', (e) => {
        const ev = e.originalEvent as MouseEvent | undefined
        if (ev) moveFloatingTip(ev.clientX, ev.clientY)
      })
      hitLine.on('mouseout', hideFloatingTip)
      hitLine.on('click', onClick)
      hitLine.addTo(routeBodyLayer)
    }

    // Fallback when selected lots have no matching network segment (e.g. a missing node).
    if (selectedShipmentIds.length > 0 && !hasActiveNetworkSegment) {
      selectionFocusSummary.allVisibleLegs.forEach(({ leg }) => {
        if (leg.mode === 'barge') return
        const points = buildGentleSchematicCurve(leg.positions[0], leg.positions[1], leg.mode).points
        const color = ROAD_COLOR
        L.polyline(points, {
          pane: ROUTE_BODY_PANE,
          renderer: renderers.body,
          color,
          weight: 3,
          dashArray: '7 6',
          interactive: false,
          smoothFactor: 0,
          noClip: true,
        }).addTo(routeBodyLayer)
        visiblePts.push(...points)
        arrowTracks.push({ color, points, animate: false, offsetPx: 0 })
      })
    }

    if (visibleGisEndpoint) {
      // The ring uses the last rendered OSM vertex. It adds no route geometry.
      L.marker(visibleGisEndpoint, {
        pane: MAP_LABELS_PANE,
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'f6-gis-endpoint',
          iconSize: [14, 14],
          iconAnchor: [7, 7],
          html: '<span aria-hidden="true"></span>',
        }),
      }).addTo(mapLabelsLayer)
      addMapLabel('gap', WATERWAY_END_LABEL, visibleGisEndpoint)
    }
    if (!isCatalog) {
      for (const { name, position } of CORRIDOR_CITY_LABELS) addMapLabel('city', name, position)
    }
    if (visibleGisEndpoint) {
      for (const { name, position } of buildRiverLabelAnchors()) addMapLabel('river', name, position)
    }

    visibleRoutePointsRef.current = visiblePts
    arrowTracksRef.current = arrowTracks
    renderArrows(map, arrowTracks)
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
    renderArrows,
    routeNetwork,
    selectedSegmentId,
    selectedShipmentIds.length,
    selectionFocusSummary.allVisibleLegs,
    showFloatingTip,
    syncNodeIcons,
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
  const hasWaterwayReference = useMemo(
    () => Boolean(!isCatalog && routeNetwork?.segments.some((seg) => resolveWaterwayDisplayPieces(seg) !== null)),
    [isCatalog, routeNetwork],
  )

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
        <div className="f6-map-toolbar__group" role="group" aria-label="Khung nhìn bản đồ">
          <button
            type="button"
            className="btn btn--secondary btn--sm f6-map-tool"
            disabled={mapModel.nodes.length === 0}
            onClick={fitAllNodes}
            title="Đưa toàn bộ tuyến hoặc điểm vào khung bản đồ"
          >
            <NavIcon pageId="results" size={14} />
            <span>Vừa khung ({mapModel.nodes.length} điểm)</span>
          </button>
          {!isCatalog && (
            <button
              type="button"
              className="btn btn--secondary btn--sm f6-map-tool"
              disabled={journeyNodes.length === 0 || isBaseMapOnly}
              onClick={fitSelectedJourney}
              title="Phóng tới hành trình của lô hoặc tuyến đang chọn"
            >
              <MapToolIcon kind="locate" />
              <span>Căn lô đang chọn</span>
            </button>
          )}
        </div>
        {!isCatalog && (
          <div className="f6-map-toolbar__group" role="group" aria-label="Hiệu ứng dòng chảy trên tuyến">
            <button
              type="button"
              className={`btn btn--secondary btn--sm f6-map-tool f6-map-tool--toggle${isAnimationEnabled ? ' f6-map-tool--on' : ''}`}
              aria-pressed={isAnimationEnabled}
              title="Bật hoặc tắt hiệu ứng dòng chảy trên tuyến đang chọn (minh họa hướng đi, không phải GPS)"
              onClick={() => {
                setIsAnimationEnabled((prev) => {
                  const next = !prev
                  if (!next) setIsAnimationPaused(false)
                  return next
                })
              }}
            >
              <span className="f6-map-tool__dot" aria-hidden="true" />
              <span>{isAnimationEnabled ? 'Animation: Bật' : 'Animation: Tắt'}</span>
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm f6-map-tool"
              disabled={!isAnimationEnabled}
              aria-pressed={isAnimationPaused}
              onClick={() => setIsAnimationPaused((prev) => !prev)}
              title={isAnimationPaused ? 'Tiếp tục hiệu ứng dòng chảy' : 'Tạm dừng hiệu ứng dòng chảy'}
            >
              <MapToolIcon kind={isAnimationPaused ? 'play' : 'pause'} />
              <span>{isAnimationPaused ? 'Tiếp tục' : 'Tạm dừng'}</span>
            </button>
          </div>
        )}
        {!isCatalog && (
          <div className="f6-map-toolbar__group f6-map-toolbar__group--end" role="group" aria-label="Kích thước bản đồ">
            {onToggleExpand && !isFullscreen && (
              <button
                type="button"
                className="btn btn--secondary btn--sm f6-map-tool f6-map-tool--icon"
                onClick={onToggleExpand}
                aria-pressed={isExpanded}
                aria-label={isExpanded ? 'Thu gọn bản đồ' : 'Mở rộng bản đồ'}
                title={isExpanded ? 'Thu gọn bản đồ, hiện lại danh sách tuyến' : 'Mở rộng bản đồ ra toàn bộ chiều ngang'}
              >
                <MapToolIcon kind="expand" />
                <span className="f6-map-tool__compact-text" aria-hidden="true">
                  {isExpanded ? 'Thu gọn' : 'Mở rộng'}
                </span>
              </button>
            )}
            <button
              type="button"
              className="btn btn--secondary btn--sm f6-map-tool f6-map-tool--icon"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              title={isFullscreen ? 'Thoát chế độ toàn màn hình' : 'Xem bản đồ toàn màn hình'}
            >
              <MapToolIcon kind="fullscreen" />
              <span className="f6-map-tool__compact-text" aria-hidden="true">
                {isFullscreen ? 'Thoát' : 'Toàn màn hình'}
              </span>
            </button>
          </div>
        )}
      </div>

      {tileOfflineNotice && (
        <div className="f6-schematic-notice" role="status">
          <InfoIcon size={14} />
          <span>
            Không tải được nền bản đồ — vẫn giữ tọa độ WGS84 trên lưới phẳng.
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
        className={`f6-leaflet-stage f6-leaflet-stage--light-network${isCatalog ? '' : ' f6-leaflet-stage--gis'}${hasDisplayedRoutes ? ' f6-leaflet-stage--routes-active' : ''}${tileOfflineNotice ? ' f6-leaflet-stage--offline' : ''}`}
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

        {focusCard && (
          <div className="f6-map-focus-card" role="status" aria-live="polite">
            <div className="f6-map-focus-card__badge">
              {focusCard.isSegment && focusCard.category ? (
                <RouteLineSwatch category={focusCard.category} dashed={focusCard.dashed} />
              ) : (
                <span
                  className="f6-map-focus-card__dot"
                  style={{
                    backgroundColor: focusCard.category
                      ? ROUTE_CATEGORY_STYLE[focusCard.category].color
                      : '#64748B',
                  }}
                />
              )}
              <span>{focusCard.badge}</span>
            </div>
            <strong className="f6-map-focus-card__title">{focusCard.title}</strong>
            <dl className="f6-map-focus-card__rows">
              {focusCard.rows.map((row) => (
                <div key={row.label}>
                  <dt>{row.label}</dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        <details
          className={`f6-map-legend${isCatalog ? '' : ' f6-map-legend--bar'}`}
          open={isLegendOpen}
          onToggle={(e) => setIsLegendOpen(e.currentTarget.open)}
        >
          <summary className="f6-map-legend__summary">
            <span>Chú giải</span>
          </summary>
          {isCatalog ? (
            <div className="f6-map-legend__body">
              <div className="f6-map-legend__section">
                <span className="f6-map-legend__heading">Điểm</span>
                <ul className="f6-map-legend__grid">
                  {LEGEND_POINT_ITEMS.map((item) => (
                    <li key={item.key} title={MAP_NODE_ROLE_META[item.role].label}>
                      <span
                        className="f6-map-legend__dot"
                        style={{ backgroundColor: LIGHT_NODE_STYLE[item.role].color }}
                      />
                      <span>{item.label}</span>
                    </li>
                  ))}
                  <li>
                    <span className="f6-map-legend__dot f6-map-legend__dot--ring" />
                    <span>Bến sà lan</span>
                  </li>
                </ul>
              </div>
            </div>
          ) : (
            <ul className="f6-map-legend__items">
              {LEGEND_POINT_ITEMS.map((item) => (
                <li key={item.key} title={MAP_NODE_ROLE_META[item.role].label}>
                  <span
                    className="f6-map-legend__dot"
                    style={{ backgroundColor: LIGHT_NODE_STYLE[item.role].color }}
                  />
                  <span>{item.label}</span>
                </li>
              ))}
              <li>
                <span className="f6-map-legend__dot f6-map-legend__dot--ring" />
                <span>Bến sà lan</span>
              </li>
              {legendRouteItems.map((item: LegendRouteItem) => (
                <li key={item.key}>
                  <RouteLineSwatch category={item.category} dashed={item.dashed} />
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>

      {!isCatalog && routeNetwork && (routeNetwork.missingGeometryNotes.length > 0 || hasWaterwayReference) && (
        <div className="f6-schematic-notice" role="note">
          <InfoIcon size={14} />
          <span>
            {hasWaterwayReference
              ? `Vòng tròn đánh dấu điểm kết thúc tham chiếu sông OpenStreetMap (ODbL). ${WATERWAY_GAP_NOTICE} Hình học tham chiếu chưa được xác minh là luồng vận tải. Hình vẽ không thay đổi quãng đường, chi phí hay phát thải.`
              : 'Nét đứt là hình học minh họa, không phải GPS hay luồng thủy đã xác minh. Chặng sà lan thiếu hình học tham chiếu được giữ trong danh sách.'}{' '}
            Hiệu ứng dòng chảy chỉ minh họa hướng đi, không phải vị trí GPS.
          </span>
        </div>
      )}
    </div>
  )
}

/** Small stroke icons for the map toolbar, drawn in the button's text colour. */
function MapToolIcon({ kind }: { kind: 'locate' | 'play' | 'pause' | 'expand' | 'fullscreen' }) {
  const paths: Record<typeof kind, string> = {
    locate: 'M8 2v2.2M8 11.8V14M2 8h2.2M11.8 8H14M8 11.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z',
    play: 'M5 3.5v9l7-4.5-7-4.5Z',
    pause: 'M5.5 3.5v9M10.5 3.5v9',
    expand: 'M2.5 8h11M5 5.5 2.5 8 5 10.5M11 5.5 13.5 8 11 10.5',
    fullscreen: 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10',
  }
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d={paths[kind]} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
