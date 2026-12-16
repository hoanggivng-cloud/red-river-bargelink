import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { getNeonPillarTheme, type ComparisonBarDatum } from './neon3dTheme'

export type ProjectedPillarOverlay = {
  key: string
  label: string
  shortLabel: string
  displayValue: string
  subValue: string
  topX: number
  topY: number
  baseX: number
  baseY: number
  accentColor: string
  isAvailable: boolean
  isDimmed: boolean
}

type Neon3DCanvasProps = {
  items: ComparisonBarDatum[]
  maxVal: number
  activeKey: string | null
  onHoverChange: (key: string | null) => void
  onPointerMoveClient: (clientX: number, clientY: number) => void
  onTouchSelect: (key: string | null, clientX: number, clientY: number) => void
  onReady: (ready: boolean) => void
}

const MAX_PILLAR_HEIGHT = 2.28
const PILLAR_WIDTH = 0.72
const PILLAR_DEPTH = 0.72
const MIN_POSITIVE_HEIGHT = 0.06

function createRadialGlowTexture(color: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62)
  grad.addColorStop(0, color)
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = grad
  ctx.globalAlpha = 0.26
  ctx.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

export function Neon3DCanvas({
  items,
  maxVal,
  activeKey,
  onHoverChange,
  onPointerMoveClient,
  onTouchSelect,
  onReady,
}: Neon3DCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const activeKeyRef = useRef<string | null>(activeKey)
  const onHoverRef = useRef(onHoverChange)
  const onPointerMoveRef = useRef(onPointerMoveClient)
  const onTouchSelectRef = useRef(onTouchSelect)
  const onReadyRef = useRef(onReady)
  const [overlays, setOverlays] = useState<ProjectedPillarOverlay[]>([])

  useEffect(() => {
    activeKeyRef.current = activeKey
  }, [activeKey])

  useEffect(() => {
    onHoverRef.current = onHoverChange
    onPointerMoveRef.current = onPointerMoveClient
    onTouchSelectRef.current = onTouchSelect
    onReadyRef.current = onReady
  }, [onHoverChange, onPointerMoveClient, onTouchSelect, onReady])

  const hoverTriggerRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    hoverTriggerRef.current?.()
  }, [activeKey])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      onReadyRef.current(false)
      return
    }

    const disposables: Array<{ dispose: () => void }> = []
    const track = <T extends { dispose: () => void }>(res: T): T => {
      disposables.push(res)
      return res
    }

    const scene = new THREE.Scene()
    const initialW = Math.max(300, host.clientWidth || 460)
    const initialH = Math.max(250, host.clientHeight || 300)

    // Fixed low-distortion 3/4 isometric perspective camera: common y=0 base plane & true height ratios
    const camera = new THREE.PerspectiveCamera(26, initialW / initialH, 0.1, 60)
    camera.position.set(1.55, 2.55, 7.65)
    camera.lookAt(0, 1.02, 0)

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(initialW, initialH)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.15
    renderer.domElement.className = 'f7-neon-webgl'
    host.appendChild(renderer.domElement)

    const palette = getComputedStyle(host)
    const color = (token: string) => palette.getPropertyValue(token).trim()
    const ambientLight = new THREE.AmbientLight(color('--bg-surface'), 1.05)
    scene.add(ambientLight)

    const topKeyLight = new THREE.DirectionalLight(color('--bg-surface'), 1.65)
    topKeyLight.position.set(0.8, 9.0, 2.8)
    scene.add(topKeyLight)

    const rimLight = new THREE.DirectionalLight(color('--chart-grid'), 0.55)
    rimLight.position.set(-4.5, 3.2, -3.5)
    scene.add(rimLight)

    // Light floor plane gives the pillars a shared baseline.
    const floorGeo = track(new THREE.PlaneGeometry(14, 9))
    const floorMat = track(
      new THREE.MeshStandardMaterial({
        color: color('--chart-floor'),
        metalness: 0.12,
        roughness: 0.68,
        transparent: true,
        opacity: 0.92,
      }),
    )
    const floorMesh = new THREE.Mesh(floorGeo, floorMat)
    floorMesh.rotation.x = -Math.PI / 2
    floorMesh.position.y = -0.002
    scene.add(floorMesh)

    // Subtle glowing perspective grid on y = 0
    const grid = new THREE.GridHelper(11, 22, color('--chart-grid'), color('--border-subtle'))
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material]
    for (const mat of gridMaterials) {
      mat.transparent = true
      mat.opacity = 0.42
      track(mat)
    }
    track(grid.geometry)
    grid.position.y = 0
    scene.add(grid)

    const count = Math.max(1, items.length)
    const spacing = count <= 2 ? 1.85 : count === 3 ? 1.62 : 1.32
    const startX = -((count - 1) * spacing) / 2

    type PillarBinding = {
      key: string
      label: string
      shortLabel: string
      displayValue: string
      subValue: string
      xPos: number
      targetHeight: number
      isAvailable: boolean
      isDimmed: boolean
      theme: ReturnType<typeof getNeonPillarTheme>
      pillarGroup: THREE.Group
      reflectGroup: THREE.Group
      hitbox: THREE.Mesh
      topGlowMat: THREE.MeshPhysicalMaterial
      sideGlowMats: THREE.MeshPhysicalMaterial[]
      innerMat: THREE.MeshBasicMaterial
      edgeMat: THREE.LineBasicMaterial
      capEdgeMat: THREE.LineBasicMaterial
      floorGlowMat: THREE.MeshBasicMaterial
      baseOpacity: number
      baseEdgeOpacity: number
    }

    const sharedBoxGeo = track(new THREE.BoxGeometry(PILLAR_WIDTH, 1, PILLAR_DEPTH))
    const sharedInnerGeo = track(
      new THREE.BoxGeometry(PILLAR_WIDTH * 0.54, 0.94, PILLAR_DEPTH * 0.54),
    )
    const sharedEdgesGeo = track(new THREE.EdgesGeometry(sharedBoxGeo))
    const sharedCapLoopGeo = track(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-PILLAR_WIDTH / 2, 0.5, -PILLAR_DEPTH / 2),
        new THREE.Vector3(PILLAR_WIDTH / 2, 0.5, -PILLAR_DEPTH / 2),
        new THREE.Vector3(PILLAR_WIDTH / 2, 0.5, PILLAR_DEPTH / 2),
        new THREE.Vector3(-PILLAR_WIDTH / 2, 0.5, PILLAR_DEPTH / 2),
        new THREE.Vector3(-PILLAR_WIDTH / 2, 0.5, -PILLAR_DEPTH / 2),
      ]),
    )
    const sharedGlowPlaneGeo = track(new THREE.PlaneGeometry(1.75, 1.75))

    const pillarBindings: PillarBinding[] = []
    const pickTargets: THREE.Object3D[] = []

    items.forEach((item, index) => {
      const theme = getNeonPillarTheme(item.alt.key, color)
      const xPos = startX + index * spacing
      const isAvail =
        item.alt.availability === 'available' &&
        item.numericValue !== null &&
        Number.isFinite(item.numericValue)
      const isDimmed = Boolean(item.referenceInvalid)
      const rawRatio =
        isAvail && maxVal > 0 && item.numericValue! > 0
          ? item.numericValue! / maxVal
          : 0
      const targetHeight =
        isAvail && item.numericValue! > 0
          ? Math.max(MIN_POSITIVE_HEIGHT, rawRatio * MAX_PILLAR_HEIGHT)
          : 0.015

      const baseOpacity = isDimmed ? 0.34 : isAvail ? 0.86 : 0.2
      const baseEdgeOpacity = isDimmed ? 0.38 : isAvail ? 0.95 : 0.25

      const sideMat = track(
        new THREE.MeshPhysicalMaterial({
          color: theme.sideColor,
          emissive: theme.accentColor,
          emissiveIntensity: isDimmed ? 0.04 : 0.14,
          metalness: 0.42,
          roughness: 0.18,
          clearcoat: 1.0,
          clearcoatRoughness: 0.12,
          transparent: true,
          opacity: baseOpacity,
        }),
      )
      const frontMat = track(
        new THREE.MeshPhysicalMaterial({
          color: theme.accentColor,
          emissive: theme.accentColor,
          emissiveIntensity: isDimmed ? 0.06 : 0.22,
          metalness: 0.36,
          roughness: 0.14,
          clearcoat: 1.0,
          clearcoatRoughness: 0.1,
          transparent: true,
          opacity: baseOpacity,
        }),
      )
      const topMat = track(
        new THREE.MeshPhysicalMaterial({
          color: theme.topColor,
          emissive: theme.accentColor,
          emissiveIntensity: isDimmed ? 0.12 : 0.48,
          metalness: 0.25,
          roughness: 0.1,
          clearcoat: 1.0,
          clearcoatRoughness: 0.08,
          transparent: true,
          opacity: isDimmed ? 0.42 : 0.94,
        }),
      )

      // Multi-face materials: [+x right, -x left, +y top, -y bottom, +z front, -z back]
      const mesh = new THREE.Mesh(sharedBoxGeo, [
        sideMat,
        sideMat,
        topMat,
        sideMat,
        frontMat,
        sideMat,
      ])
      mesh.userData.itemKey = item.alt.key

      const innerMat = track(
        new THREE.MeshBasicMaterial({
          color: theme.accentColor,
          transparent: true,
          opacity: isDimmed ? 0.05 : isAvail && item.numericValue! > 0 ? 0.2 : 0.04,
        }),
      )
      const innerCore = new THREE.Mesh(sharedInnerGeo, innerMat)

      const edgeMat = track(
        new THREE.LineBasicMaterial({
          color: theme.accentColor,
          transparent: true,
          opacity: baseEdgeOpacity,
        }),
      )
      const edges = new THREE.LineSegments(sharedEdgesGeo, edgeMat)

      const capEdgeMat = track(
        new THREE.LineBasicMaterial({
          color: theme.topColor,
          transparent: true,
          opacity: isDimmed ? 0.45 : 1,
        }),
      )
      const capLoop = new THREE.Line(sharedCapLoopGeo, capEdgeMat)

      const pillarGroup = new THREE.Group()
      pillarGroup.position.set(xPos, 0, 0)
      pillarGroup.add(mesh)
      if (isAvail && item.numericValue! > 0) {
        pillarGroup.add(innerCore)
      }
      pillarGroup.add(edges)
      pillarGroup.add(capLoop)
      scene.add(pillarGroup)

      // Subtle mirror reflection beneath y = 0 on the dark reflective floor
      const reflectMat = track(
        new THREE.MeshBasicMaterial({
          color: theme.accentColor,
          transparent: true,
          opacity: isDimmed ? 0.04 : isAvail && item.numericValue! > 0 ? 0.11 : 0.02,
        }),
      )
      const reflectMesh = new THREE.Mesh(sharedBoxGeo, reflectMat)
      const reflectGroup = new THREE.Group()
      reflectGroup.position.set(xPos, 0, 0)
      reflectGroup.add(reflectMesh)
      scene.add(reflectGroup)

      // Neon light spill decal on the reflective grid floor
      const glowTex = createRadialGlowTexture(theme.accentColor)
      if (glowTex) track(glowTex)
      const floorGlowMat = track(
        new THREE.MeshBasicMaterial({
          map: glowTex ?? undefined,
          color: glowTex ? '#ffffff' : theme.accentColor,
          transparent: true,
          opacity: isDimmed ? 0.25 : isAvail ? 0.8 : 0.18,
          depthWrite: false,
        }),
      )
      const floorGlow = new THREE.Mesh(sharedGlowPlaneGeo, floorGlowMat)
      floorGlow.rotation.x = -Math.PI / 2
      floorGlow.position.set(xPos, 0.002, 0)
      scene.add(floorGlow)

      // Tight raycast envelope wrapping all faces so any face triggers hover cleanly
      const hitHeight = Math.max(0.22, targetHeight + 0.04)
      const hitGeo = track(new THREE.BoxGeometry(PILLAR_WIDTH + 0.08, hitHeight, PILLAR_DEPTH + 0.08))
      const hitMat = track(new THREE.MeshBasicMaterial({ visible: false }))
      const hitbox = new THREE.Mesh(hitGeo, hitMat)
      hitbox.position.set(xPos, hitHeight / 2, 0)
      hitbox.userData.itemKey = item.alt.key
      scene.add(hitbox)
      pickTargets.push(mesh, hitbox)

      pillarBindings.push({
        key: item.alt.key,
        label: item.alt.label,
        shortLabel: item.alt.shortLabel,
        displayValue: item.displayValue,
        subValue: item.subValue,
        xPos,
        targetHeight,
        isAvailable: isAvail,
        isDimmed,
        theme,
        pillarGroup,
        reflectGroup,
        hitbox,
        topGlowMat: topMat,
        sideGlowMats: [sideMat, frontMat],
        innerMat,
        edgeMat,
        capEdgeMat,
        floorGlowMat,
        baseOpacity,
        baseEdgeOpacity,
      })
    })

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    let animProgress = prefersReduced ? 1 : 0
    const startTime = performance.now()
    const durationMs = 640
    let rafId = 0
    let disposed = false

    const updateOverlaysAndRender = () => {
      if (disposed) return
      const width = host.clientWidth || initialW
      const height = host.clientHeight || initialH
      const ease = 1 - Math.pow(1 - animProgress, 3)
      const currentActive = activeKeyRef.current

      const nextOverlays: ProjectedPillarOverlay[] = []
      const projTop = new THREE.Vector3()
      const projBase = new THREE.Vector3()

      for (const b of pillarBindings) {
        const h = Math.max(0.012, b.targetHeight * ease)
        b.pillarGroup.scale.set(1, h, 1)
        b.pillarGroup.position.set(b.xPos, h / 2, 0)

        const reflectH = h * 0.3
        b.reflectGroup.scale.set(1, reflectH, 1)
        b.reflectGroup.position.set(b.xPos, -reflectH / 2 - 0.004, 0)

        const hovered = currentActive === b.key

        // Boost hovered bar softly; keep non-hovered pillars at their full natural brightness
        b.topGlowMat.emissiveIntensity = hovered
          ? 0.85
          : b.isDimmed
            ? 0.1
            : 0.48
        b.topGlowMat.opacity = hovered ? 0.98 : b.isDimmed ? 0.42 : 0.94
        for (const m of b.sideGlowMats) {
          m.emissiveIntensity = hovered ? 0.34 : b.isDimmed ? 0.04 : 0.18
          m.opacity = hovered ? Math.min(0.95, b.baseOpacity + 0.09) : b.baseOpacity
        }
        b.innerMat.opacity = hovered
          ? 0.32
          : b.isDimmed
            ? 0.05
            : b.isAvailable
              ? 0.2
              : 0.04
        b.edgeMat.opacity = hovered ? 1 : b.baseEdgeOpacity
        b.capEdgeMat.opacity = hovered ? 1 : b.isDimmed ? 0.45 : 1
        b.floorGlowMat.opacity = hovered ? 1 : b.isDimmed ? 0.25 : 0.8

        projTop.set(b.xPos, h, 0).project(camera)
        projBase.set(b.xPos, 0, PILLAR_DEPTH * 0.68).project(camera)

        nextOverlays.push({
          key: b.key,
          label: b.label,
          shortLabel: b.shortLabel,
          displayValue: b.displayValue,
          subValue: b.subValue,
          topX: ((projTop.x + 1) / 2) * width,
          topY: ((1 - projTop.y) / 2) * height,
          baseX: ((projBase.x + 1) / 2) * width,
          baseY: ((1 - projBase.y) / 2) * height,
          accentColor: b.theme.accentColor,
          isAvailable: b.isAvailable,
          isDimmed: b.isDimmed,
        })
      }

      renderer.render(scene, camera)
      setOverlays(nextOverlays)
    }

    hoverTriggerRef.current = () => {
      if (animProgress >= 1) {
        updateOverlaysAndRender()
      }
    }

    const stepAnimation = (now: number) => {
      if (disposed) return
      if (animProgress < 1) {
        animProgress = Math.min(1, (now - startTime) / durationMs)
        updateOverlaysAndRender()
        if (animProgress < 1) {
          rafId = window.requestAnimationFrame(stepAnimation)
        }
      } else {
        updateOverlaysAndRender()
      }
    }

    rafId = window.requestAnimationFrame(stepAnimation)
    onReadyRef.current(true)

    // Pointer hover + click raycasting
    const raycaster = new THREE.Raycaster()
    const pointer = new THREE.Vector2()

    const pickAtPointer = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointer, camera)
      const hits = raycaster.intersectObjects(pickTargets, false)
      return hits[0]?.object.userData.itemKey ?? null
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return
      const hitKey = pickAtPointer(event.clientX, event.clientY)
      renderer.domElement.style.cursor = hitKey ? 'pointer' : 'default'
      if (hitKey !== activeKeyRef.current) {
        onHoverRef.current(hitKey)
      }
      if (hitKey) {
        onPointerMoveRef.current(event.clientX, event.clientY)
      }
    }

    const handlePointerLeave = () => {
      renderer.domElement.style.cursor = 'default'
      if (activeKeyRef.current !== null) {
        onHoverRef.current(null)
      }
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return
      const hitKey = pickAtPointer(event.clientX, event.clientY)
      onTouchSelectRef.current(hitKey, event.clientX, event.clientY)
    }

    renderer.domElement.addEventListener('pointermove', handlePointerMove)
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave)
    renderer.domElement.addEventListener('pointerdown', handlePointerDown)

    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return
      const w = Math.max(280, host.clientWidth)
      const h = Math.max(240, host.clientHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      updateOverlaysAndRender()
    })
    resizeObserver.observe(host)

    return () => {
      disposed = true
      hoverTriggerRef.current = null
      window.cancelAnimationFrame(rafId)
      resizeObserver.disconnect()
      renderer.domElement.removeEventListener('pointermove', handlePointerMove)
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave)
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown)
      for (const res of disposables) res.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement)
      }
    }
  }, [items, maxVal])

  return (
    <div ref={hostRef} className="f7-neon-canvas-host">
      <div className="f7-neon-overlay-layer" aria-hidden="true">
        {overlays.map((item) => {
          const isActive = activeKey === item.key
          return (
            <div key={item.key}>
              <div
                className={`f7-neon-val${isActive ? ' f7-neon-val--active' : ''}`}
                style={{
                  left: `${item.topX}px`,
                  top: `${Math.max(24, item.topY - 12)}px`,
                  opacity: item.isDimmed ? 0.65 : 1,
                  color: item.isAvailable ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {item.displayValue}
              </div>
              <div
                className={`f7-neon-axis-label${isActive ? ' f7-neon-axis-label--active' : ''}`}
                style={{
                  left: `${item.baseX}px`,
                  top: `${item.baseY + 12}px`,
                  opacity: 1,
                }}
              >
                <span
                  className="f7-neon-axis-dot"
                  style={{
                    backgroundColor: item.accentColor,
                    boxShadow: `0 0 8px ${item.accentColor}`,
                  }}
                />
                <span>{item.shortLabel}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
