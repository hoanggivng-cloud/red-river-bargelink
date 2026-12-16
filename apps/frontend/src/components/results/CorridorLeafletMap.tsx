import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { F6AllocationViewRecord } from '../../types/planning'
import { formatCoordinates } from '../../utils/formatters'
import {
  MAP_NODE_ROLE_META,
  selectFocusMapElements,
  type F6MapModel,
  type F6MapNode,
  type F6SchematicLeg,
} from '../../utils/resultsViewHelpers'
import {
  formatSegmentTitle,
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
} from './IsometricVehicles'

type CorridorLeafletMapProps = {
  mapModel: F6MapModel
  selectedAllocation: F6AllocationViewRecord | null
  selectedNodeCode: string | null
  onSelectNode: (nodeCode: string | null) => void
  onSelectShipment: (shipmentId: string) => void
  /** `catalog` shows F1 locations without a plan: no journey or schematic controls. */
  variant?: 'plan' | 'catalog'
  planId?: string | null
  routeNetwork?: F6FullRouteNetwork | null
  filter?: F6MapFilterState
  selectedSegmentId?: string | null
  onSelectSegment?: (segmentId: string | null) => void
  isExpanded?: boolean
  onToggleExpand?: () => void
}

const DIM_PANE = 'f6DimPane'
const ROUTES_PANE = 'f6RoutesPane'
const ARROWS_PANE = 'f6ArrowsPane'
const VEHICLES_PANE = 'f6VehiclesPane'
const MARKERS_PANE = 'f6MarkersPane'

const ROAD_COLOR = '#17375e'
const FEEDER_COLOR = '#d97706'
const BARGE_COLOR = '#0d9488'
const TRANSFER_COLOR = '#64748b'

function getPinAnchorForRole(role: F6MapNode['role']): [number, number] {
  // Separate ICD_GATE / ICD_BERTH & PORT_GATE / PORT_BERTH labels without moving real coordinates
  if (role === 'icd_berth' || role === 'port_berth') return [19, -3]
  return [19, 22]
}

function createPinDivIcon(
  node: F6MapNode,
  isHighlighted: boolean,
  isSelectedNode: boolean,
  isDimmed: boolean,
  isFocusActive: boolean,
): L.DivIcon {
  const meta = MAP_NODE_ROLE_META[node.role]
  const cls = [
    'f6-map-pin',
    `f6-map-pin--${node.role}`,
    isHighlighted ? 'f6-map-pin--highlighted' : '',
    isFocusActive && isHighlighted ? 'f6-map-pin--lifted' : '',
    isSelectedNode ? 'f6-map-pin--selected' : '',
    isDimmed ? 'f6-map-pin--dimmed' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return L.divIcon({
    className: 'f6-map-pin-wrapper',
    iconSize: [38, 19],
    iconAnchor: getPinAnchorForRole(node.role),
    popupAnchor: [0, -12],
    html: `<span class="${cls}" style="--pin-color:${meta.color};--pin-bg:${meta.bg}">${meta.shortTag}</span>`,
  })
}

function createSlimChevronDivIcon(
  mode: 'road' | 'barge',
  angleDeg: number,
): L.DivIcon {
  const stroke = mode === 'barge' ? BARGE_COLOR : ROAD_COLOR
  return L.divIcon({
    className: 'f6-map-arrow-wrapper',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<svg width="14" height="14" viewBox="0 0 24 24" style="transform: rotate(${angleDeg.toFixed(1)}deg); filter: drop-shadow(0 1px 1.5px rgba(255, 255, 255, 0.9));" aria-hidden="true"><path d="M5 15L12 7L19 15" fill="none" stroke="${stroke}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  })
}

function createVehicleDivIcon(
  mode: 'road' | 'barge',
  widthPx: number,
  isWestbound: boolean,
): L.DivIcon {
  const heightPx = Math.round((widthPx * 48) / 64)
  const svg =
    mode === 'barge'
      ? buildIsometricBargeSvg(widthPx, isWestbound)
      : buildIsometricTruckSvg(widthPx, isWestbound)

  return L.divIcon({
    className: 'f6-vehicle-marker-wrapper',
    iconSize: [widthPx, heightPx],
    iconAnchor: [Math.round(widthPx / 2), Math.round(heightPx * 0.62)],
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

function tooltipText(value: string): HTMLElement {
  const element = document.createElement('span')
  element.textContent = value
  return element
}

function syncZoomDependentLayers(
  map: L.Map,
  legs: F6SchematicLeg[],
  vehiclesLayer: L.LayerGroup,
  arrowsLayer: L.LayerGroup,
): void {
  vehiclesLayer.clearLayers()
  arrowsLayer.clearLayers()

  for (const leg of legs) {
    const curve = buildGentleSchematicCurve(
      leg.positions[0],
      leg.positions[1],
      leg.mode,
    )

    const pStart = map.latLngToLayerPoint(leg.positions[0])
    const pEnd = map.latLngToLayerPoint(leg.positions[1])
    const pixelLength = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y)

    // Dynamic vehicle width (36–46px) proportional to current zoom span without mutating viewport
    const vehicleWidthPx = Math.max(
      36,
      Math.min(46, Math.round(pixelLength * 0.45)),
    )
    const vehicleMarker = L.marker(curve.vehicleLatLng, {
      pane: VEHICLES_PANE,
      icon: createVehicleDivIcon(leg.mode, vehicleWidthPx, curve.isWestbound),
      zIndexOffset: 580,
    })
    vehicleMarker.bindTooltip(
      tooltipText(leg.mode === 'barge'
        ? `Sà lan minh họa (${leg.tripId ?? 'chuyến'}) · không phải vị trí GPS`
        : 'Xe đầu kéo container minh họa · không phải vị trí GPS'),
      { direction: 'top', offset: [0, -14] },
    )
    vehicleMarker.addTo(vehiclesLayer)

    // Single slim chevron directional arrow cleanly ahead of vehicle (skip if too short to avoid overlap)
    if (pixelLength >= 58) {
      L.marker(curve.arrowLatLng, {
        pane: ARROWS_PANE,
        icon: createSlimChevronDivIcon(leg.mode, curve.arrowAngleDeg),
        interactive: false,
        keyboard: false,
        zIndexOffset: 480,
      }).addTo(arrowsLayer)
    }
  }
}

/**
 * Leaflet 1.9 ends a zoom animation from a 250 ms timer that map.remove() does
 * not cancel; when it fires after unmount, the removed map pane throws
 * "Cannot read properties of undefined (reading '_leaflet_pos')" (AUD-07).
 * Finishing the animation while the panes still exist makes that timer a no-op.
 */
function finishPendingZoomAnimation(map: L.Map): void {
  const internals = map as unknown as {
    _animatingZoom?: boolean
    _onZoomTransitionEnd?: () => void
  }
  if (internals._animatingZoom && typeof internals._onZoomTransitionEnd === 'function') {
    internals._onZoomTransitionEnd()
  }
}

function fitCorridorBounds(map: L.Map, nodes: F6MapNode[]): void {
  if (nodes.length === 0) return
  const bounds = L.latLngBounds(
    nodes.map((n) => [n.latitude, n.longitude] as [number, number]),
  )
  map.fitBounds(bounds, {
    paddingTopLeft: [48, 48],
    paddingBottomRight: [68, 132],
    maxZoom: 11,
  })
}

function fitJourneyBounds(map: L.Map, nodes: F6MapNode[]): void {
  if (nodes.length === 0) return
  const bounds = L.latLngBounds(
    nodes.map((n) => [n.latitude, n.longitude] as [number, number]),
  )
  map.fitBounds(bounds, {
    paddingTopLeft: [54, 54],
    paddingBottomRight: [80, 128],
    maxZoom: 11,
  })
}

export default function CorridorLeafletMap({
  mapModel,
  selectedAllocation,
  selectedNodeCode,
  onSelectNode,
  onSelectShipment,
  variant = 'plan',
  planId = null,
  routeNetwork = null,
  filter = { kind: 'all' },
  selectedSegmentId = null,
  onSelectSegment,
  isExpanded = false,
  onToggleExpand,
}: CorridorLeafletMapProps) {
  const isCatalog = variant === 'catalog'
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersLayerRef = useRef<L.LayerGroup | null>(null)
  const nodeMarkersRef = useRef(new Map<string, L.Marker>())
  const routesLayerRef = useRef<L.LayerGroup | null>(null)
  const vehiclesLayerRef = useRef<L.LayerGroup | null>(null)
  const arrowsLayerRef = useRef<L.LayerGroup | null>(null)
  const activeLegsRef = useRef<F6SchematicLeg[]>([])
  const lastFitScopeRef = useRef<string | null>(null)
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

  const focusElements = useMemo(
    () =>
      selectFocusMapElements(mapModel, selectedAllocation, Boolean(selectedAllocation)),
    [mapModel, selectedAllocation],
  )

  const hasNodes = mapModel.nodes.length > 0
  const journeyNodes = useMemo(
    () => mapModel.nodes.filter((node) => focusElements.journeyNodeCodes.has(node.code)),
    [mapModel.nodes, focusElements.journeyNodeCodes],
  )
  const planFitScope = isCatalog
    ? `catalog:${mapModel.nodes.length}`
    : `${planId ?? 'no-plan'}:${mapModel.nodes.length}:${routeNetwork?.segments.length ?? 0}`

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
    })

    // Separate Leaflet panes: background tiles -> dim veil -> minimal routes -> arrows -> 3D vehicles -> pins
    const dimPane = map.createPane(DIM_PANE)
    dimPane.style.zIndex = '260'
    dimPane.style.pointerEvents = 'none'
    dimPane.classList.add('f6-dim-pane')

    const routesPane = map.createPane(ROUTES_PANE)
    routesPane.style.zIndex = '440'

    const arrowsPane = map.createPane(ARROWS_PANE)
    arrowsPane.style.zIndex = '460'
    arrowsPane.style.pointerEvents = 'none'

    const vehiclesPane = map.createPane(VEHICLES_PANE)
    vehiclesPane.style.zIndex = '560'

    const markersPane = map.createPane(MARKERS_PANE)
    markersPane.style.zIndex = '650'

    L.rectangle(
      [
        [-85, -180],
        [85, 180],
      ],
      {
        pane: DIM_PANE,
        stroke: false,
        fillColor: '#f8fafc',
        fillOpacity: 1,
        interactive: false,
      },
    ).addTo(map)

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

    const routesLayer = L.layerGroup().addTo(map)
    const vehiclesLayer = L.layerGroup().addTo(map)
    const arrowsLayer = L.layerGroup().addTo(map)
    const markersLayer = L.layerGroup().addTo(map)

    // Rescale 3D vehicle SVGs & chevron visibility imperatively on zoomend without React re-render or fitBounds
    const handleZoomEnd = () => {
      syncZoomDependentLayers(
        map,
        activeLegsRef.current,
        vehiclesLayer,
        arrowsLayer,
      )
    }
    map.on('zoomend', handleZoomEnd)

    mapRef.current = map
    routesLayerRef.current = routesLayer
    vehiclesLayerRef.current = vehiclesLayer
    arrowsLayerRef.current = arrowsLayer
    markersLayerRef.current = markersLayer

    return () => {
      tileLayer.off()
      map.off('zoomend', handleZoomEnd)
      map.off()
      finishPendingZoomAnimation(map)
      map.stop()
      map.remove()
      mapRef.current = null
      routesLayerRef.current = null
      vehiclesLayerRef.current = null
      arrowsLayerRef.current = null
      markersLayerRef.current = null
      nodeMarkers.clear()
      activeLegsRef.current = []
      lastFitScopeRef.current = null
    }
  }, [])

  // Render full MILP route network (4 distinct leg types: direct road, feeder road, shared dashed barge, internal transfer)
  useEffect(() => {
    const map = mapRef.current
    const routesLayer = routesLayerRef.current
    const vehiclesLayer = vehiclesLayerRef.current
    const arrowsLayer = arrowsLayerRef.current
    if (!map || !routesLayer || !vehiclesLayer || !arrowsLayer) return

    routesLayer.clearLayers()

    if (!isCatalog && routeNetwork && routeNetwork.segments.length > 0) {
      const orderedSegments: F6AggregatedRouteSegment[] = [...routeNetwork.segments].sort((a, b) => {
        const aHi = isSegmentHighlighted(a, filter, selectedAllocation?.shipmentId ?? null, selectedSegmentId) ? 1 : 0
        const bHi = isSegmentHighlighted(b, filter, selectedAllocation?.shipmentId ?? null, selectedSegmentId) ? 1 : 0
        return aHi - bHi
      })

      for (const seg of orderedSegments) {
        const color =
          seg.segmentKind === 'road_direct'
            ? ROAD_COLOR
            : seg.segmentKind === 'road_feeder'
              ? FEEDER_COLOR
              : seg.segmentKind === 'barge_waterway'
                ? BARGE_COLOR
                : TRANSFER_COLOR

        const highlighted = isSegmentHighlighted(
          seg,
          filter,
          selectedAllocation?.shipmentId ?? null,
          selectedSegmentId,
        )
        const hasFocusFilter =
          Boolean(selectedSegmentId) ||
          Boolean(selectedAllocation) ||
          filter.kind !== 'all'

        const isInternalTransfer =
          seg.segmentKind === 'icd_transfer' || seg.segmentKind === 'port_transfer'
        const isDashed = seg.geometryKind === 'schematic'
        const dashArray = !isDashed
          ? undefined
          : seg.segmentKind === 'barge_waterway'
            ? '8 6'
            : '3 4'

        const weight = isInternalTransfer
          ? highlighted
            ? (hasFocusFilter ? 2.6 : 1.9)
            : 1.4
          : highlighted
            ? (hasFocusFilter ? 4.2 : 3.0)
            : 2.0

        const line = L.polyline(seg.positions, {
          pane: ROUTES_PANE,
          color,
          weight,
          opacity: highlighted ? 0.94 : 0.18,
          dashArray,
          lineCap: 'round',
          lineJoin: 'round',
        })

        const title = formatSegmentTitle(seg)
        const tripTag = seg.tripLabel ? ` · Chuyến ${seg.tripLabel}` : ''
        const distTag = seg.geometryKind === 'osm_verified' && seg.distanceKm ? ` (${seg.distanceKm} km)` : ''
        const statsTag = `${seg.lotCount} lô · ${seg.containerCount ?? '—'} cont · ${seg.teuTotal ?? '—'} TEU`
        line.bindTooltip(
          tooltipText(
            `${title}${tripTag}${distTag} · ${statsTag} — ${seg.geometryLabel}`,
          ),
          { sticky: true },
        )
        line.on('click', () => {
          onSelectSegmentRef.current?.(seg.id)
        })
        line.addTo(routesLayer)
      }
    }

    const legsForVehicles = selectedAllocation ? focusElements.visibleLegs : []
    activeLegsRef.current = legsForVehicles
    syncZoomDependentLayers(map, legsForVehicles, vehiclesLayer, arrowsLayer)
  }, [
    isCatalog,
    routeNetwork,
    filter,
    selectedAllocation,
    selectedSegmentId,
    focusElements.visibleLegs,
  ])

  // Keep all corridor nodes visible (dimming non-matching ones when focusing a shipment)
  useEffect(() => {
    const markersLayer = markersLayerRef.current
    if (!markersLayer) return

    markersLayer.clearLayers()
    nodeMarkersRef.current.clear()

    for (const node of mapModel.nodes) {
      const marker = L.marker([node.latitude, node.longitude], {
        pane: MARKERS_PANE,
      })

      marker.bindPopup(() =>
        buildPopupElement(node, (code) => {
          onSelectNodeRef.current(selectedNodeCodeRef.current === code ? null : code)
        }),
      )
      marker.bindTooltip(tooltipText(`${node.code} · ${node.name}`), {
        direction: 'top',
        offset: [0, -12],
      })
      marker.on('click', () => {
        onSelectNodeRef.current(node.code)
      })
      marker.addTo(markersLayer)
      nodeMarkersRef.current.set(node.code, marker)
    }
  }, [mapModel.nodes])

  useEffect(() => {
    for (const node of mapModel.nodes) {
      const marker = nodeMarkersRef.current.get(node.code)
      if (!marker) continue

      const inSelectedJourney = focusElements.journeyNodeCodes.has(node.code)
      const isSelected = selectedNodeCode === node.code
      const isDimmed =
        Boolean(selectedAllocation) &&
        !inSelectedJourney &&
        !isSelected

      marker.setIcon(
        createPinDivIcon(
          node,
          inSelectedJourney,
          isSelected,
          isDimmed,
          Boolean(selectedAllocation),
        ),
      )
      marker.setZIndexOffset(isSelected ? 750 : inSelectedJourney ? 680 : 120)
    }
  }, [
    focusElements.journeyNodeCodes,
    mapModel.nodes,
    selectedAllocation,
    selectedNodeCode,
  ])

  const fitAllNodes = () => {
    const map = mapRef.current
    if (!map) return
    fitCorridorBounds(map, mapModel.nodes)
  }

  const fitSelectedJourney = () => {
    const map = mapRef.current
    if (!map) return
    fitJourneyBounds(map, journeyNodes)
  }

  // Keep the canvas mounted while data loads, including a catalogue that arrives after the plan.
  useEffect(() => {
    if (hasNodes) mapRef.current?.invalidateSize({ pan: false })
  }, [hasNodes, isExpanded])

  // Auto-fit only when plan/catalog scope changes; never reset zoom while user pans/zooms or clicks lots
  useEffect(() => {
    const map = mapRef.current
    if (!map || !hasNodes) return
    if (lastFitScopeRef.current !== planFitScope) {
      lastFitScopeRef.current = planFitScope
      fitCorridorBounds(map, mapModel.nodes)
    }
  }, [hasNodes, mapModel.nodes, planFitScope])

  return (
    <div className="f6-map-shell">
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
              disabled={journeyNodes.length === 0}
              onClick={fitSelectedJourney}
            >
              <span>Căn lô đang chọn</span>
            </button>
          )}
          {!isCatalog && routeNetwork && (
            <>
              <StatusBadge tone="info">
                {routeNetwork.osmRouteCount} tuyến đường bộ OSM
              </StatusBadge>
              {routeNetwork.schematicSegmentCount > 0 && (
                <StatusBadge tone="neutral">
                  {routeNetwork.schematicSegmentCount} chặng minh họa nét đứt
                </StatusBadge>
              )}
            </>
          )}
        </div>

        {!isCatalog && onToggleExpand && (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={onToggleExpand}
          >
            {isExpanded ? 'Thu gọn bản đồ' : 'Mở rộng bản đồ'}
          </button>
        )}
      </div>

      {!isCatalog && routeNetwork && routeNetwork.missingGeometryNotes.length > 0 && (
        <div
          className="f6-schematic-notice"
          role="note"
        >
          <InfoIcon size={14} />
          <span>
            <strong>Nét liền (xanh navy / cam):</strong> Hình học đường bộ OSM – chưa xác minh thực địa.{' '}
            <strong>Nét đứt xanh ngọc:</strong> Tuyến sà lan minh họa – chưa xác minh hình học đường thủy (không dùng tính khoảng cách/chi phí).{' '}
            <strong>Nét đứt xám:</strong> Trung chuyển nội bộ cổng–bến (minh họa).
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
        hidden={!hasNodes}
        className="f6-leaflet-stage"
      >
        <div
          ref={containerRef}
          className="f6-leaflet-canvas"
          aria-label="Bản đồ hành lang Bắc Ninh – ICD Quế Võ – TC-HICT"
        />

        <div className="f6-floating-legend" aria-label="Chú giải bản đồ">
          <div className="f6-floating-legend__nodes">
            {(
              ['kcn', 'icd_gate', 'icd_berth', 'port_gate', 'port_berth'] as const
            ).map((role) => {
              const meta = MAP_NODE_ROLE_META[role]
              return (
                <span key={role} className="f6-legend-item" title={meta.label}>
                  <span
                    className="f6-legend-swatch"
                    style={{
                      backgroundColor: meta.bg,
                      borderColor: meta.color,
                      color: meta.color,
                    }}
                  >
                    {meta.shortTag}
                  </span>
                  <span className="f6-legend-label">{meta.label}</span>
                </span>
              )
            })}
          </div>
          {!isCatalog && (
            <div className="f6-floating-legend__routes">
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--road-solid" />
                <span>Xe tải trực tiếp</span>
              </span>
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--feeder-solid" />
                <span>Xe tải đến ICD</span>
              </span>
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--barge-dashed" />
                <span>Sà lan</span>
              </span>
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--transfer-dashed" />
                <span>Trung chuyển nội bộ</span>
              </span>
              <span className="f6-legend-item f6-legend-item--note">
                <span>Nét liền: Hình học đường bộ OSM – chưa xác minh thực địa</span>
              </span>
              <span className="f6-legend-item f6-legend-item--note">
                <span>Nét đứt: Tuyến minh họa</span>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
