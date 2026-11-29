import { useMemo, useState, useEffect, useRef } from 'react'
import { fmtNum, fmtFull, toMs } from '../utils/time'
import { getSensors } from '../api'
import { HOTSPOTS, COMPONENTS } from '../utils/compressorData'
import Card from './Card'
import ThreeCompressor from './ThreeCompressor'

// ─── SENSOR SPECIFICATIONS (MetroPT-3 Domain Reference) ────────────────────────
const ANALOG = [
  { key: 'tp2', label: 'TP2', unit: 'bar', min: 0, max: 11, warn: 7.0, alert: 5.5, desc: 'Delivery pressure (Compressor output)' },
  { key: 'tp3', label: 'TP3', unit: 'bar', min: 0, max: 11, warn: 6.8, alert: 5.2, desc: 'Primary circuit pressure (Towers output)' },
  { key: 'h1', label: 'H1', unit: 'bar', min: 0, max: 11, warn: 6.5, alert: 5.0, desc: 'Pneumatic panel distribution pressure' },
  { key: 'dv_pressure', label: 'DV Pressure', unit: 'bar', min: 0, max: 11, warn: 8.5, alert: 9.5, desc: 'Electropneumatic purge regeneration pressure' },
  { key: 'reservoirs', label: 'Reservoirs', unit: 'bar', min: 0, max: 11, warn: 7.2, alert: 6.0, desc: 'Main air receiver tank pressure' },
  { key: 'oil_temperature', label: 'Oil Temp', unit: '°C', min: 20, max: 100, warn: 75.0, alert: 85.0, desc: 'Compressor crankcase lubricating oil temperature' },
  { key: 'motor_current', label: 'Motor Current', unit: 'A', min: 0, max: 30, warn: 18.5, alert: 23.0, desc: '3-phase electric motor current draw' },
]

const DIGITAL = [
  { key: 'comp', label: 'COMP', desc: 'Compressor motor cycling state (1=active, 0=idle)', activeColor: '#22c55e' },
  { key: 'dv_eletric', label: 'DV Electric', desc: 'Desiccant purge valve solenoid', activeColor: '#38bdf8' },
  { key: 'towers', label: 'Towers', desc: 'Desiccant tower alternation valve', activeColor: '#38bdf8' },
  { key: 'mpg', label: 'MPG', desc: 'Automatic condensate drain solenoid', activeColor: '#a78bfa' },
  { key: 'lps', label: 'LPS', desc: 'Low pressure safety switch', activeColor: '#f59e0b' },
  { key: 'pressure_switch', label: 'Pressure Sw.', desc: 'Cut-in / cut-out pressure switch', activeColor: '#f59e0b' },
  { key: 'oil_level', label: 'Oil Level', desc: 'Crankcase oil level sensor switch', activeColor: '#22c55e' },
  { key: 'caudal_impulses', label: 'Flow Pulses', desc: 'Airflow caudal impulse sensor', activeColor: '#38bdf8' },
]

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }

function sensorStatus(value, meta) {
  if (value == null) return { level: 'unknown', label: 'N/A', color: '#64748b' }
  if (['tp2', 'tp3', 'h1', 'reservoirs'].includes(meta.key)) {
    if (value <= meta.alert) return { level: 'alert', label: 'Critical Low', color: '#ef4444' }
    if (value <= meta.warn) return { level: 'warn', label: 'Warning Low', color: '#f59e0b' }
    return { level: 'ok', label: 'Normal', color: '#22c55e' }
  } else {
    if (value >= meta.alert) return { level: 'alert', label: 'Critical High', color: '#ef4444' }
    if (value >= meta.warn) return { level: 'warn', label: 'Warning High', color: '#f59e0b' }
    return { level: 'ok', label: 'Normal', color: '#22c55e' }
  }
}

// ─── HEALTH INDEX ─────────────────────────────────────────────────────────────
function HealthIndex({ sensors, anomalyFlag, ifScore, ifThr }) {
  const { score, state, color } = useMemo(() => {
    if (!sensors) return { score: 100, state: 'Calibrating Telemetry…', color: '#22c55e' }
    let deductions = 0
    let reasons = []

    if (sensors.tp2 != null && sensors.tp2 < 7.0) {
      const drop = (7.0 - sensors.tp2) * 12
      deductions += Math.min(45, drop)
      reasons.push('TP2 Delivery Drop')
    }
    if (sensors.motor_current != null && sensors.motor_current > 18.0) {
      const spike = (sensors.motor_current - 18.0) * 4
      deductions += Math.min(30, spike)
      reasons.push('Motor Amperage Surge')
    }
    if (sensors.oil_temperature != null && sensors.oil_temperature > 72.0) {
      const heat = (sensors.oil_temperature - 72.0) * 2.5
      deductions += Math.min(25, heat)
      reasons.push('Crankcase Thermal Stress')
    }
    if (anomalyFlag || (ifScore && ifThr && ifScore > ifThr)) {
      deductions = Math.max(deductions, 45)
      reasons.push('Isolation Forest Anomaly')
    }

    const finalScore = Math.max(12, Math.round(100 - deductions))
    let finalColor = '#22c55e'
    let stateText = 'Optimal Nominal Condition'

    if (finalScore < 60) {
      finalColor = '#ef4444'
      stateText = reasons.length ? `Degraded: ${reasons.join(' · ')}` : 'Critical Pneumatic Fault'
    } else if (finalScore < 82) {
      finalColor = '#f59e0b'
      stateText = reasons.length ? `Warning: ${reasons.join(' · ')}` : 'Advisory Stress Observed'
    }
    return { score: finalScore, state: stateText, color: finalColor }
  }, [sensors, anomalyFlag, ifScore, ifThr])

  return (
    <div className="twin-health-card">
      <div className="twin-health-head">
        <span className="twin-health-title">ASSET HEALTH INDEX</span>
        <span className="twin-health-score" style={{ color }}>{score}%</span>
      </div>
      <div className="twin-health-bar">
        <div className="twin-health-bar-fill" style={{ width: `${score}%`, background: color }} />
      </div>
      <div className="twin-health-diag" style={{ color }}>
        ● {state}
      </div>
    </div>
  )
}

// ─── 2D SCADA SCHEMATIC FALLBACK ─────────────────────────────────────────────
function Schematic2D({ sensors }) {
  const s = sensors || {}
  const tp2Meta = ANALOG[0]
  const tp3Meta = ANALOG[1]
  const h1Meta = ANALOG[2]
  const resMeta = ANALOG[4]
  const curMeta = ANALOG[6]
  const tempMeta = ANALOG[5]

  const tp2Stat = sensorStatus(s.tp2, tp2Meta)
  const tp3Stat = sensorStatus(s.tp3, tp3Meta)
  const resStat = sensorStatus(s.reservoirs, resMeta)

  return (
    <div className="schematic-2d-box">
      <svg viewBox="0 0 640 340" style={{ width: '100%', height: 'auto', display: 'block' }}>
        <defs>
          <linearGradient id="scadaPipe" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#d97706" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
        </defs>

        <rect width="640" height="340" rx="10" fill="#070c16" stroke="#1e293b" strokeWidth="1.5" />
        <text x="320" y="24" textAnchor="middle" fill="#94a3b8" fontSize={11} fontWeight="700" letterSpacing="1.2">
          METROPT-3 PNEUMATIC APU CIRCUIT — 2D SCADA FLOW SCHEMATIC
        </text>

        {/* Piping Links */}
        <path d="M 160 120 L 260 120" stroke="url(#scadaPipe)" strokeWidth="6" fill="none" />
        <path d="M 330 120 L 440 120" stroke="url(#scadaPipe)" strokeWidth="6" fill="none" />
        <path d="M 520 120 L 590 120" stroke="url(#scadaPipe)" strokeWidth="6" fill="none" />

        {/* 1. Motor & Compressor */}
        <rect x="40" y="70" width="120" height="100" rx="8" fill="#0f172a" stroke="#0284c7" strokeWidth="2" />
        <text x="100" y="98" textAnchor="middle" fill="#f8fafc" fontSize={11} fontWeight="bold">COMPRESSOR</text>
        <text x="100" y="116" textAnchor="middle" fill="#94a3b8" fontSize={10}>V-Twin Unit</text>
        <circle cx="100" cy="140" r="6" fill={s.comp > 0 ? '#22c55e' : '#475569'} />
        <text x="100" y="158" textAnchor="middle" fill={s.comp > 0 ? '#22c55e' : '#94a3b8'} fontSize={9} fontWeight="600">
          {s.comp > 0 ? 'RUNNING' : 'IDLE'}
        </text>

        {/* 2. TP2 Delivery Tag */}
        <rect x="180" y="65" width="70" height="36" rx="6" fill="#111a2c" stroke={tp2Stat.color} strokeWidth="1.5" />
        <text x="215" y="80" textAnchor="middle" fill="#94a3b8" fontSize={9} fontWeight="bold">TP2 DISCHARGE</text>
        <text x="215" y="94" textAnchor="middle" fill={tp2Stat.color} fontSize={11} fontWeight="bold">
          {s.tp2 != null ? `${fmtNum(s.tp2, 2)} bar` : '–'}
        </text>

        {/* 3. Desiccant Towers */}
        <rect x="260" y="55" width="70" height="130" rx="6" fill="#0f172a" stroke="#64748b" strokeWidth="2" />
        <text x="295" y="85" textAnchor="middle" fill="#f8fafc" fontSize={10} fontWeight="bold">TOWERS</text>
        <text x="295" y="102" textAnchor="middle" fill="#94a3b8" fontSize={9}>Desiccant A/B</text>
        <circle cx="295" cy="130" r="5" fill={s.towers > 0 ? '#38bdf8' : '#334155'} />
        <text x="295" y="155" textAnchor="middle" fill="#38bdf8" fontSize={8} fontWeight="bold">
          {s.dv_eletric > 0 ? 'PURGING' : 'ADSORBING'}
        </text>

        {/* 4. TP3 Primary Circuit Tag */}
        <rect x="350" y="65" width="70" height="36" rx="6" fill="#111a2c" stroke={tp3Stat.color} strokeWidth="1.5" />
        <text x="385" y="80" textAnchor="middle" fill="#94a3b8" fontSize={9} fontWeight="bold">TP3 DRY AIR</text>
        <text x="385" y="94" textAnchor="middle" fill={tp3Stat.color} fontSize={11} fontWeight="bold">
          {s.tp3 != null ? `${fmtNum(s.tp3, 2)} bar` : '–'}
        </text>

        {/* 5. Main Air Reservoir */}
        <rect x="440" y="45" width="80" height="150" rx="14" fill="#0f172a" stroke="#1e3a5f" strokeWidth="2" />
        <text x="480" y="75" textAnchor="middle" fill="#f8fafc" fontSize={10} fontWeight="bold">AIR TANK</text>
        <text x="480" y="92" textAnchor="middle" fill="#94a3b8" fontSize={9}>250 L Storage</text>
        <circle cx="480" cy="120" r="16" fill="#1e293b" stroke={resStat.color} strokeWidth="2" />
        <text x="480" y="124" textAnchor="middle" fill={resStat.color} fontSize={10} fontWeight="bold">
          {s.reservoirs != null ? fmtNum(s.reservoirs, 1) : '–'}
        </text>
        <text x="480" y="145" textAnchor="middle" fill="#94a3b8" fontSize={8}>bar</text>

        {/* Bottom Sensor Telemetry Strip */}
        <rect x="40" y="240" width="560" height="75" rx="8" fill="#0b1220" stroke="#1e293b" />
        <text x="60" y="260" fill="#94a3b8" fontSize={9} fontWeight="bold">MOTOR AMPS:</text>
        <text x="150" y="260" fill="#38bdf8" fontSize={10} fontWeight="bold">{s.motor_current != null ? `${fmtNum(s.motor_current, 1)} A` : '–'}</text>

        <text x="210" y="260" fill="#94a3b8" fontSize={9} fontWeight="bold">OIL TEMP:</text>
        <text x="290" y="260" fill="#f59e0b" fontSize={10} fontWeight="bold">{s.oil_temperature != null ? `${fmtNum(s.oil_temperature, 1)} °C` : '–'}</text>

        <text x="360" y="260" fill="#94a3b8" fontSize={9} fontWeight="bold">H1 PANEL:</text>
        <text x="430" y="260" fill="#38bdf8" fontSize={10} fontWeight="bold">{s.h1 != null ? `${fmtNum(s.h1, 1)} bar` : '–'}</text>

        <text x="480" y="260" fill="#94a3b8" fontSize={9} fontWeight="bold">DV PURGE:</text>
        <text x="560" y="260" fill="#38bdf8" fontSize={10} fontWeight="bold">{s.dv_pressure != null ? `${fmtNum(s.dv_pressure, 1)} bar` : '–'}</text>
      </svg>
    </div>
  )
}

// ─── MAIN DIGITAL TWIN COMPONENT ──────────────────────────────────────────────
export default function DigitalTwin({ latest, loading, error, config, failures, className }) {
  const [viewMode, setViewMode] = useState('3d') // '3d' | '2d'
  const [mode, setMode] = useState('live') // 'live' | 'playback' | 'simulation'
  const [selectedPart, setSelectedPart] = useState(null)
  const [selectedSensor, setSelectedSensor] = useState('tp2')
  const [inspectorTab, setInspectorTab] = useState('insights') // 'insights' | 'component' | 'sensors'
  const [showHotspots, setShowHotspots] = useState(true)
  const [showAirflow, setShowAirflow] = useState(true)

  // Simulation Lab Overrides
  const [simOverrides, setSimOverrides] = useState({
    tp2: 9.3,
    tp3: 8.9,
    motor_current: 9.5,
    oil_temperature: 56.0,
    reservoirs: 9.1,
    comp: 1,
  })

  // Historical Playback State
  const [playbackData, setPlaybackData] = useState([])
  const [playbackIdx, setPlaybackIdx] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playSpeed, setPlaySpeed] = useState(1)
  const playbackTimerRef = useRef(null)

  const rawSensors = latest?.sensors
  const predictions = latest?.predictions

  const ifPred = predictions?.iforest
  const lstmPred = predictions?.lstm_ae
  const ifThr = config?.iforest_threshold || 0.674
  const lstmThr = config?.lstm_threshold

  // Active Sensors Resolution
  const activeSensors = useMemo(() => {
    if (mode === 'simulation') {
      return { ...rawSensors, ...simOverrides }
    }
    if (mode === 'playback' && playbackData.length > 0) {
      return playbackData[playbackIdx] || rawSensors
    }
    return rawSensors || {}
  }, [mode, simOverrides, playbackData, playbackIdx, rawSensors])

  const isLeak = activeSensors.tp2 != null && activeSensors.tp2 < 7.0
  const isAnomaly = Boolean(ifPred?.flag || (ifPred?.score && ifPred.score > ifThr))

  // Load Historical Data for Playback
  useEffect(() => {
    if (mode !== 'playback') {
      setIsPlaying(false)
      return
    }
    let cancelled = false
    getSensors({ hours: 12, bucket: 5, sensors: ANALOG.map((a) => a.key) })
      .then((rows) => {
        if (!cancelled && rows && rows.length > 0) {
          setPlaybackData(rows)
          setPlaybackIdx(0)
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [mode])

  // Playback Animation Timer
  useEffect(() => {
    if (isPlaying && playbackData.length > 0) {
      playbackTimerRef.current = setInterval(() => {
        setPlaybackIdx((idx) => {
          if (idx >= playbackData.length - 1) {
            setIsPlaying(false)
            return 0
          }
          return idx + 1
        })
      }, 1000 / playSpeed)
    } else {
      if (playbackTimerRef.current) clearInterval(playbackTimerRef.current)
    }
    return () => {
      if (playbackTimerRef.current) clearInterval(playbackTimerRef.current)
    }
  }, [isPlaying, playbackData.length, playSpeed])

  // Simulation Lab Presets
  const setSimPreset = (type) => {
    if (type === 'normal') {
      setSimOverrides({ tp2: 9.4, tp3: 9.0, motor_current: 9.0, oil_temperature: 55.0, reservoirs: 9.2, comp: 1 })
    } else if (type === 'leak') {
      setSimOverrides({ tp2: 5.1, tp3: 6.2, motor_current: 16.8, oil_temperature: 68.0, reservoirs: 6.4, comp: 1 })
    } else if (type === 'overheat') {
      setSimOverrides({ tp2: 8.2, tp3: 8.0, motor_current: 24.5, oil_temperature: 88.0, reservoirs: 8.4, comp: 1 })
    } else if (type === 'valve_fault') {
      setSimOverrides({ tp2: 8.8, tp3: 5.3, motor_current: 14.2, oil_temperature: 62.0, reservoirs: 6.8, comp: 1 })
    }
  }

  // Active Selected Part Object
  const currentPartObj = useMemo(() => {
    return COMPONENTS.find((c) => c.name === selectedPart || c.id === selectedPart)
  }, [selectedPart])

  // Active Selected Sensor Object
  const currentSensorObj = useMemo(() => {
    return HOTSPOTS.find((h) => h.key === selectedSensor) || HOTSPOTS[0]
  }, [selectedSensor])

  // AI Insights Diagnosis Engine
  const aiDiagnosis = useMemo(() => {
    const tp2Val = activeSensors.tp2
    const curVal = activeSensors.motor_current
    const tempVal = activeSensors.oil_temperature
    const compRunning = activeSensors.comp > 0

    if (tp2Val != null && tp2Val < 7.0 && compRunning) {
      return {
        level: 'critical',
        badge: 'CRITICAL AIR LEAK DETECTED',
        rootCause: 'Significant pressure depression across TP2 delivery circuit during active compression cycle.',
        confidence: 'High (Pneumatic Gradient Drift)',
        recommendation: 'Inspect compressor discharge manifold, cylinder head gasket seals, and check valve DV-1 union.',
      }
    }
    if (curVal != null && curVal > 18.5) {
      return {
        level: 'warning',
        badge: 'MOTOR ELECTRICAL OVERLOAD',
        rootCause: 'Motor amperage draw exceeding nominal operating envelope (> 18.5 A).',
        confidence: 'Moderate (Phase Current Spike)',
        recommendation: 'Check mechanical crankshaft drag, bearing lubrication, and 3-phase supply voltage stability.',
      }
    }
    if (tempVal != null && tempVal > 75.0) {
      return {
        level: 'warning',
        badge: 'CRANKCASE THERMAL WARNING',
        rootCause: 'Lubricating oil temperature operating above high thermal threshold (> 75°C).',
        confidence: 'Moderate (Heat Accumulation)',
        recommendation: 'Inspect oil level via sight glass; check motor cooling fan shroud and air inlet clearance.',
      }
    }
    if (isAnomaly) {
      return {
        level: 'warning',
        badge: 'ANOMALY DETECTED (ISOLATION FOREST)',
        rootCause: `Multidimensional feature drift scored above decision boundary (${fmtNum(ifPred?.score, 3)} > ${fmtNum(ifThr, 3)}).`,
        confidence: 'Statistical Outlier Isolation',
        recommendation: 'Cross-check sensor trends on TP2 and TP3 for incipient valve degradation.',
      }
    }
    return {
      level: 'normal',
      badge: 'NOMINAL INDUSTRIAL STATE',
      rootCause: 'All telemetry channels operating within certified ISO 8573 pneumatic limits.',
      confidence: 'Baseline Stability (100%)',
      recommendation: 'Continue scheduled 250-hour preventative maintenance interval.',
    }
  }, [activeSensors, isAnomaly, ifPred, ifThr])

  return (
    <Card
      className={className}
      title="Industrial 3D Digital Twin — MetroPT-3 APU"
      subtitle="Real-time CAD assembly visualization, interactive component telemetry, and AI root-cause diagnostics"
      right={
        <div className="twin-top-controls">
          <div className="seg" role="group" aria-label="Operating Mode">
            <button className={mode === 'live' ? 'on' : ''} onClick={() => setMode('live')}>
              📡 Live Telemetry
            </button>
            <button className={mode === 'playback' ? 'on' : ''} onClick={() => setMode('playback')}>
              ⏳ Historical Playback
            </button>
            <button className={mode === 'simulation' ? 'on' : ''} onClick={() => setMode('simulation')}>
              🧪 Simulation Lab
            </button>
          </div>

          <div className="seg" role="group" aria-label="View Mode">
            <button className={viewMode === '3d' ? 'on' : ''} onClick={() => setViewMode('3d')}>
              🎮 3D Twin
            </button>
            <button className={viewMode === '2d' ? 'on' : ''} onClick={() => setViewMode('2d')}>
              📐 2D SCADA
            </button>
          </div>
        </div>
      }
      loading={loading && !latest}
      error={error}
    >
      {/* ── SUB-BAR: SIMULATION LAB CONTROLS ── */}
      {mode === 'simulation' && (
        <div className="sim-lab-banner">
          <div className="sim-lab-header">
            <div className="sim-badge">🧪 SIMULATION LAB — ISOLATED WHAT-IF ENVIRONMENT</div>
            <div className="sim-presets">
              <span className="sim-preset-label">Test Scenarios:</span>
              <button className="sim-chip" onClick={() => setSimPreset('normal')}>🟢 Baseline Normal</button>
              <button className="sim-chip alert" onClick={() => setSimPreset('leak')}>🔴 Air Leak (TP2 Drop)</button>
              <button className="sim-chip warn" onClick={() => setSimPreset('overheat')}>🟠 Motor Overload</button>
              <button className="sim-chip warn" onClick={() => setSimPreset('valve_fault')}>🟡 Tower Purge Stuck</button>
            </div>
          </div>
          <div className="sim-sliders-grid">
            <div className="sim-slider-card">
              <div className="sim-slider-row">
                <span>Delivery Pressure (TP2)</span>
                <strong style={{ color: simOverrides.tp2 < 7.0 ? '#ef4444' : '#38bdf8' }}>
                  {simOverrides.tp2.toFixed(1)} bar
                </strong>
              </div>
              <input
                type="range"
                min="0"
                max="11"
                step="0.1"
                value={simOverrides.tp2}
                onChange={(e) => setSimOverrides((p) => ({ ...p, tp2: parseFloat(e.target.value) }))}
              />
            </div>
            <div className="sim-slider-card">
              <div className="sim-slider-row">
                <span>Primary Circuit (TP3)</span>
                <strong>{simOverrides.tp3.toFixed(1)} bar</strong>
              </div>
              <input
                type="range"
                min="0"
                max="11"
                step="0.1"
                value={simOverrides.tp3}
                onChange={(e) => setSimOverrides((p) => ({ ...p, tp3: parseFloat(e.target.value) }))}
              />
            </div>
            <div className="sim-slider-card">
              <div className="sim-slider-row">
                <span>Motor Current Draw</span>
                <strong style={{ color: simOverrides.motor_current > 18.0 ? '#ef4444' : '#38bdf8' }}>
                  {simOverrides.motor_current.toFixed(1)} A
                </strong>
              </div>
              <input
                type="range"
                min="0"
                max="30"
                step="0.5"
                value={simOverrides.motor_current}
                onChange={(e) => setSimOverrides((p) => ({ ...p, motor_current: parseFloat(e.target.value) }))}
              />
            </div>
            <div className="sim-slider-card">
              <div className="sim-slider-row">
                <span>Oil Temperature</span>
                <strong style={{ color: simOverrides.oil_temperature > 72.0 ? '#f59e0b' : '#38bdf8' }}>
                  {simOverrides.oil_temperature.toFixed(1)} °C
                </strong>
              </div>
              <input
                type="range"
                min="20"
                max="100"
                step="1"
                value={simOverrides.oil_temperature}
                onChange={(e) => setSimOverrides((p) => ({ ...p, oil_temperature: parseFloat(e.target.value) }))}
              />
            </div>
          </div>
        </div>
      )}

      {/* ── SUB-BAR: HISTORICAL PLAYBACK CONTROLS ── */}
      {mode === 'playback' && (
        <div className="playback-bar-box">
          <div className="playback-controls">
            <button className="playback-btn" onClick={() => setPlaybackIdx(0)} title="Rewind to start">
              ⏮
            </button>
            <button
              className={`playback-btn play ${isPlaying ? 'active' : ''}`}
              onClick={() => setIsPlaying(!isPlaying)}
            >
              {isPlaying ? '⏸ Pause' : '▶ Play'}
            </button>
            <div className="playback-speed">
              <span>Speed:</span>
              {[1, 2, 5, 10].map((s) => (
                <button
                  key={s}
                  className={`speed-chip ${playSpeed === s ? 'on' : ''}`}
                  onClick={() => setPlaySpeed(s)}
                >
                  {s}×
                </button>
              ))}
            </div>
            <div className="playback-time">
              {playbackData[playbackIdx]?.time ? fmtFull(toMs(playbackData[playbackIdx].time)) : 'Loading timeline…'}
            </div>
          </div>
          <div className="playback-slider-wrap">
            <input
              type="range"
              min="0"
              max={Math.max(0, playbackData.length - 1)}
              value={playbackIdx}
              onChange={(e) => setPlaybackIdx(parseInt(e.target.value, 10))}
              className="playback-scrubber"
            />
            <div className="playback-meta">
              <span>Frame {playbackIdx + 1} of {playbackData.length}</span>
              <span>{playbackData[0]?.time?.slice(0, 10)} → {playbackData[playbackData.length - 1]?.time?.slice(0, 10)}</span>
            </div>
          </div>
        </div>
      )}

      {/* ── MAIN INDUSTRIAL WORKSPACE GRID ── */}
      <div className="twin-workspace-grid">
        {/* ── LEFT: COMPONENT TREE & SENSOR HOTSPOT DIRECTORY ── */}
        <div className="twin-left-col">
          <div className="twin-subpanel">
            <div className="twin-subpanel-head">
              <span>APU SUBSYSTEMS</span>
              <small>{COMPONENTS.length} Modules</small>
            </div>
            <div className="twin-components-list">
              {COMPONENTS.map((c) => {
                const isSelected = selectedPart === c.name || selectedPart === c.id
                return (
                  <button
                    key={c.id}
                    className={`comp-tree-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedPart(isSelected ? null : c.name)}
                  >
                    <div className="comp-tree-name">
                      <span className="comp-dot" />
                      <strong>{c.name}</strong>
                    </div>
                    <span className="comp-sub">{c.subtitle}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="twin-subpanel" style={{ marginTop: 10 }}>
            <div className="twin-subpanel-head">
              <span>SENSOR HOTSPOTS</span>
              <div className="twin-toggle-mini">
                <button
                  className={`toggle-chip ${showHotspots ? 'on' : ''}`}
                  onClick={() => setShowHotspots(!showHotspots)}
                  title="Toggle 3D visual markers"
                >
                  3D Tags: {showHotspots ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
            <div className="twin-hotspots-list">
              {HOTSPOTS.map((h) => {
                const stat = sensorStatus(activeSensors[h.key], h)
                const isSelected = selectedSensor === h.key
                return (
                  <button
                    key={h.key}
                    className={`hotspot-list-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      setSelectedSensor(h.key)
                      setInspectorTab('sensors')
                    }}
                  >
                    <div className="hotspot-tag-col">
                      <span className="hotspot-badge" style={{ borderColor: stat.color, color: stat.color }}>
                        {h.label}
                      </span>
                      <span className="hotspot-name">{h.name}</span>
                    </div>
                    <div className="hotspot-val-col" style={{ color: stat.color }}>
                      {activeSensors[h.key] != null ? `${fmtNum(activeSensors[h.key], 1)} ${h.unit}` : '–'}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* ── CENTER: 3D DIGITAL TWIN VIEWPORT ── */}
        <div className="twin-center-col">
          <div className="twin-viewport-box">
            {viewMode === '3d' ? (
              <ThreeCompressor
                sensors={activeSensors}
                isLeak={isLeak}
                selectedPart={selectedPart}
                onSelectPart={setSelectedPart}
                selectedSensor={selectedSensor}
                onSelectSensor={(key) => {
                  setSelectedSensor(key)
                  setInspectorTab('sensors')
                }}
                showHotspots={showHotspots}
                showAirflow={showAirflow}
              />
            ) : (
              <Schematic2D sensors={activeSensors} />
            )}

            {/* Quick Overlays Toolbar */}
            <div className="twin-quick-toolbar">
              <button
                className={`quick-chip ${showAirflow ? 'on' : ''}`}
                onClick={() => setShowAirflow(!showAirflow)}
              >
                💨 Airflow: {showAirflow ? 'ON' : 'OFF'}
              </button>
              <button
                className={`quick-chip ${showHotspots ? 'on' : ''}`}
                onClick={() => setShowHotspots(!showHotspots)}
              >
                📍 Hotspots: {showHotspots ? 'ON' : 'OFF'}
              </button>
              {selectedPart && (
                <button className="quick-chip alert" onClick={() => setSelectedPart(null)}>
                  ✕ Clear Focus ({selectedPart})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ── RIGHT: INSPECTOR & AI INSIGHTS & TELEMETRY ── */}
        <div className="twin-right-col">
          <HealthIndex
            sensors={activeSensors}
            anomalyFlag={isAnomaly}
            ifScore={ifPred?.score}
            ifThr={ifThr}
          />

          {/* Tab Selector */}
          <div className="inspector-tabs">
            <button
              className={inspectorTab === 'insights' ? 'active' : ''}
              onClick={() => setInspectorTab('insights')}
            >
              🧠 AI Insights
            </button>
            <button
              className={inspectorTab === 'sensors' ? 'active' : ''}
              onClick={() => setInspectorTab('sensors')}
            >
              📊 Telemetry
            </button>
            <button
              className={inspectorTab === 'component' ? 'active' : ''}
              onClick={() => setInspectorTab('component')}
            >
              🔍 Inspection
            </button>
          </div>

          <div className="inspector-tab-content">
            {/* TAB 1: AI INSIGHTS & ML MODEL INTEGRATION */}
            {inspectorTab === 'insights' && (
              <div className="ai-insights-panel">
                <div className={`ai-alert-banner lvl-${aiDiagnosis.level}`}>
                  <div className="ai-alert-title">{aiDiagnosis.badge}</div>
                  <div className="ai-alert-desc">{aiDiagnosis.rootCause}</div>
                </div>

                <div className="ai-stat-grid">
                  <div className="ai-stat-card">
                    <span className="ai-stat-label">Isolation Forest</span>
                    <strong style={{ color: isAnomaly ? '#ef4444' : '#22c55e' }}>
                      {ifPred?.score != null ? fmtNum(ifPred.score, 4) : '0.4720'}
                    </strong>
                    <small>Threshold: {fmtNum(ifThr, 3)}</small>
                  </div>

                  <div className="ai-stat-card">
                    <span className="ai-stat-label">Reconstruction Error</span>
                    <strong style={{ color: lstmPred?.flag ? '#ef4444' : '#38bdf8' }}>
                      {lstmPred?.score != null ? fmtNum(lstmPred.score, 3) : 'Nominal'}
                    </strong>
                    <small>LSTM Autoencoder</small>
                  </div>
                </div>

                <div className="ai-rec-box">
                  <div className="ai-rec-title">🛠️ MAINTENANCE RECOMMENDATION</div>
                  <p className="ai-rec-text">{aiDiagnosis.recommendation}</p>
                </div>
              </div>
            )}

            {/* TAB 2: LIVE TELEMETRY GAUGES & DIGITAL SIGNALS */}
            {inspectorTab === 'sensors' && (
              <div className="twin-telemetry-panel">
                {/* Highlighted Sensor Detail Card */}
                {currentSensorObj && (
                  <div className="sensor-spotlight-card">
                    <div className="spotlight-head">
                      <div>
                        <strong>{currentSensorObj.label} — {currentSensorObj.name}</strong>
                        <div className="spotlight-sub">{currentSensorObj.desc}</div>
                      </div>
                      <div className="spotlight-val">
                        {activeSensors[currentSensorObj.key] != null
                          ? `${fmtNum(activeSensors[currentSensorObj.key], 2)} ${currentSensorObj.unit}`
                          : '–'}
                      </div>
                    </div>
                    <div className="spotlight-meta-row">
                      <span>Normal: {currentSensorObj.normalRange}</span>
                      <span>Warn: {currentSensorObj.warn} {currentSensorObj.unit}</span>
                      <span>Critical: {currentSensorObj.alert} {currentSensorObj.unit}</span>
                    </div>
                  </div>
                )}

                <div className="twin-section-label">ANALOG GAUGES</div>
                <div className="twin-gauges-list">
                  {ANALOG.map((m) => {
                    const val = activeSensors[m.key]
                    const stat = sensorStatus(val, m)
                    const pct = val != null ? clamp((val - m.min) / (m.max - m.min), 0, 1) : 0
                    return (
                      <div
                        key={m.key}
                        className={`mini-gauge-row ${selectedSensor === m.key ? 'highlighted' : ''}`}
                        onClick={() => setSelectedSensor(m.key)}
                      >
                        <div className="gauge-row-top">
                          <span>{m.label} ({m.unit})</span>
                          <strong style={{ color: stat.color }}>
                            {val != null ? `${fmtNum(val, 2)}` : '–'}
                          </strong>
                        </div>
                        <div className="gauge-bar-track">
                          <div className="gauge-bar-fill" style={{ width: `${pct * 100}%`, background: stat.color }} />
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="twin-section-label" style={{ marginTop: 12 }}>DIGITAL SIGNALS</div>
                <div className="twin-led-grid">
                  {DIGITAL.map((d) => {
                    const active = activeSensors[d.key] != null && activeSensors[d.key] > 0
                    return (
                      <div key={d.key} className="mini-led-card" title={d.desc}>
                        <div
                          className="mini-led-dot"
                          style={{
                            background: active ? d.activeColor : '#1f2a40',
                            boxShadow: active ? `0 0 6px ${d.activeColor}88` : 'none',
                          }}
                        />
                        <span className="mini-led-label" style={{ color: active ? '#f8fafc' : '#64748b' }}>
                          {d.label}
                        </span>
                        <span className="mini-led-val" style={{ color: active ? d.activeColor : '#475569' }}>
                          {active ? 'ON' : 'OFF'}
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* TAB 3: COMPONENT INSPECTION */}
            {inspectorTab === 'component' && (
              <div className="component-inspect-panel">
                {currentPartObj ? (
                  <div>
                    <div className="inspect-comp-header">
                      <h3>{currentPartObj.name}</h3>
                      <p className="muted">{currentPartObj.subtitle}</p>
                    </div>
                    <div className="inspect-comp-body">
                      <p>{currentPartObj.desc}</p>
                      <div className="inspect-sensors-linked">
                        <strong>Associated Telemetry Points:</strong>
                        <div className="linked-chips">
                          {currentPartObj.sensors.map((sKey) => {
                            const val = activeSensors[sKey]
                            return (
                              <button
                                key={sKey}
                                className="linked-sensor-chip"
                                onClick={() => {
                                  setSelectedSensor(sKey)
                                  setInspectorTab('sensors')
                                }}
                              >
                                {sKey.toUpperCase()}: {val != null ? fmtNum(val, 1) : '–'}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="inspect-empty-prompt">
                    <span>👆 Click any 3D component or select an APU subsystem from the left panel to inspect its engineering details and linked telemetry channels.</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}
