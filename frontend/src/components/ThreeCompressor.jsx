import { useEffect, useRef, useState, useCallback } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { fmtNum } from '../utils/time'
import { HOTSPOTS, COMPONENTS } from '../utils/compressorData'

export { HOTSPOTS, COMPONENTS }

// ─── HELPER: SENSOR STATUS & COLOR CALCULATION ────────────────────────────────
function getHotspotStatus(spot, sensors) {
  if (!sensors) return { status: 'offline', color: '#64748b', hex: 0x64748b }
  const val = sensors[spot.key]
  if (val == null) return { status: 'offline', color: '#64748b', hex: 0x64748b }

  if (['tp2', 'tp3', 'h1', 'reservoirs'].includes(spot.key)) {
    if (val <= spot.alert) return { status: 'critical', color: '#ef4444', hex: 0xef4444 }
    if (val <= spot.warn) return { status: 'warning', color: '#f59e0b', hex: 0xf59e0b }
    return { status: 'normal', color: '#22c55e', hex: 0x22c55e }
  } else {
    if (val >= spot.alert) return { status: 'critical', color: '#ef4444', hex: 0xef4444 }
    if (val >= spot.warn) return { status: 'warning', color: '#f59e0b', hex: 0xf59e0b }
    return { status: 'normal', color: '#22c55e', hex: 0x22c55e }
  }
}

// ─── HELPER: CANVAS TEXTURE GENERATOR FOR CRISP BILLBOARD SPRITES ──────────────
function makeCanvasSprite(tag, valStr, colorStr, isSelected) {
  const canvas = document.createElement('canvas')
  canvas.width = 300
  canvas.height = 120
  const ctx = canvas.getContext('2d')

  // Background rounded pill
  ctx.fillStyle = isSelected ? 'rgba(15, 23, 42, 0.98)' : 'rgba(11, 18, 32, 0.90)'
  ctx.beginPath()
  ctx.roundRect(8, 8, 284, 104, 22)
  ctx.fill()

  // Border (thicker & pulsing when selected)
  ctx.strokeStyle = isSelected ? '#38bdf8' : colorStr
  ctx.lineWidth = isSelected ? 5 : 3
  ctx.stroke()

  // Status indicator dot
  ctx.fillStyle = colorStr
  ctx.beginPath()
  ctx.arc(36, 60, isSelected ? 14 : 11, 0, Math.PI * 2)
  ctx.fill()

  // Tag Text
  ctx.fillStyle = isSelected ? '#38bdf8' : '#f8fafc'
  ctx.font = 'bold 30px "Segoe UI", Roboto, sans-serif'
  ctx.fillText(tag, 62, 50)

  // Value Text
  ctx.fillStyle = colorStr
  ctx.font = '600 26px "Segoe UI", Roboto, monospace'
  ctx.fillText(valStr, 62, 88)

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
  return texture
}

// ─── HELPER: REALISTIC PRESSURE GAUGE DIAL CANVAS TEXTURE ─────────────────────
function makeGaugeDialTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  const cx = 256
  const cy = 256
  const r = 210

  // Dial Face Background
  ctx.fillStyle = '#f8fafc'
  ctx.beginPath()
  ctx.arc(cx, cy, r + 20, 0, Math.PI * 2)
  ctx.fill()

  // Concentric Bezel Ring
  ctx.lineWidth = 14
  ctx.strokeStyle = '#334155'
  ctx.stroke()

  // Color arcs: 0-8 bar (green), 8-10 bar (amber), 10-12 bar (red)
  // Arc angle spans from 150 deg (2.618 rad) to 390 deg (6.806 rad) -> 240 deg span
  const startAng = (150 * Math.PI) / 180
  const midAng = (150 + (8 / 12) * 240) * (Math.PI / 180)
  const warnAng = (150 + (10 / 12) * 240) * (Math.PI / 180)
  const endAng = (390 * Math.PI) / 180

  // Green Zone
  ctx.lineWidth = 12
  ctx.strokeStyle = '#22c55e'
  ctx.beginPath()
  ctx.arc(cx, cy, r - 25, startAng, midAng)
  ctx.stroke()

  // Amber Zone
  ctx.strokeStyle = '#f59e0b'
  ctx.beginPath()
  ctx.arc(cx, cy, r - 25, midAng, warnAng)
  ctx.stroke()

  // Red Zone
  ctx.strokeStyle = '#ef4444'
  ctx.beginPath()
  ctx.arc(cx, cy, r - 25, warnAng, endAng)
  ctx.stroke()

  // Graduation Ticks & Labels
  for (let i = 0; i <= 12; i += 2) {
    const ang = (150 + (i / 12) * 240) * (Math.PI / 180)
    const x1 = cx + (r - 10) * Math.cos(ang)
    const y1 = cy + (r - 10) * Math.sin(ang)
    const x2 = cx + (r - 35) * Math.cos(ang)
    const y2 = cy + (r - 35) * Math.sin(ang)

    ctx.lineWidth = 4
    ctx.strokeStyle = '#1e293b'
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.lineTo(x2, y2)
    ctx.stroke()

    const tx = cx + (r - 55) * Math.cos(ang)
    const ty = cy + (r - 55) * Math.sin(ang)
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 24px "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${i}`, tx, ty)
  }

  // Dial Center Branding
  ctx.fillStyle = '#64748b'
  ctx.font = 'bold 20px "Segoe UI", sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('METRO-PT', cx, cy - 40)
  ctx.font = '600 16px "Segoe UI", sans-serif'
  ctx.fillText('bar (ISO 8573)', cx, cy + 50)

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
  return texture
}

export default function ThreeCompressor({
  sensors,
  isLeak = false,
  selectedPart,
  onSelectPart,
  selectedSensor,
  onSelectSensor,
  showHotspots = true,
  showAirflow = true,
}) {
  const mountRef = useRef(null)
  const sceneRef = useRef(null)
  const cameraRef = useRef(null)
  const controlsRef = useRef(null)
  const animFrameRef = useRef(null)
  const cameraTargetRef = useRef({ pos: new THREE.Vector3(6.5, 4.0, 7.2), target: new THREE.Vector3(0.1, 0.45, 0) })
  const hotspotsMapRef = useRef(new Map())
  const [hoveredObject, setHoveredObject] = useState(null)
  const [activeCameraView, setActiveCameraView] = useState('iso')

  // Camera Presets
  const setCameraPreset = useCallback((preset) => {
    setActiveCameraView(preset)
    if (preset === 'iso') {
      cameraTargetRef.current = { pos: new THREE.Vector3(6.5, 4.0, 7.2), target: new THREE.Vector3(0.1, 0.45, 0) }
    } else if (preset === 'front') {
      cameraTargetRef.current = { pos: new THREE.Vector3(0.1, 0.9, 7.8), target: new THREE.Vector3(0.1, 0.45, 0) }
    } else if (preset === 'side') {
      cameraTargetRef.current = { pos: new THREE.Vector3(7.8, 0.8, 0.1), target: new THREE.Vector3(0.1, 0.45, 0) }
    } else if (preset === 'top') {
      cameraTargetRef.current = { pos: new THREE.Vector3(0.1, 8.8, 0.05), target: new THREE.Vector3(0.1, 0.45, 0) }
    }
    if (onSelectPart) onSelectPart(null)
  }, [onSelectPart])

  // Move camera when selectedPart changes
  useEffect(() => {
    if (!selectedPart) return
    const comp = COMPONENTS.find((c) => c.name === selectedPart || c.id === selectedPart)
    if (comp) {
      cameraTargetRef.current = {
        pos: new THREE.Vector3(...comp.camPos),
        target: new THREE.Vector3(...comp.target),
      }
    }
  }, [selectedPart])

  // Move camera when selectedSensor changes
  useEffect(() => {
    if (!selectedSensor) return
    const spot = HOTSPOTS.find((h) => h.key === selectedSensor)
    if (spot) {
      const sp = spot.anchorPos || spot.pos
      cameraTargetRef.current = {
        pos: new THREE.Vector3(sp[0] + 1.6, sp[1] + 1.2, sp[2] + 2.2),
        target: new THREE.Vector3(sp[0], sp[1], sp[2]),
      }
    }
  }, [selectedSensor])

  // ─── THREE.JS SCENE SETUP ──────────────────────────────────────────────────
  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    const width = container.clientWidth || 720
    const height = container.clientHeight || 520

    // 1. Scene, Camera, Renderer
    const scene = new THREE.Scene()
    sceneRef.current = scene
    scene.background = new THREE.Color(0x0a101d) // Slate Studio Industrial Backdrop

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100)
    camera.position.set(6.5, 4.0, 7.2)
    cameraRef.current = camera

    let renderer = null
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
      renderer.setSize(width, height)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.35 // Crisp, clear visibility
      container.appendChild(renderer.domElement)
    } catch {
      return // Safe headless/JSDOM fallback
    }

    // 2. Orbit Controls
    const controls = new OrbitControls(camera, renderer.domElement)
    controlsRef.current = controls
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.maxPolarAngle = Math.PI / 2 + 0.02
    controls.minDistance = 2.0
    controls.maxDistance = 16.0
    controls.target.set(0.1, 0.45, 0)

    // 3. Studio Lighting Rig (High Contrast, Clearly Visible CAD Shadows)
    const ambientLight = new THREE.AmbientLight(0xf1f5f9, 0.95) // Bright ambient light so nothing is pitch black
    scene.add(ambientLight)

    // Primary High Key Light
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4)
    keyLight.position.set(8, 14, 8)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.width = 2048
    keyLight.shadow.mapSize.height = 2048
    keyLight.shadow.bias = -0.0004
    scene.add(keyLight)

    // Front-Low Neutral Daylight Fill
    const frontFillLight = new THREE.DirectionalLight(0xf1f5f9, 1.2)
    frontFillLight.position.set(0, 3, 9)
    scene.add(frontFillLight)

    // Left Cool Cyan Fill
    const cyanFillLight = new THREE.DirectionalLight(0x67e8f9, 1.5)
    cyanFillLight.position.set(-8, 6, -5)
    scene.add(cyanFillLight)

    // Back Amber Rim Light
    const amberRimLight = new THREE.DirectionalLight(0xfbbf24, 1.2)
    amberRimLight.position.set(-2, 7, -8)
    scene.add(amberRimLight)

    // 4. Ground Plane & Grid
    const groundGeo = new THREE.CircleGeometry(12, 40)
    groundGeo.rotateX(-Math.PI / 2)
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x0c1424,
      roughness: 0.88,
      metalness: 0.2,
    })
    const groundMesh = new THREE.Mesh(groundGeo, groundMat)
    groundMesh.position.y = -1.06
    groundMesh.receiveShadow = true
    scene.add(groundMesh)

    // Radial Blueprint Technical Grid
    const grid = new THREE.GridHelper(16, 32, 0x1e3a5f, 0x0f243e)
    grid.position.y = -1.05
    scene.add(grid)

    // 5. High-Fidelity Industrial Metallic Materials
    const skidMat = new THREE.MeshStandardMaterial({
      color: 0x273549, // Slate steel base skid
      metalness: 0.85,
      roughness: 0.28,
    })

    const skidEdgeMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8, // Chamfered polished steel border
      metalness: 0.95,
      roughness: 0.18,
    })

    const motorMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7, // Industrial Blue RAL 5015
      metalness: 0.72,
      roughness: 0.24,
    })

    const crankcaseMat = new THREE.MeshStandardMaterial({
      color: 0x3e4c5e, // Machine-tool graphite cast steel (bright enough to clearly see form)
      metalness: 0.82,
      roughness: 0.3,
    })

    const cylinderHeadMat = new THREE.MeshStandardMaterial({
      color: 0x64748b, // Brushed cast aluminium
      metalness: 0.9,
      roughness: 0.22,
    })

    const boltMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0, // Chrome steel hex fasteners
      metalness: 0.98,
      roughness: 0.15,
    })

    const flangeMat = new THREE.MeshStandardMaterial({
      color: 0x475569, // Machined pipe flange
      metalness: 0.88,
      roughness: 0.25,
    })

    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8, // Brushed stainless steel towers
      metalness: 0.92,
      roughness: 0.2,
    })

    const tankMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8, // Industrial silver-aluminium receiver tank (bright and metallic!)
      metalness: 0.88,
      roughness: 0.25,
    })

    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b, // Polished high-grade copper piping
      metalness: 0.96,
      roughness: 0.18,
    })

    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xeab308, // Machined brass valves & sight glass
      metalness: 0.92,
      roughness: 0.22,
    })

    const leakMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 0.7,
      metalness: 0.6,
      roughness: 0.2,
    })

    const highlightMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.2,
    })

    // Clickable interactive registry
    const clickableObjects = []
    const registerClickable = (mesh, name, type = 'component') => {
      mesh.userData = { name, type }
      clickableObjects.push(mesh)
    }

    // Helper: Add hex bolt head ring
    const addBoltRing = (parent, count, radius, yPos, zAngle = 0) => {
      const boltGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.03, 6)
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2
        const bolt = new THREE.Mesh(boltGeo, boltMat)
        bolt.position.set(radius * Math.cos(ang), yPos, radius * Math.sin(ang))
        if (zAngle !== 0) bolt.rotation.z = zAngle
        parent.add(bolt)
      }
    }

    const rootGroup = new THREE.Group()
    scene.add(rootGroup)

    // ─── 5. CAD MACHINERY GEOMETRY & ASSEMBLY ────────────────────────

    // A. Base Platform Skid with Chamfers and Anchor Bolts
    const skidGroup = new THREE.Group()
    rootGroup.add(skidGroup)
    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.28, 3.4), skidMat)
    basePlate.position.set(0.1, -0.9, 0)
    basePlate.receiveShadow = true
    basePlate.castShadow = true
    skidGroup.add(basePlate)
    registerClickable(basePlate, 'Base Platform')

    // Polished edge rim rails around skid
    const rimFront = new THREE.Mesh(new THREE.BoxGeometry(7.44, 0.04, 0.04), skidEdgeMat)
    rimFront.position.set(0.1, -0.74, 1.7)
    skidGroup.add(rimFront)
    const rimBack = new THREE.Mesh(new THREE.BoxGeometry(7.44, 0.04, 0.04), skidEdgeMat)
    rimBack.position.set(0.1, -0.74, -1.7)
    skidGroup.add(rimBack)

    // 4 Heavy-duty anti-vibration mount pucks with anchor bolts
    const mountPositions = [
      [-3.2, -0.98, -1.4],
      [3.4, -0.98, -1.4],
      [-3.2, -0.98, 1.4],
      [3.4, -0.98, 1.4],
    ]
    mountPositions.forEach(([x, y, z]) => {
      const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.16, 16), crankcaseMat)
      puck.position.set(x, y, z)
      skidGroup.add(puck)

      // Anchor bolt stud
      const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 12), boltMat)
      stud.position.set(x, y + 0.08, z)
      skidGroup.add(stud)
    })

    // B. Electric Motor Assembly
    const motorGroup = new THREE.Group()
    motorGroup.position.set(-2.2, -0.08, 0)
    rootGroup.add(motorGroup)

    const motorBodyGeo = new THREE.CylinderGeometry(0.78, 0.78, 1.85, 32)
    motorBodyGeo.rotateZ(Math.PI / 2)
    const motorBody = new THREE.Mesh(
      motorBodyGeo,
      selectedPart === 'Electric Motor' ? highlightMat : motorMat
    )
    motorBody.castShadow = true
    motorBody.receiveShadow = true
    motorGroup.add(motorBody)
    registerClickable(motorBody, 'Electric Motor')

    // Motor Stator Perimeter Cooling Fins (12 radial cooling rings)
    for (let i = -0.72; i <= 0.72; i += 0.13) {
      const fin = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.025, 8, 32), skidEdgeMat)
      fin.rotateY(Math.PI / 2)
      fin.position.set(i, 0, 0)
      motorGroup.add(fin)
    }

    // Motor Cast Mounting Feet (bolted to skid)
    const foot1 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45, 1.6), crankcaseMat)
    foot1.position.set(0, -0.6, 0)
    motorGroup.add(foot1)

    // Terminal Junction Box on top with brass cable gland
    const termBox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.4), crankcaseMat)
    termBox.position.set(0, 0.88, 0.15)
    termBox.castShadow = true
    motorGroup.add(termBox)
    registerClickable(termBox, 'Electric Motor')

    const cableGland = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12), brassMat)
    cableGland.position.set(0.24, 0.88, 0.15)
    cableGland.rotateZ(Math.PI / 2)
    motorGroup.add(cableGland)

    // Rotating Fan Cowl & Aerofoil Blades (Left end)
    const fanGroup = new THREE.Group()
    fanGroup.position.set(-0.98, 0, 0)
    motorGroup.add(fanGroup)

    const fanCowl = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.25, 24), skidMat)
    fanCowl.rotateZ(Math.PI / 2)
    fanGroup.add(fanCowl)

    const fanBladesGroup = new THREE.Group()
    fanGroup.add(fanBladesGroup)
    for (let b = 0; b < 8; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.54, 0.14), cylinderHeadMat)
      blade.rotation.x = (b * Math.PI) / 4
      fanBladesGroup.add(blade)
    }

    // Drive Shaft Coupling between Motor and Compressor
    const coupling = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.45, 20), brassMat)
    coupling.rotateZ(Math.PI / 2)
    coupling.position.set(1.05, 0, 0)
    motorGroup.add(coupling)

    // C. Compressor Pump Block (V-Twin Reciprocating Unit)
    const compGroup = new THREE.Group()
    compGroup.position.set(-0.8, 0.22, 0)
    rootGroup.add(compGroup)

    const crankcaseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.28, 1.18, 1.18),
      selectedPart === 'Compressor Unit (V-Twin)' ? highlightMat : crankcaseMat
    )
    crankcaseMesh.castShadow = true
    crankcaseMesh.receiveShadow = true
    compGroup.add(crankcaseMesh)
    registerClickable(crankcaseMesh, 'Compressor Unit (V-Twin)')

    // Lower Oil Sump Pan & Sight Glass
    const sumpMesh = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.38, 0.98), skidMat)
    sumpMesh.position.set(0, -0.68, 0)
    compGroup.add(sumpMesh)

    const sightGlassBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16), brassMat)
    sightGlassBezel.rotateX(Math.PI / 2)
    sightGlassBezel.position.set(0, -0.65, 0.51)
    compGroup.add(sightGlassBezel)

    const sightGlassLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.09, 16),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.1, metalness: 0.1 })
    )
    sightGlassLens.rotateX(Math.PI / 2)
    sightGlassLens.position.set(0, -0.65, 0.51)
    compGroup.add(sightGlassLens)

    // Dual V-Cylinders with finned heads
    const cylinderGeo = new THREE.CylinderGeometry(0.37, 0.43, 0.96, 20)
    const cyl1 = new THREE.Mesh(cylinderGeo, cylinderHeadMat)
    cyl1.position.set(-0.28, 0.85, 0.22)
    cyl1.rotation.z = -0.18
    cyl1.castShadow = true
    compGroup.add(cyl1)
    registerClickable(cyl1, 'Compressor Unit (V-Twin)')

    const cyl2 = new THREE.Mesh(cylinderGeo, cylinderHeadMat)
    cyl2.position.set(0.28, 0.85, -0.22)
    cyl2.rotation.z = 0.18
    cyl2.castShadow = true
    compGroup.add(cyl2)
    registerClickable(cyl2, 'Compressor Unit (V-Twin)')

    // Cylinder Head Bolts (6 hex fasteners on each cylinder head crown)
    addBoltRing(cyl1, 6, 0.28, 0.5, 0)
    addBoltRing(cyl2, 6, 0.28, 0.5, 0)

    // Cylinder Head Cooling Plates
    for (let i = 0.5; i <= 1.1; i += 0.15) {
      const fin1 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.03, 0.66), cylinderHeadMat)
      fin1.position.set(-0.28, i, 0.22)
      fin1.rotation.z = -0.18
      compGroup.add(fin1)

      const fin2 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.03, 0.66), cylinderHeadMat)
      fin2.position.set(0.28, i, -0.22)
      fin2.rotation.z = 0.18
      compGroup.add(fin2)
    }

    // Intake Air Filter Canister
    const airFilter = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.52, 16), skidMat)
    airFilter.position.set(-0.65, 0.9, -0.45)
    compGroup.add(airFilter)

    // Discharge Pipe Flange on compressor output
    const compDischargeFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16), flangeMat)
    compDischargeFlange.position.set(-0.4, 0.65, 0.15)
    compGroup.add(compDischargeFlange)
    addBoltRing(compDischargeFlange, 4, 0.1, 0.04)

    // D. Desiccant Drying Towers (Twin Columns A & B)
    const towerGroup = new THREE.Group()
    towerGroup.position.set(0.9, 0.42, 0)
    rootGroup.add(towerGroup)

    const towerGeo = new THREE.CylinderGeometry(0.36, 0.36, 2.25, 28)
    const tower1 = new THREE.Mesh(
      towerGeo,
      selectedPart === 'Desiccant Drying Towers (A & B)' ? highlightMat : towerMat
    )
    tower1.position.set(0, 0, 0.46)
    tower1.castShadow = true
    towerGroup.add(tower1)
    registerClickable(tower1, 'Desiccant Drying Towers (A & B)')

    const tower2 = new THREE.Mesh(
      towerGeo,
      selectedPart === 'Desiccant Drying Towers (A & B)' ? highlightMat : towerMat
    )
    tower2.position.set(0, 0, -0.46)
    tower2.castShadow = true
    towerGroup.add(tower2)
    registerClickable(tower2, 'Desiccant Drying Towers (A & B)')

    // Top Crossover Manifold Block & Solenoid Valves
    const crossoverBar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 1.12), crankcaseMat)
    crossoverBar.position.set(0, 1.25, 0)
    towerGroup.add(crossoverBar)

    // Purge valve solenoid assembly
    const purgeValve = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.36, 16), brassMat)
    purgeValve.position.set(0, 1.46, 0)
    towerGroup.add(purgeValve)
    registerClickable(purgeValve, 'Desiccant Drying Towers (A & B)')

    // Solenoid electrical coil block
    const solenoidCoil = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.18), skidMat)
    solenoidCoil.position.set(0, 1.62, 0)
    towerGroup.add(solenoidCoil)

    // Tower Flange Connectors
    const towerFlange1 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 16), flangeMat)
    towerFlange1.position.set(0, 1.15, 0.46)
    towerGroup.add(towerFlange1)
    const towerFlange2 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 16), flangeMat)
    towerFlange2.position.set(0, 1.15, -0.46)
    towerGroup.add(towerFlange2)

    // Bottom Condensate Drain Trap (MPG valve)
    const drainTrap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.3, 16), brassMat)
    drainTrap.position.set(0, -1.2, 0)
    towerGroup.add(drainTrap)

    // E. Main Air Receiver Tank (Reservoir) — Metallic Silver with Welded Seams & Saddles
    const tankGroup = new THREE.Group()
    tankGroup.position.set(2.4, 0.22, 0)
    rootGroup.add(tankGroup)

    const tankBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.78, 2.05, 32),
      selectedPart === 'Main Air Receiver Tank' ? highlightMat : tankMat
    )
    tankBody.castShadow = true
    tankBody.receiveShadow = true
    tankGroup.add(tankBody)
    registerClickable(tankBody, 'Main Air Receiver Tank')

    // Hemispherical Dished Heads (Top and Bottom)
    const domeGeo = new THREE.SphereGeometry(0.78, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2)
    const topDome = new THREE.Mesh(domeGeo, selectedPart === 'Main Air Receiver Tank' ? highlightMat : tankMat)
    topDome.position.set(0, 1.02, 0)
    tankGroup.add(topDome)

    const bottomDome = new THREE.Mesh(domeGeo, selectedPart === 'Main Air Receiver Tank' ? highlightMat : tankMat)
    bottomDome.position.set(0, -1.02, 0)
    bottomDome.rotation.x = Math.PI
    tankGroup.add(bottomDome)

    // Circumferential Welded Seam Rings (Distinct CAD Joint Borders)
    ;[-0.55, 0.55].forEach((yPos) => {
      const weldRing = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.022, 8, 32), cylinderHeadMat)
      weldRing.rotateX(Math.PI / 2)
      weldRing.position.set(0, yPos, 0)
      tankGroup.add(weldRing)
    })

    // Dual Tank Mounting Saddles supporting vessel off skid
    ;[-0.6, 0.6].forEach((yPos) => {
      const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.35, 1.7), crankcaseMat)
      saddle.position.set(0, -1.0, 0)
      tankGroup.add(saddle)
    })

    // Safety Pressure Relief Valve on top of tank
    const reliefValve = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.25, 12), brassMat)
    reliefValve.position.set(0.35, 1.65, 0)
    tankGroup.add(reliefValve)

    // Calibrated Analog Dial Pressure Gauge
    const gaugeGroup = new THREE.Group()
    gaugeGroup.position.set(0, 2.05, 0)
    tankGroup.add(gaugeGroup)

    const gaugeStem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.35, 12), brassMat)
    gaugeStem.position.set(0, -0.15, 0)
    gaugeGroup.add(gaugeStem)

    // Machined Brass Bezel Casing
    const gaugeHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 32), brassMat)
    gaugeHousing.rotateX(Math.PI / 2)
    gaugeGroup.add(gaugeHousing)

    // Printed Dial Face (0-12 bar calibrated sectors)
    const dialFaceTex = makeGaugeDialTexture()
    const gaugeFace = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.02, 32),
      new THREE.MeshStandardMaterial({ map: dialFaceTex, roughness: 0.2, metalness: 0.1 })
    )
    gaugeFace.rotateX(Math.PI / 2)
    gaugeFace.position.set(0, 0, 0.045)
    gaugeGroup.add(gaugeFace)

    // Glass Reflection Lens
    const gaugeGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.01, 32),
      new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, roughness: 0.05 })
    )
    gaugeGlass.rotateX(Math.PI / 2)
    gaugeGlass.position.set(0, 0, 0.065)
    gaugeGroup.add(gaugeGlass)

    // Rotating Needle Pivot
    const needlePivot = new THREE.Group()
    needlePivot.position.set(0, 0, 0.055)
    gaugeGroup.add(needlePivot)

    const needleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.19, 0.01),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    )
    needleMesh.position.set(0, 0.08, 0)
    needlePivot.add(needleMesh)

    // Center brass cap
    const needleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 16), brassMat)
    needleCap.rotateX(Math.PI / 2)
    needlePivot.add(needleCap)

    // F. High-Pressure Interconnecting Copper Piping & Flanges
    // Pipe 1: Delivery Pipe TP2 (Compressor Head -> Towers)
    const deliveryPipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.4, 0.7, 0.15),
      new THREE.Vector3(0.1, 1.25, 0.2),
      new THREE.Vector3(0.85, 1.25, 0.2),
    ])
    const deliveryPipeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(deliveryPipeCurve, 28, 0.075, 16, false),
      isLeak ? leakMat : selectedPart === 'Delivery Pipe (TP2)' ? highlightMat : copperMat
    )
    deliveryPipeMesh.castShadow = true
    rootGroup.add(deliveryPipeMesh)
    registerClickable(deliveryPipeMesh, 'Delivery Pipe (TP2)')

    // Pipe 2: Main Supply Line TP3 (Towers -> Reservoir)
    const supplyPipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.9, 0.85, -0.25),
      new THREE.Vector3(1.7, 0.85, -0.25),
      new THREE.Vector3(2.4, 1.2, 0.0),
    ])
    const supplyPipeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(supplyPipeCurve, 28, 0.075, 16, false),
      selectedPart === 'Pneumatic Control Manifold' ? highlightMat : copperMat
    )
    supplyPipeMesh.castShadow = true
    rootGroup.add(supplyPipeMesh)
    registerClickable(supplyPipeMesh, 'Pneumatic Control Manifold')

    // Pipe Flanges along delivery pipe
    const pipeFlangeMid = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 16), flangeMat)
    pipeFlangeMid.position.set(0.1, 1.25, 0.2)
    pipeFlangeMid.rotateZ(Math.PI / 2)
    rootGroup.add(pipeFlangeMid)

    // ─── 6. AIRFLOW PARTICLES ALONG COPPER PIPING ─────────────────────
    const airflowPointsCount = 60
    const flowGeo = new THREE.BufferGeometry()
    const flowPositions = new Float32Array(airflowPointsCount * 3)
    const flowProgress = new Float32Array(airflowPointsCount)

    for (let i = 0; i < airflowPointsCount; i++) {
      flowProgress[i] = i / airflowPointsCount
      const pt = deliveryPipeCurve.getPoint(flowProgress[i])
      flowPositions[i * 3] = pt.x
      flowPositions[i * 3 + 1] = pt.y
      flowPositions[i * 3 + 2] = pt.z
    }
    flowGeo.setAttribute('position', new THREE.BufferAttribute(flowPositions, 3))

    const flowMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.15,
      transparent: true,
      opacity: showAirflow ? 0.85 : 0.0,
      blending: THREE.AdditiveBlending,
    })
    const airflowParticles = new THREE.Points(flowGeo, flowMat)
    rootGroup.add(airflowParticles)

    // ─── 7. AIR LEAK HIGH-PRESSURE STEAM PARTICLES ───────────────────
    const leakPointsCount = 75
    const leakGeo = new THREE.BufferGeometry()
    const leakPos = new Float32Array(leakPointsCount * 3)
    const leakVel = []

    for (let i = 0; i < leakPointsCount; i++) {
      leakPos[i * 3] = 0.15 + (Math.random() - 0.5) * 0.08
      leakPos[i * 3 + 1] = 1.25 + (Math.random() - 0.5) * 0.08
      leakPos[i * 3 + 2] = 0.2 + (Math.random() - 0.5) * 0.08
      leakVel.push({
        vx: (Math.random() - 0.5) * 0.04,
        vy: 0.03 + Math.random() * 0.05,
        vz: (Math.random() - 0.5) * 0.04,
      })
    }
    leakGeo.setAttribute('position', new THREE.BufferAttribute(leakPos, 3))

    const leakParticleMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.16,
      transparent: true,
      opacity: isLeak ? 0.75 : 0.0,
    })
    const leakParticles = new THREE.Points(leakGeo, leakParticleMat)
    rootGroup.add(leakParticles)

    // ─── 8. SENSOR HOTSPOTS WITH LEADER LINES & COLLISION-FREE LABELS ─
    const hotspotsGroup = new THREE.Group()
    hotspotsGroup.visible = showHotspots
    rootGroup.add(hotspotsGroup)

    HOTSPOTS.forEach((spot) => {
      const { color, hex } = getHotspotStatus(spot, sensors)
      const val = sensors?.[spot.key]
      const valStr = val != null ? `${fmtNum(val, 1)} ${spot.unit}` : '–'
      const isSelected = selectedSensor === spot.key

      const spotMasterGroup = new THREE.Group()
      hotspotsGroup.add(spotMasterGroup)

      const anchor = spot.anchorPos || spot.pos
      const label = spot.labelPos || [anchor[0], anchor[1] + 0.8, anchor[2]]

      // A. Surface Anchor Bead (Small glowing sphere on machine component)
      const anchorBead = new THREE.Mesh(
        new THREE.SphereGeometry(0.045, 16, 16),
        new THREE.MeshBasicMaterial({ color: hex })
      )
      anchorBead.position.set(...anchor)
      spotMasterGroup.add(anchorBead)

      // B. 3D Geometric Leader Line connecting Anchor -> Elevated Billboard
      // Intermediate dog-leg elbow for clean CAD drafting presentation
      const elbow = [label[0], anchor[1] + (label[1] - anchor[1]) * 0.45, label[2]]
      const linePoints = [
        new THREE.Vector3(...anchor),
        new THREE.Vector3(...elbow),
        new THREE.Vector3(...label),
      ]
      const lineGeo = new THREE.BufferGeometry().setFromPoints(linePoints)
      const lineMat = new THREE.LineBasicMaterial({
        color: hex,
        transparent: true,
        opacity: isSelected ? 0.95 : 0.65,
        linewidth: isSelected ? 2 : 1,
      })
      const leaderLine = new THREE.Line(lineGeo, lineMat)
      spotMasterGroup.add(leaderLine)

      // C. Elevated Floating Billboard Tag Sprite
      const spriteTex = makeCanvasSprite(spot.label, valStr, color, isSelected)
      const spriteMat = new THREE.SpriteMaterial({
        map: spriteTex,
        transparent: true,
        depthTest: false,
      })
      const sprite = new THREE.Sprite(spriteMat)
      const baseScale = isSelected ? 1.05 : 0.88
      sprite.scale.set(baseScale, baseScale * 0.4, 1)
      sprite.position.set(...label)
      spotMasterGroup.add(sprite)

      // D. Interactive Registry
      sprite.userData = { name: spot.name, type: 'hotspot', sensorKey: spot.key }
      clickableObjects.push(sprite)
      anchorBead.userData = { name: spot.name, type: 'hotspot', sensorKey: spot.key }
      clickableObjects.push(anchorBead)

      hotspotsMapRef.current.set(spot.key, {
        group: spotMasterGroup,
        anchorBead,
        leaderLine,
        lineMat,
        sprite,
        spriteMat,
        spot,
      })
    })

    // ─── 9. RAYCASTING INTERACTION HANDLER ───────────────────────────
    const raycaster = new THREE.Raycaster()
    const mouse = new THREE.Vector2()

    const onPointerMove = (event) => {
      const rect = renderer.domElement.getBoundingClientRect()
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

      raycaster.setFromCamera(mouse, camera)
      const intersects = raycaster.intersectObjects(clickableObjects, true)

      if (intersects.length > 0) {
        const hit = intersects[0].object
        renderer.domElement.style.cursor = 'pointer'
        setHoveredObject(hit.userData?.name || null)
      } else {
        renderer.domElement.style.cursor = 'default'
        setHoveredObject(null)
      }
    }

    const onPointerDown = (event) => {
      const rect = renderer.domElement.getBoundingClientRect()
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1

      raycaster.setFromCamera(mouse, camera)
      const intersects = raycaster.intersectObjects(clickableObjects, true)

      if (intersects.length > 0) {
        const hit = intersects[0].object
        const { type, name, sensorKey } = hit.userData || {}
        if (type === 'hotspot' && sensorKey) {
          if (onSelectSensor) onSelectSensor(sensorKey)
        } else if (name) {
          if (onSelectPart) onSelectPart(name)
        }
      }
    }

    renderer.domElement.addEventListener('pointermove', onPointerMove)
    renderer.domElement.addEventListener('pointerdown', onPointerDown)

    // ─── 10. ANIMATION & RENDER LOOP ─────────────────────────────────
    let clock = new THREE.Clock()

    const renderLoop = () => {
      animFrameRef.current = requestAnimationFrame(renderLoop)
      const delta = clock.getDelta()
      const time = clock.getElapsedTime()

      // A. Smooth Camera & Target LERP
      if (cameraTargetRef.current) {
        camera.position.lerp(cameraTargetRef.current.pos, 0.065)
        controls.target.lerp(cameraTargetRef.current.target, 0.065)
      }

      // B. Motor Fan Rotation (Proportional to Compressor State)
      const isRunning = sensors?.comp != null ? sensors.comp > 0 : true
      const fanSpeed = isRunning ? (sensors?.motor_current ? Math.min(24, sensors.motor_current * 1.2) : 18) : 0
      if (fanBladesGroup && fanSpeed > 0) {
        fanBladesGroup.rotation.x += delta * fanSpeed
      }

      // C. Pressure Gauge Needle Rotation
      const resPressure = sensors?.reservoirs ?? sensors?.tp2 ?? 8.5
      // Gauge dial ranges 0 to 12 bar over a 240 degree sweep (-120° to +120°)
      const normalizedP = Math.max(0, Math.min(12, resPressure)) / 12
      const needleAngle = (0.5 - normalizedP) * (Math.PI * 1.33)
      if (needlePivot) {
        needlePivot.rotation.z = needleAngle
      }

      // D. Airflow Particles Animation
      if (showAirflow && airflowParticles && isRunning) {
        const posArray = airflowParticles.geometry.attributes.position.array
        for (let i = 0; i < airflowPointsCount; i++) {
          flowProgress[i] = (flowProgress[i] + delta * 0.45) % 1.0
          const pt = deliveryPipeCurve.getPoint(flowProgress[i])
          posArray[i * 3] = pt.x
          posArray[i * 3 + 1] = pt.y
          posArray[i * 3 + 2] = pt.z
        }
        airflowParticles.geometry.attributes.position.needsUpdate = true
      }

      // E. Air Leak Steam Particles & Pulse
      if (isLeak && leakParticles) {
        const pArray = leakParticles.geometry.attributes.position.array
        for (let i = 0; i < leakPointsCount; i++) {
          pArray[i * 3 + 1] += leakVel[i].vy
          pArray[i * 3] += leakVel[i].vx
          pArray[i * 3 + 2] += leakVel[i].vz
          if (pArray[i * 3 + 1] > 2.2) {
            pArray[i * 3] = 0.15 + (Math.random() - 0.5) * 0.08
            pArray[i * 3 + 1] = 1.25
            pArray[i * 3 + 2] = 0.2 + (Math.random() - 0.5) * 0.08
          }
        }
        leakParticles.geometry.attributes.position.needsUpdate = true

        if (deliveryPipeMesh.material) {
          deliveryPipeMesh.material.emissiveIntensity = 0.5 + 0.4 * Math.sin(time * 6)
        }
      }

      // F. Leader Line & Selected Hotspot Subtle Breathing
      hotspotsMapRef.current.forEach(({ anchorBead, lineMat, spot }) => {
        if (anchorBead && spot.key === selectedSensor) {
          const s = 1.0 + 0.25 * Math.sin(time * 4)
          anchorBead.scale.set(s, s, s)
          if (lineMat) lineMat.opacity = 0.8 + 0.2 * Math.sin(time * 4)
        }
      })

      controls.update()
      renderer.render(scene, camera)
    }
    renderLoop()

    // ─── 11. RESIZE HANDLER ──────────────────────────────────────────
    const handleResize = () => {
      if (!container) return
      const w = container.clientWidth || 720
      const h = container.clientHeight || 520
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', handleResize)

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
      window.removeEventListener('resize', handleResize)
      if (renderer) {
        if (renderer.domElement) {
          renderer.domElement.removeEventListener('pointermove', onPointerMove)
          renderer.domElement.removeEventListener('pointerdown', onPointerDown)
        }
        if (controls) controls.dispose()
        renderer.dispose()
        if (container && container.contains(renderer.domElement)) {
          container.removeChild(renderer.domElement)
        }
      }
    }
  }, [isLeak, selectedPart, selectedSensor, showHotspots, showAirflow])

  // Update Hotspot Sprites Dynamically when Telemetry changes
  useEffect(() => {
    hotspotsMapRef.current.forEach(({ spot, spriteMat }) => {
      const { color } = getHotspotStatus(spot, sensors)
      const val = sensors?.[spot.key]
      const valStr = val != null ? `${fmtNum(val, 1)} ${spot.unit}` : '–'
      const isSelected = selectedSensor === spot.key
      if (spriteMat) {
        spriteMat.map?.dispose()
        spriteMat.map = makeCanvasSprite(spot.label, valStr, color, isSelected)
        spriteMat.needsUpdate = true
      }
    })
  }, [sensors, selectedSensor])

  return (
    <div className="three-compressor-wrap">
      <div ref={mountRef} className="three-compressor-viewport" />

      {/* Floating 3D HUD Toolbar */}
      <div className="three-hud-top">
        <div className="three-hud-badge">
          <span className="three-hud-pulse" />
          <span>CAD DIGITAL TWIN · 3D APU</span>
        </div>

        {/* Camera Presets Selector */}
        <div className="three-camera-presets">
          <button
            className={`cam-chip ${activeCameraView === 'iso' ? 'active' : ''}`}
            onClick={() => setCameraPreset('iso')}
            title="Isometric 3/4 Perspective"
          >
            Isometric
          </button>
          <button
            className={`cam-chip ${activeCameraView === 'front' ? 'active' : ''}`}
            onClick={() => setCameraPreset('front')}
            title="Front Elevation View"
          >
            Front
          </button>
          <button
            className={`cam-chip ${activeCameraView === 'side' ? 'active' : ''}`}
            onClick={() => setCameraPreset('side')}
            title="Right Profile Side View"
          >
            Side
          </button>
          <button
            className={`cam-chip ${activeCameraView === 'top' ? 'active' : ''}`}
            onClick={() => setCameraPreset('top')}
            title="Plan Top-Down View"
          >
            Top
          </button>
          <button className="cam-chip reset" onClick={() => setCameraPreset('iso')} title="Reset Camera View">
            🔄 Reset
          </button>
        </div>
      </div>

      {/* Hover Object Pill */}
      {hoveredObject && (
        <div className="three-hover-pill">
          <span>🔍 {hoveredObject}</span>
        </div>
      )}

      {/* Bottom Hint */}
      <div className="three-hud-bottom">
        <span>🖱️ Orbit: Left Click + Drag · Pan: Right Click · Zoom: Scroll · Click Components or Hotspots</span>
      </div>
    </div>
  )
}
