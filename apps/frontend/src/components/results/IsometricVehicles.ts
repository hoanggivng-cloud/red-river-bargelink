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
 * Shared 2:1 axonometric isometric projector so Truck and Barge share identical angle, scale, and lighting:
 * - +X: rear -> front (down-right)
 * - +Y: near side -> far side (up-right)
 * - +Z: vertical up
 */
function iso(x: number, y: number, z: number): string {
  const px = 11 + 0.92 * x + 0.92 * y
  const py = 21 + 0.46 * x - 0.46 * y - z
  return `${px.toFixed(2)},${py.toFixed(2)}`
}

function isoPoly(pts: Array<[number, number, number]>, fill: string, extra = ''): string {
  const coords = pts.map(([x, y, z]) => iso(x, y, z)).join(' ')
  return `<polygon points="${coords}" fill="${fill}" ${extra}/>`
}

function isoLine(
  a: [number, number, number],
  b: [number, number, number],
  stroke: string,
  width = 0.7,
  opacity = 0.65,
): string {
  const [x1, y1] = iso(a[0], a[1], a[2]).split(',')
  const [x2, y2] = iso(b[0], b[1], b[2]).split(',')
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linecap="round"/>`
}

function isoBox(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  colors: { top: string; sideNear: string; front: string },
  ribs = 0,
  ribColor = '#9a3412',
): string {
  // Painter's order for camera looking toward (+X front, -Y near side, +Z top):
  // Visible faces are Side (-Y -> y0), Front (+X -> x1), and Top (+Z -> z1)
  const parts: string[] = [
    // Side face (y = y0)
    isoPoly(
      [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
      colors.sideNear,
    ),
    // Front face (x = x1)
    isoPoly(
      [
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
        [x1, y0, z1],
      ],
      colors.front,
    ),
    // Top face (z = z1)
    isoPoly(
      [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
      colors.top,
    ),
  ]

  if (ribs > 0) {
    const step = (x1 - x0) / (ribs + 1)
    for (let i = 1; i <= ribs; i += 1) {
      const rx = x0 + step * i
      parts.push(isoLine([rx, y0, z0 + 0.8], [rx, y0, z1 - 0.5], ribColor, 0.65, 0.45))
    }
  }

  return parts.join('')
}

function isoWheel(x: number, y: number, radius = 2.2): string {
  const [cx, cy] = iso(x, y, radius * 0.82).split(',').map(Number)
  return `
    <ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${(radius * 0.95).toFixed(2)}" ry="${(radius * 1.25).toFixed(2)}" fill="#0f172a" />
    <ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${(radius * 0.42).toFixed(2)}" ry="${(radius * 0.56).toFixed(2)}" fill="#94a3b8" />
  `
}

/**
 * Generates an accurate 2:1 isometric 3D semi-trailer container truck (transparent background, no border/badge).
 * Features balanced tractor cab (white/navy), hood/grille, windshield, corrugated amber-orange container, chassis, and dual rear + steer wheels.
 */
export function buildIsometricTruckSvg(
  widthPx: number,
  isWestbound: boolean,
): string {
  const heightPx = Math.round((widthPx * 48) / 64)
  const flipTransform = isWestbound ? 'transform: scaleX(-1);' : ''

  // Ground shadow polygon aligned underneath vehicle footprint
  const shadow = isoPoly(
    [
      [0.5, -0.5, 0],
      [41.5, -0.5, 0],
      [41.5, 7.5, 0],
      [0.5, 7.5, 0],
    ],
    '#0f172a',
    'fill-opacity="0.18"',
  )

  // Far-side wheels (subtle depth)
  const farWheels = [isoWheel(6, 5.8, 2.0), isoWheel(11, 5.8, 2.0), isoWheel(27.5, 5.8, 2.0), isoWheel(36.5, 5.8, 2.0)].join('')

  // Chassis spine & fifth-wheel underframe
  const chassis = isoBox(1.5, 39.5, 1.0, 5.8, 1.6, 2.8, {
    top: '#334155',
    sideNear: '#1e293b',
    front: '#0f172a',
  })

  // 40ft container body (muted amber-orange, top sunlit, front deeper shade, 6 ribs)
  const container = isoBox(
    1.5,
    25.5,
    0.4,
    6.4,
    2.8,
    11.6,
    {
      top: '#f59e0b',
      sideNear: '#d97706',
      front: '#b45309',
    },
    6,
    '#7c2d12',
  )

  // Tractor cab (white superstructure, crisp navy lower skirt)
  const cabLower = isoBox(26.5, 34.0, 0.6, 6.2, 2.8, 6.2, {
    top: '#1e3a8a',
    sideNear: '#1e3a8a',
    front: '#172554',
  })
  const cabUpper = isoBox(26.5, 34.0, 0.7, 6.1, 6.2, 11.4, {
    top: '#ffffff',
    sideNear: '#f1f5f9',
    front: '#cbd5e1',
  })

  // Engine hood / nose in front of cab
  const hood = isoBox(34.0, 39.8, 0.8, 6.0, 2.8, 6.8, {
    top: '#f8fafc',
    sideNear: '#e2e8f0',
    front: '#1e3a8a',
  })

  // Windshield on front (+X = 34.05) + side door glass (y = 0.65) + dark front grille (x = 39.85)
  const windshield = isoPoly(
    [
      [34.05, 1.1, 6.7],
      [34.05, 5.7, 6.7],
      [34.05, 5.7, 10.4],
      [34.05, 1.1, 10.4],
    ],
    '#1e293b',
  )
  const windshieldShine = isoLine([34.1, 1.8, 7.3], [34.1, 4.3, 9.9], '#7dd3fc', 0.8, 0.55)
  const sideWindow = isoPoly(
    [
      [29.8, 0.65, 6.9],
      [33.3, 0.65, 6.9],
      [33.3, 0.65, 10.3],
      [29.8, 0.65, 10.3],
    ],
    '#334155',
  )
  const grille = isoPoly(
    [
      [39.85, 1.4, 3.2],
      [39.85, 5.4, 3.2],
      [39.85, 5.4, 6.0],
      [39.85, 1.4, 6.0],
    ],
    '#0f172a',
  )

  // Near-side wheels strictly aligned below chassis at y = 0.6
  const nearWheels = [
    isoWheel(6.0, 0.6, 2.2),
    isoWheel(11.2, 0.6, 2.2),
    isoWheel(27.8, 0.6, 2.2),
    isoWheel(36.8, 0.6, 2.2),
  ].join('')

  return `<svg width="${widthPx}" height="${heightPx}" viewBox="0 0 64 48" fill="none" xmlns="http://www.w3.org/2000/svg" style="${flipTransform} display:block; overflow:visible;" aria-hidden="true">${shadow}${farWheels}${chassis}${container}${cabLower}${cabUpper}${hood}${windshield}${windshieldShine}${sideWindow}${grille}${nearWheels}</svg>`
}

/**
 * Generates an accurate 2:1 isometric 3D inland container barge matching the truck angle & lighting.
 * Features long low hull (navy/teal), stacked deck containers, and compact aft wheelhouse cabin.
 */
export function buildIsometricBargeSvg(
  widthPx: number,
  isWestbound: boolean,
): string {
  const heightPx = Math.round((widthPx * 48) / 64)
  const flipTransform = isWestbound ? 'transform: scaleX(-1);' : ''

  // Subtle hull shadow & minimal wake line
  const waterShadow = isoPoly(
    [
      [0.5, -0.8, 0],
      [41.0, -0.8, 0],
      [41.0, 7.8, 0],
      [0.5, 7.8, 0],
    ],
    '#0f172a',
    'fill-opacity="0.16"',
  )
  const wake = isoLine([1.5, -0.4, 0.2], [35, -0.4, 0.2], '#0d9488', 0.9, 0.32)

  // Main low-profile river barge hull (stern x=1 -> shoulder x=34, spoon bow x=34..41)
  const hullSide = isoPoly(
    [
      [1, 0, 0.6],
      [34, 0, 0.6],
      [41, 1.5, 1.4],
      [41, 1.5, 3.6],
      [34, 0, 3.4],
      [1, 0, 3.4],
    ],
    '#115e59',
  )
  const bowFront = isoPoly(
    [
      [41, 1.5, 1.4],
      [41, 5.5, 1.4],
      [41, 5.5, 3.6],
      [41, 1.5, 3.6],
    ],
    '#134e4a',
  )
  const deck = isoPoly(
    [
      [1, 0, 3.4],
      [34, 0, 3.4],
      [41, 1.5, 3.6],
      [41, 5.5, 3.6],
      [34, 7, 3.4],
      [1, 7, 3.4],
    ],
    '#cbd5e1',
  )
  const coaming = isoLine([2, 0.3, 3.5], [34, 0.3, 3.5], '#f8fafc', 0.8, 0.85)

  // Compact aft wheelhouse cabin (stern)
  const cabinBase = isoBox(2.5, 7.5, 1.3, 5.7, 3.4, 7.2, {
    top: '#ffffff',
    sideNear: '#f8fafc',
    front: '#cbd5e1',
  })
  const cabinRoof = isoBox(2.5, 7.5, 1.3, 5.7, 7.2, 8.2, {
    top: '#1e3a8a',
    sideNear: '#1e3a8a',
    front: '#172554',
  })
  const cabinGlass = isoPoly(
    [
      [7.55, 1.8, 5.1],
      [7.55, 5.2, 5.1],
      [7.55, 5.2, 6.7],
      [7.55, 1.8, 6.7],
    ],
    '#0f172a',
  )

  // Harmonious deck container stacks (back row y=3.6..6.1, front row y=0.9..3.4)
  const farRow1 = isoBox(
    10.0,
    21.5,
    3.6,
    6.1,
    3.4,
    7.2,
    { top: '#38bdf8', sideNear: '#0284c7', front: '#0369a1' },
    3,
    '#075985',
  )
  const farRow2 = isoBox(
    22.5,
    33.5,
    3.6,
    6.1,
    3.4,
    7.2,
    { top: '#94a3b8', sideNear: '#64748b', front: '#475569' },
    3,
    '#334155',
  )
  const nearRow1 = isoBox(
    10.0,
    21.5,
    0.9,
    3.4,
    3.4,
    7.2,
    { top: '#f59e0b', sideNear: '#d97706', front: '#b45309' },
    3,
    '#7c2d12',
  )
  const nearRow2 = isoBox(
    22.5,
    33.5,
    0.9,
    3.4,
    3.4,
    7.2,
    { top: '#2dd4bf', sideNear: '#0d9488', front: '#0f766e' },
    3,
    '#115e59',
  )

  return `<svg width="${widthPx}" height="${heightPx}" viewBox="0 0 64 48" fill="none" xmlns="http://www.w3.org/2000/svg" style="${flipTransform} display:block; overflow:visible;" aria-hidden="true">${waterShadow}${wake}${hullSide}${bowFront}${deck}${coaming}${cabinBase}${cabinRoof}${cabinGlass}${farRow1}${farRow2}${nearRow1}${nearRow2}</svg>`
}
