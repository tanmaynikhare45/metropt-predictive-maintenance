import { fmtFull, fmtNum, toMs } from '../utils/time'

function Row({ label, value, hint, valueStyle }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value" style={valueStyle}>{value}</span>
      {hint && <span className="stat-hint">{hint}</span>}
    </div>
  )
}

export default function Stats({ latest, config, effectiveRisk }) {
  const p = latest?.predictions || {}
  const s = latest?.sensors || {}
  const win = p.failure_risk?.time || p.iforest?.time
  const risk = effectiveRisk ?? p.failure_risk?.score ?? 0
  const healthPct = Math.max(0, Math.min(100, Math.round((1 - risk) * 100)))

  // Identify fault location based on sensor telemetry
  let faultLocation = 'Pneumatic Delivery (TP2)'
  if (s.motor_current != null && s.motor_current > 18) {
    faultLocation = 'Motor Overload'
  } else if (s.oil_temperature != null && s.oil_temperature > 65) {
    faultLocation = 'Oil Cooling System'
  }

  let stateLabel = 'Normal / Healthy'
  let stateColor = '#22c55e'
  let diagnosis = 'All Subsystems Optimal'
  let diagColor = '#94a3b8'

  if (risk >= 0.65) {
    stateLabel = 'Critical: Active Air Leak'
    stateColor = '#ef4444'
    diagnosis = `Pressure Drop: ${faultLocation}`
    diagColor = '#ef4444'
  } else if (risk >= 0.50) {
    stateLabel = 'Warning: Pressure Drop'
    stateColor = '#f59e0b'
    diagnosis = `Anomalous Trend: ${faultLocation}`
    diagColor = '#f59e0b'
  }

  const healthColor = healthPct > 60 ? '#22c55e' : healthPct > 35 ? '#f59e0b' : '#ef4444'

  return (
    <div className="stats">
      <Row
        label="Equipment Health"
        value={`${healthPct}%`}
        hint={healthPct > 60 ? 'Optimal' : 'Immediate Maintenance Required'}
        valueStyle={{ color: healthColor, fontWeight: '700' }}
      />
      <Row
        label="Operating State"
        value={stateLabel}
        valueStyle={{ color: stateColor, fontWeight: '600' }}
      />
      <Row
        label="Fault Diagnosis"
        value={diagnosis}
        valueStyle={{ color: diagColor, fontWeight: '500' }}
      />
      <Row
        label="Anomaly Score (IForest)"
        value={fmtNum(p.iforest?.score)}
        hint={config?.iforest_threshold != null ? `threshold ${fmtNum(config.iforest_threshold)}` : null}
      />
      <Row label="Newest scored window" value={win ? fmtFull(toMs(win)) : '–'} />
    </div>
  )
}
