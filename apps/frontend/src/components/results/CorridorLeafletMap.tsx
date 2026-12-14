import { useEffect, useMemo, useRef, useState } from 'react'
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
  type F6SchematicLeg,
  type F6ViewportState,
} from '../../utils/resultsViewHelpers'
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
}

const DIM_PANE = 'f6DimPane'
const ROUTES_PANE = 'f6RoutesPane'
const ARROWS_PANE = 'f6ArrowsPane'
const VEHICLES_PANE = 'f6VehiclesPane'
const MARKERS_PANE = 'f6MarkersPane'

const ROAD_COLOR = '#D97706'
const BARGE_COLOR = '#0D9488'
const EMPTY_VIEWPORT: F6ViewportState = {
  initialized: false,
  selectionKey: null,
  fittedSelection: false,
}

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
    paddingTopLeft: [40, 40],
    paddingBottomRight: [110, 72],
    maxZoom: 12,
  })
}

function fitJourneyBounds(map: L.Map, nodes: F6MapNode[]): void {
  if (nodes.length === 0) return
  const bounds = L.latLngBounds(
    nodes.map((n) => [n.latitude, n.longitude] as [number, number]),
  )
  map.fitBounds(bounds, {
    paddingTopLeft: [54, 54],
    paddingBottomRight: [120, 82],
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
  const viewportRef = useRef(EMPTY_VIEWPORT)
  const hasTileLoadedRef = useRef(false)
  const tileErrorCountRef = useRef(0)

  const onSelectNodeRef = useRef(onSelectNode)
  const onSelectShipmentRef = useRef(onSelectShipment)
  const selectedNodeCodeRef = useRef(selectedNodeCode)
  useEffect(() => {
    onSelectNodeRef.current = onSelectNode
    onSelectShipmentRef.current = onSelectShipment
    selectedNodeCodeRef.current = selectedNodeCode
  }, [onSelectNode, onSelectShipment, selectedNodeCode])

  const [showSchematicLayer, setShowSchematicLayer] = useState(false)
  const [tileOfflineNotice, setTileOfflineNotice] = useState(false)

  const focusElements = useMemo(
    () =>
      selectFocusMapElements(mapModel, selectedAllocation, showSchematicLayer),
    [mapModel, selectedAllocation, showSchematicLayer],
  )

  const hasNodes = mapModel.nodes.length > 0
  const selectionKey =
    focusElements.isFocusActive && selectedAllocation
      ? `${selectedAllocation.planId}:${selectedAllocation.allocationId}`
      : null
  const journeyNodes = useMemo(
    () => mapModel.nodes.filter((node) => focusElements.journeyNodeCodes.has(node.code)),
    [mapModel.nodes, focusElements.journeyNodeCodes],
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
      viewportRef.current = EMPTY_VIEWPORT
    }
  }, [])

  // Render strictly at most ONE selected shipment's minimal route + isometric 3D vehicle icons
  useEffect(() => {
    const map = mapRef.current
    const routesLayer = routesLayerRef.current
    const vehiclesLayer = vehiclesLayerRef.current
    const arrowsLayer = arrowsLayerRef.current
    if (!map || !routesLayer || !vehiclesLayer || !arrowsLayer) return

    routesLayer.clearLayers()
    activeLegsRef.current = focusElements.visibleLegs

    for (const leg of focusElements.visibleLegs) {
      const color = leg.mode === 'barge' ? BARGE_COLOR : ROAD_COLOR
      const curve = buildGentleSchematicCurve(
        leg.positions[0],
        leg.positions[1],
        leg.mode,
      )

      // Minimal logistics dashed route: 2.2px, short 3 5 dash, round cap/join, no heavy casing/glow
      const line = L.polyline(curve.points, {
        pane: ROUTES_PANE,
        color,
        weight: 2.2,
        opacity: 0.9,
        dashArray: '3 5',
        lineCap: 'round',
        lineJoin: 'round',
      })
      line.bindTooltip(
        tooltipText(`Sơ đồ minh họa · ${leg.shipmentLabel} · ${leg.mode === 'barge' ? 'Đa phương thức (Sà lan)' : 'Xe tải'}: ${leg.fromCode} → ${leg.toCode}`),
        { sticky: true },
      )
      line.on('click', () => onSelectShipmentRef.current(leg.shipmentId))
      line.addTo(routesLayer)

      // Crisp small coordinate vertex dots at exact start/end WGS84 points
      for (const pt of leg.positions) {
        L.circleMarker(pt, {
          pane: ROUTES_PANE,
          radius: 3.2,
          color: '#ffffff',
          weight: 1.5,
          fillColor: color,
          fillOpacity: 1,
          interactive: false,
        }).addTo(routesLayer)
      }
    }

    syncZoomDependentLayers(
      map,
      focusElements.visibleLegs,
      vehiclesLayer,
      arrowsLayer,
    )
  }, [focusElements.visibleLegs])

  // Keep marker identity stable across selection changes so Leaflet popups remain open.
  useEffect(() => {
    const markersLayer = markersLayerRef.current
    if (!markersLayer) return

    markersLayer.clearLayers()
    nodeMarkersRef.current.clear()

    for (const node of focusElements.visibleNodes) {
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
  }, [
    focusElements.visibleNodes,
  ])

  // Selection/focus changes update marker presentation without replacing the
  // Leaflet marker objects that own open popups.
  useEffect(() => {
    for (const node of focusElements.visibleNodes) {
      const marker = nodeMarkersRef.current.get(node.code)
      if (!marker) continue

      const inSelectedJourney = focusElements.journeyNodeCodes.has(node.code)
      const isSelected = selectedNodeCode === node.code
      const isDimmed =
        !focusElements.isFocusActive &&
        Boolean(selectedAllocation) &&
        !inSelectedJourney &&
        !isSelected

      marker.setIcon(
        createPinDivIcon(
          node,
          inSelectedJourney,
          isSelected,
          isDimmed,
          focusElements.isFocusActive,
        ),
      )
      marker.setZIndexOffset(isSelected ? 750 : inSelectedJourney ? 680 : 120)
    }
  }, [
    focusElements.isFocusActive,
    focusElements.journeyNodeCodes,
    focusElements.visibleNodes,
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
  }, [hasNodes])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const decision = decideF6ViewportFit(
      viewportRef.current, selectionKey, hasNodes, journeyNodes.length > 0,
    )
    viewportRef.current = decision.state
    if (decision.fit === 'journey') fitJourneyBounds(map, journeyNodes)
    if (decision.fit === 'corridor') fitCorridorBounds(map, mapModel.nodes)
  }, [hasNodes, journeyNodes, mapModel.nodes, selectionKey])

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
          <StatusBadge tone="neutral">
            Chưa có GeoJSON/Polyline
          </StatusBadge>
        </div>

        {!isCatalog && (
        <label
          className={
            showSchematicLayer
              ? 'f6-schematic-toggle f6-schematic-toggle--active'
              : 'f6-schematic-toggle'
          }
          title="Khi bật và chọn 1 lô, bản đồ chuyển sang Focus Mode chỉ hiển thị hành trình, phương tiện minh họa và điểm liên quan của lô đó."
        >
          <input
            type="checkbox"
            checked={showSchematicLayer}
            onChange={(e) => setShowSchematicLayer(e.target.checked)}
          />
          <NavIcon pageId="catalog" size={14} />
          <span>Hiện lớp sơ đồ kết nối minh họa</span>
        </label>
        )}
      </div>

      {showSchematicLayer && (
        <div
          className="f6-schematic-notice"
          role="note"
          title="Sơ đồ nét đứt nối trực quan các điểm WGS84 theo phương thức phân bổ; chưa thay thế đường bộ OSM hay thủy lộ thật và không dùng để tính cước hoặc vị trí GPS."
        >
          <InfoIcon size={14} />
          <span>
            <strong>Sơ đồ minh họa — không phải tuyến thực tế.</strong>
            {!selectedAllocation &&
              ' Chọn 1 lô ở bảng bên dưới để hiển thị hành trình.'}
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
        className={
          focusElements.isFocusActive
            ? 'f6-leaflet-stage f6-leaflet-stage--focus-active'
            : showSchematicLayer
              ? 'f6-leaflet-stage f6-leaflet-stage--focus-idle'
              : 'f6-leaflet-stage'
        }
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
          {showSchematicLayer && (
            <div className="f6-floating-legend__routes">
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--road" />
                <span>Xe tải</span>
              </span>
              <span className="f6-legend-item">
                <span className="f6-legend-line f6-legend-line--barge" />
                <span>Sà lan</span>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
