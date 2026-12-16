export type LatLngTuple = [number, number]

export type SchematicCurveSample = {
  points: LatLngTuple[]
  vehicleLatLng: LatLngTuple
  arrowLatLng: LatLngTuple
  arrowAngleDeg: number
  isWestbound: boolean
}

function interpolateQuadratic(
  p0: LatLngTuple,
  ctrl: LatLngTuple,
  p1: LatLngTuple,
  t: number,
): LatLngTuple {
  const mt = 1 - t
  return [
    mt * mt * p0[0] + 2 * mt * t * ctrl[0] + t * t * p1[0],
    mt * mt * p0[1] + 2 * mt * t * ctrl[1] + t * t * p1[1],
  ]
}

function tangentQuadratic(
  p0: LatLngTuple,
  ctrl: LatLngTuple,
  p1: LatLngTuple,
  t: number,
): { dLat: number; dLng: number } {
  const mt = 1 - t
  return {
    dLat: 2 * mt * (ctrl[0] - p0[0]) + 2 * t * (p1[0] - ctrl[0]),
    dLng: 2 * mt * (ctrl[1] - p0[1]) + 2 * t * (p1[1] - ctrl[1]),
  }
}

/**
 * Generates a subtle schematic arc (~5.5% chord bow) purely for visual legibility
 * so minimal dashed routes stay crisp without mimicking real road/river geometry.
 */
export function buildGentleSchematicCurve(
  from: LatLngTuple,
  to: LatLngTuple,
  mode: 'road' | 'barge',
  steps = 24,
): SchematicCurveSample {
  const dLat = to[0] - from[0]
  const dLng = to[1] - from[1]
  const midLat = (from[0] + to[0]) / 2
  const cosLat = Math.cos((midLat * Math.PI) / 180)
  const dx = dLng * cosLat
  const dy = dLat
  const len = Math.hypot(dx, dy)

  const bowRatio = mode === 'barge' ? -0.055 : 0.05
  const normX = len > 1e-9 ? -dy / len : 0
  const normY = len > 1e-9 ? dx / len : 0

  const ctrl: LatLngTuple = [
    midLat + normY * len * bowRatio,
    (from[1] + to[1]) / 2 + (normX * len * bowRatio) / Math.max(cosLat, 0.2),
  ]

  const points: LatLngTuple[] = []
  for (let i = 0; i <= steps; i += 1) {
    points.push(interpolateQuadratic(from, ctrl, to, i / steps))
  }

  // Place vehicle at 48% of leg, and single small chevron arrow cleanly ahead at 80%
  const vehicleLatLng = interpolateQuadratic(from, ctrl, to, 0.48)
  const arrowT = 0.8
  const arrowLatLng = interpolateQuadratic(from, ctrl, to, arrowT)
  const tang = tangentQuadratic(from, ctrl, to, arrowT)
  const arrowAngleDeg =
    (Math.atan2(tang.dLng * cosLat, tang.dLat) * 180) / Math.PI

  return {
    points,
    vehicleLatLng,
    arrowLatLng,
    arrowAngleDeg,
    isWestbound: dLng < -1e-6,
  }
}

/**
 * Samples a geographic polyline at normalized progress using geographic segment lengths.
 * The caller may interpolate the chosen segment in the map's projection.
 */
export function samplePolylineAtProgress(
  points: LatLngTuple[],
  progress: number,
  interpolate = (a: LatLngTuple, b: LatLngTuple, fraction: number): LatLngTuple => [
    a[0] + (b[0] - a[0]) * fraction,
    a[1] + (b[1] - a[1]) * fraction,
  ],
): { latLng: LatLngTuple; isWestbound: boolean; headingDeg: number } | null {
  if (points.length === 0) return null
  if (points.length === 1) {
    return { latLng: points[0], isWestbound: false, headingDeg: 0 }
  }
  const clamped = Math.max(0, Math.min(1, progress))
  const cumulative: number[] = [0]
  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    const midLat = ((a[0] + b[0]) / 2) * (Math.PI / 180)
    const dLat = b[0] - a[0]
    const dLng = (b[1] - a[1]) * Math.max(0.2, Math.cos(midLat))
    total += Math.hypot(dLat, dLng)
    cumulative.push(total)
  }
  if (total <= 1e-9) {
    return { latLng: points[0], isWestbound: false, headingDeg: 0 }
  }
  const target = total * clamped
  for (let i = 1; i < points.length; i += 1) {
    if (cumulative[i] >= target || i === points.length - 1) {
      const segStart = cumulative[i - 1]
      const segLen = Math.max(1e-9, cumulative[i] - segStart)
      const localT = Math.max(0, Math.min(1, (target - segStart) / segLen))
      const a = points[i - 1]
      const b = points[i]
      // Smooth tangent window across adjacent vertices when available
      const prevPt = points[Math.max(0, i - 1)]
      const nextPt = points[Math.min(points.length - 1, i)]
      const midLat = ((prevPt[0] + nextPt[0]) / 2) * (Math.PI / 180)
      const tLat = nextPt[0] - prevPt[0]
      const tLng = (nextPt[1] - prevPt[1]) * Math.max(0.2, Math.cos(midLat))
      const headingDeg = (Math.atan2(-tLat, tLng) * 180) / Math.PI
      return {
        latLng: interpolate(a, b, localT),
        isWestbound: b[1] - a[1] < -1e-6,
        headingDeg,
      }
    }
  }
  return { latLng: points[points.length - 1], isWestbound: false, headingDeg: 0 }
}

/**
 * Computes upright 3D isometric orientation along any polyline heading angle.
 * Flips vertically via scaleY(-1) before rotation when heading Westward so the
 * roof, containers, and wheelhouse stay visually upright instead of turning upside down.
 */
export function computeVehicleTransform(headingDeg: number): string {
  const rad = (headingDeg * Math.PI) / 180
  if (Math.cos(rad) < 0) {
    return `rotate(${headingDeg.toFixed(1)}deg) scaleY(-1)`
  }
  return `rotate(${headingDeg.toFixed(1)}deg)`
}

/**
 * Isometric 3D Container Truck (white tractor cab, royal-blue corrugated container,
 * dark steel flatbed trailer chassis, visible 3D tires/rims, and ground contact shadow).
 * Drawn with roof/height along -Y, side/wheels toward +Y, and cab nose facing +X.
 */
export function buildIsometricTruckSvg(
  widthPx: number,
  _isWestbound = false,
  headingDeg = 0,
): string {
  void _isWestbound
  const heightPx = Math.round((widthPx * 58) / 88)
  const transformCss = computeVehicleTransform(headingDeg)
  return `<div class="f6-veh-rotator" style="transform: ${transformCss};"><svg width="${widthPx}" height="${heightPx}" viewBox="0 0 88 58" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block; overflow:visible;" aria-hidden="true">
    <!-- Ground contact shadow (3D offset below chassis & tires) -->
    <ellipse cx="45" cy="46.5" rx="35" ry="7.2" fill="#0f172a" fill-opacity="0.18"/>
    <ellipse cx="46" cy="45.8" rx="31" ry="4.5" fill="#0f172a" fill-opacity="0.16"/>

    <!-- Far-side shadow wheels subtly peeking -->
    <ellipse cx="18" cy="39" rx="4.2" ry="3.4" fill="#0f172a"/>
    <ellipse cx="27" cy="39" rx="4.2" ry="3.4" fill="#0f172a"/>
    <ellipse cx="62" cy="39" rx="4.2" ry="3.4" fill="#0f172a"/>

    <!-- Trailer Flatbed Chassis & Fifth-Wheel Frame -->
    <polygon points="8,36 58,36 62,32 14,32" fill="#334155"/>
    <polygon points="8,36 58,36 58,40.5 8,40.5" fill="#1e293b" stroke="#0f172a" stroke-width="0.6"/>
    <!-- Steel hitch neck & landing leg -->
    <polygon points="55,34 65,34 65,39.5 55,39.5" fill="#334155"/>
    <rect x="44" y="39.5" width="2.5" height="4" rx="0.6" fill="#475569"/>

    <!-- Isometric 3D Royal-Blue 40ft Shipping Container -->
    <!-- Rear end-cap shadow face -->
    <polygon points="7,17 13,11 13,32 7,37" fill="#1e3a8a" stroke="#1e40af" stroke-width="0.6"/>
    <!-- Container roof (bright sunlit top isometric plane) -->
    <polygon points="7,17 13,11 59,11 54,17" fill="#60a5fa" stroke="#93c5fd" stroke-width="0.7"/>
    <!-- Roof corrugation highlights -->
    <line x1="15" y1="12" x2="11" y2="16" stroke="#3b82f6" stroke-width="0.8" stroke-opacity="0.65"/>
    <line x1="22" y1="12" x2="18" y2="16" stroke="#3b82f6" stroke-width="0.8" stroke-opacity="0.65"/>
    <line x1="29" y1="12" x2="25" y2="16" stroke="#3b82f6" stroke-width="0.8" stroke-opacity="0.65"/>
    <line x1="36" y1="12" x2="32" y2="16" stroke="#3b82f6" stroke-width="0.8" stroke-opacity="0.65"/>
    <line x1="43" y1="12" x2="39" y2="16" stroke="#3b82f6" stroke-width="0.8" stroke-opacity="0.65"/>
    <line x1="50" y1="12" x2="46" y2="16" stroke="#3b82f6" stroke-width="0.8" stroke-opacity="0.65"/>
    <!-- Container long side wall (rich royal blue) -->
    <polygon points="7,17 54,17 54,36.5 7,36.5" fill="#2563eb" stroke="#1d4ed8" stroke-width="0.8"/>
    <!-- Side corrugation vertical ribs & lighting ridges -->
    <line x1="12.5" y1="18.2" x2="12.5" y2="35.2" stroke="#1d4ed8" stroke-width="1.2"/>
    <line x1="13.8" y1="18.2" x2="13.8" y2="35.2" stroke="#60a5fa" stroke-width="0.6" stroke-opacity="0.6"/>
    <line x1="18.5" y1="18.2" x2="18.5" y2="35.2" stroke="#1d4ed8" stroke-width="1.2"/>
    <line x1="19.8" y1="18.2" x2="19.8" y2="35.2" stroke="#60a5fa" stroke-width="0.6" stroke-opacity="0.6"/>
    <line x1="24.5" y1="18.2" x2="24.5" y2="35.2" stroke="#1d4ed8" stroke-width="1.2"/>
    <line x1="25.8" y1="18.2" x2="25.8" y2="35.2" stroke="#60a5fa" stroke-width="0.6" stroke-opacity="0.6"/>
    <line x1="30.5" y1="18.2" x2="30.5" y2="35.2" stroke="#1d4ed8" stroke-width="1.2"/>
    <line x1="31.8" y1="18.2" x2="31.8" y2="35.2" stroke="#60a5fa" stroke-width="0.6" stroke-opacity="0.6"/>
    <line x1="36.5" y1="18.2" x2="36.5" y2="35.2" stroke="#1d4ed8" stroke-width="1.2"/>
    <line x1="37.8" y1="18.2" x2="37.8" y2="35.2" stroke="#60a5fa" stroke-width="0.6" stroke-opacity="0.6"/>
    <line x1="42.5" y1="18.2" x2="42.5" y2="35.2" stroke="#1d4ed8" stroke-width="1.2"/>
    <line x1="43.8" y1="18.2" x2="43.8" y2="35.2" stroke="#60a5fa" stroke-width="0.6" stroke-opacity="0.6"/>
    <line x1="48.5" y1="18.2" x2="48.5" y2="35.2" stroke="#1d4ed8" stroke-width="1.2"/>
    <!-- Top container rail & white bottom corner locks -->
    <line x1="7" y1="17" x2="54" y2="17" stroke="#bae6fd" stroke-width="1"/>
    <rect x="7" y="34.5" width="47" height="2" fill="#1e40af"/>

    <!-- Isometric 3D White Tractor Cab -->
    <!-- Cab aero roof fairing -->
    <polygon points="57,17 61.5,12 75,13 72,18" fill="#ffffff" stroke="#e2e8f0" stroke-width="0.7"/>
    <!-- Cab side body (off-white lit side) -->
    <polygon points="57,17 72,18 72,38.5 57,38.5" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.8"/>
    <!-- Cab front nose & angled windshield face -->
    <polygon points="72,18 75,13 82,25 79,38.5 72,38.5" fill="#e2e8f0" stroke="#94a3b8" stroke-width="0.7"/>
    <!-- Front wraparound dark windshield -->
    <polygon points="72.5,19 75.2,14.8 79.4,24.5 72.5,24.5" fill="#0f172a"/>
    <line x1="73.5" y1="18.5" x2="77.2" y2="23.5" stroke="#7dd3fc" stroke-width="0.9" stroke-opacity="0.8"/>
    <!-- Cab side door window & seam -->
    <polygon points="62,20 70.2,20.5 70.2,26.8 62,26.5" fill="#1e293b"/>
    <line x1="65.5" y1="20.5" x2="68.5" y2="26" stroke="#93c5fd" stroke-width="0.6" stroke-opacity="0.6"/>
    <line x1="61" y1="18" x2="61" y2="37.5" stroke="#cbd5e1" stroke-width="0.8"/>
    <!-- Front radiator grille & bumper -->
    <rect x="74" y="28" width="5.5" height="6.5" rx="1" fill="#475569"/>
    <line x1="74.6" y1="30" x2="79" y2="30" stroke="#cbd5e1" stroke-width="0.7"/>
    <line x1="74.6" y1="32" x2="79" y2="32" stroke="#cbd5e1" stroke-width="0.7"/>
    <polygon points="71.5,35.5 81,35.5 80,39.5 71.5,39.5" fill="#cbd5e1" stroke="#64748b" stroke-width="0.6"/>
    <!-- Headlights -->
    <rect x="78.8" y="33.5" width="2.2" height="2" rx="0.6" fill="#fef08a"/>
    <rect x="72" y="33.5" width="2.2" height="2" rx="0.6" fill="#fde047"/>

    <!-- Near-side Visible 3D Wheels & Metallic Hubs -->
    <!-- Rear tandem bogie 1 -->
    <circle cx="14.5" cy="40.5" r="4.8" fill="#0f172a" stroke="#334155" stroke-width="0.8"/>
    <circle cx="14.5" cy="40.5" r="2.2" fill="#cbd5e1"/>
    <circle cx="14.5" cy="40.5" r="0.9" fill="#475569"/>
    <!-- Rear tandem bogie 2 -->
    <circle cx="24.5" cy="40.5" r="4.8" fill="#0f172a" stroke="#334155" stroke-width="0.8"/>
    <circle cx="24.5" cy="40.5" r="2.2" fill="#cbd5e1"/>
    <circle cx="24.5" cy="40.5" r="0.9" fill="#475569"/>
    <!-- Tractor drive wheel -->
    <circle cx="59.5" cy="40.5" r="4.9" fill="#0f172a" stroke="#334155" stroke-width="0.8"/>
    <circle cx="59.5" cy="40.5" r="2.3" fill="#e2e8f0"/>
    <circle cx="59.5" cy="40.5" r="0.9" fill="#475569"/>
    <!-- Tractor front steer wheel -->
    <circle cx="74" cy="40.5" r="4.7" fill="#0f172a" stroke="#334155" stroke-width="0.8"/>
    <circle cx="74" cy="40.5" r="2.2" fill="#e2e8f0"/>
    <circle cx="74" cy="40.5" r="0.9" fill="#475569"/>
  </svg></div>`
}

/** Helper to draw one 3D isometric shipping container block with sunlit roof, side wall, and shaded end cap. */
function drawIsoContainer(
  x: number,
  y: number,
  w: number,
  h: number,
  dx: number,
  dy: number,
  palette: 'orange' | 'blue',
): string {
  const colors =
    palette === 'orange'
      ? { top: '#fdba74', side: '#ea580c', end: '#c2410c', stroke: '#9a3412', rim: '#fed7aa' }
      : { top: '#60a5fa', side: '#2563eb', end: '#1d4ed8', stroke: '#1e3a8a', rim: '#bfdbfe' }
  const topPts = `${x},${y} ${x + dx},${y - dy} ${x + w + dx},${y - dy} ${x + w},${y}`
  const sidePts = `${x},${y} ${x + w},${y} ${x + w},${y + h} ${x},${y + h}`
  const endPts = `${x + w},${y} ${x + w + dx},${y - dy} ${x + w + dx},${y + h - dy} ${x + w},${y + h}`
  const mid1 = (x + w * 0.33).toFixed(1)
  const mid2 = (x + w * 0.66).toFixed(1)
  return `
    <polygon points="${topPts}" fill="${colors.top}" stroke="${colors.rim}" stroke-width="0.5"/>
    <polygon points="${sidePts}" fill="${colors.side}" stroke="${colors.stroke}" stroke-width="0.6"/>
    <polygon points="${endPts}" fill="${colors.end}" stroke="${colors.stroke}" stroke-width="0.6"/>
    <line x1="${mid1}" y1="${(y + 1).toFixed(1)}" x2="${mid1}" y2="${(y + h - 1).toFixed(1)}" stroke="${colors.stroke}" stroke-width="0.65" stroke-opacity="0.55"/>
    <line x1="${mid2}" y1="${(y + 1).toFixed(1)}" x2="${mid2}" y2="${(y + h - 1).toFixed(1)}" stroke="${colors.stroke}" stroke-width="0.65" stroke-opacity="0.55"/>`
}

/**
 * Isometric 3D Inland Container Barge (deep navy hull with freeboard & waterline stripe,
 * white multi-tier aft wheelhouse cabin, stacked orange & royal-blue 3D deck containers,
 * soft water shadow & animated wake). Bow faces +X.
 */
export function buildIsometricBargeSvg(
  widthPx: number,
  _isWestbound = false,
  headingDeg = 0,
): string {
  void _isWestbound
  const heightPx = Math.round((widthPx * 62) / 100)
  const transformCss = computeVehicleTransform(headingDeg)

  // Render back-to-front: Port row (farther back-up -dy), then Starboard row (closer foreground)
  const containers = [
    // Far Port row (lower & stacked upper bay)
    drawIsoContainer(27, 24.5, 14, 7.5, 4.5, 3.2, 'blue'),
    drawIsoContainer(43, 24.5, 14, 7.5, 4.5, 3.2, 'orange'),
    drawIsoContainer(59, 24.5, 14, 7.5, 4.5, 3.2, 'blue'),
    // Far Port row top tier (2 stacks)
    drawIsoContainer(27, 17.5, 14, 7, 4.5, 3.2, 'orange'),
    drawIsoContainer(43, 17.5, 14, 7, 4.5, 3.2, 'blue'),

    // Near Starboard row (foreground)
    drawIsoContainer(25, 29.5, 14, 7.8, 4.5, 3.2, 'orange'),
    drawIsoContainer(41, 29.5, 14, 7.8, 4.5, 3.2, 'blue'),
    drawIsoContainer(57, 29.5, 14, 7.8, 4.5, 3.2, 'orange'),
    // Near Starboard row top tier
    drawIsoContainer(25, 22.2, 14, 7.2, 4.5, 3.2, 'blue'),
    drawIsoContainer(57, 22.2, 14, 7.2, 4.5, 3.2, 'blue'),
  ].join('')

  return `<div class="f6-veh-rotator" style="transform: ${transformCss};"><svg width="${widthPx}" height="${heightPx}" viewBox="0 0 100 62" fill="none" xmlns="http://www.w3.org/2000/svg" style="display:block; overflow:visible;" aria-hidden="true">
    <!-- Animated water wake waves behind stern & along bow -->
    <g class="f6-barge-wake">
      <path d="M1 39 Q6 37 11 40" stroke="#10b981" stroke-width="1.25" stroke-opacity="0.5" stroke-linecap="round"/>
      <path d="M0 44.5 Q6 42.5 12 45" stroke="#10b981" stroke-width="1.4" stroke-opacity="0.62" stroke-linecap="round"/>
      <path d="M84 48 Q91 45 96 42" stroke="#38bdf8" stroke-width="1.15" stroke-opacity="0.55" stroke-linecap="round"/>
    </g>

    <!-- Soft Water Drop Shadow beneath Hull -->
    <ellipse cx="50" cy="49" rx="43" ry="8.5" fill="#0f294a" fill-opacity="0.18"/>
    <ellipse cx="51" cy="47.5" rx="39" ry="5.5" fill="#0f294a" fill-opacity="0.14"/>

    <!-- Navy Blue Barge Hull (Port Gunwale, Sunken Cargo Deck, Raked Bow, Foreground Freeboard) -->
    <!-- Outer Deck & Gunwale Surface -->
    <polygon points="7,37 18,27 83,27 94,35.5 82,42 7,42" fill="#334155" stroke="#64748b" stroke-width="0.8"/>
    <!-- Inner Recessed Cargo Hold Floor -->
    <polygon points="22,30 79,30 84,35 76,39.5 22,39.5" fill="#1e293b"/>

    <!-- Foreground Navy Freeboard Hull Side Wall -->
    <polygon points="7,42 82,42 94,35.5 91,42.5 80,48.5 8,48.5" fill="#0f294a" stroke="#1e3a5f" stroke-width="0.8"/>
    <!-- Crisp Waterline / Rub-rail Accent Stripe -->
    <polyline points="8,45.2 80.5,45.2 92,39.5" stroke="#38bdf8" stroke-width="1.2" stroke-opacity="0.85" fill="none"/>
    <polyline points="7,42 82,42 94,35.5" stroke="#94a3b8" stroke-width="0.9" fill="none"/>

    <!-- Aft White Multi-Tier Wheelhouse Cabin -->
    <!-- Lower cabin deckhouse -->
    <polygon points="9,26 14,22 24,22 21,26" fill="#e2e8f0"/>
    <polygon points="9,26 21,26 21,38.5 9,38.5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="0.7"/>
    <polygon points="21,26 24,22 24,35.5 21,38.5" fill="#cbd5e1" stroke="#94a3b8" stroke-width="0.6"/>
    <!-- Upper bridge / pilot house -->
    <polygon points="10.5,19 14.5,16 23,16 20,19" fill="#ffffff" stroke="#e2e8f0" stroke-width="0.6"/>
    <polygon points="10.5,19 20,19 20,26 10.5,26" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.7"/>
    <polygon points="20,19 23,16 23,23 20,26" fill="#e2e8f0" stroke="#cbd5e1" stroke-width="0.6"/>
    <!-- Wraparound Dark Bridge Glass & Sky Reflection -->
    <rect x="11.8" y="20.2" width="7" height="2.8" rx="0.5" fill="#0f172a"/>
    <polygon points="20.6,19.8 22.4,17.6 22.4,20.5 20.6,22.5" fill="#0f172a"/>
    <line x1="12.5" y1="21" x2="17.8" y2="21" stroke="#7dd3fc" stroke-width="0.7" stroke-opacity="0.8"/>
    <!-- Compact navigation mast -->
    <line x1="16" y1="16" x2="16" y2="11.5" stroke="#64748b" stroke-width="1"/>
    <line x1="13.8" y1="13" x2="18.2" y2="13" stroke="#94a3b8" stroke-width="0.9"/>

    <!-- Stacked Isometric Orange & Blue Shipping Containers on Deck -->
    ${containers}

    <!-- Foredeck Bollards & Bow Coaming Lip -->
    <polygon points="76,39.5 84,35 89,36.5 81,41.5" fill="#1e3a5f" stroke="#475569" stroke-width="0.6"/>
    <circle cx="85" cy="36.5" r="1.2" fill="#cbd5e1"/>
  </svg></div>`
}
