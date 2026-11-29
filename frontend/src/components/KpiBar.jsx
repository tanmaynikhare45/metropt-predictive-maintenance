import { useMemo } from 'react'
import { fmtNum, fmtFull, toMs } from '../utils/time'
import { computeStatus } from '../utils/status'

export default function KpiBar({ latest, config, alerts, apiOk, effectiveRisk }) {
  const status = computeStatus(latest, apiOk)
  const sensors = latest?.sensors
  const predictions = latest?.predictions
  const ifPred = predictions?.iforest
  const ifThr = config?.iforest_threshold || 0.674

  const isAnomaly = Boolean(ifPred?.flag || (ifPred?.score && ifPred.score > ifThr))
  const healthPct = Math.max(0, Math.min(100, Math.round((1 - (effectiveRisk ?? 0)) * 100)))

  // Connected sensors count (7 analog + 8 digital in MetroPT-3)
  const connectedCount = useMemo(() => {
    if (!sensors) return 0
    let count = 0
    const keys = ['tp2', 'tp3', 'h1', 'dv_pressure', 'reservoirs', 'oil_temperature', 'motor_current',
      'comp', 'dv_eletric', 'towers', 'mpg', 'lps', 'pressure_switch', 'oil_level', 'caudal_impulses']
    keys.forEach((k) => {
      if (sensors[k] != null) count++
    })
    return count
  }, [sensors])

  const alertList = alerts?.data || alerts || []
  const criticalAlertsCount = alertList.filter((a) => a.severity === 'alert').length
  const warningAlertsCount = alertList.filter((a) => a.severity === 'watch').length

  const latestPredictionTime = ifPred?.time || predictions?.failure_risk?.time

  return (
    <div className="kpi-grid span-12">
      {/* 1. Overall System Status */}
      <div className="kpi-card">
        <div className="kpi-head">
          <span className="kpi-title">SYSTEM STATUS</span>
          <span className={`kpi-indicator lvl-${status.level}`} />
        </div>
        <div className="kpi-main">
          <span className="kpi-value" style={{ color: healthPct > 60 ? '#22c55e' : healthPct > 35 ? '#f59e0b' : '#ef4444' }}>
            {healthPct}% Health
          </span>
          <span className="kpi-sub">{status.label} Operation</span>
        </div>
      </div>

      {/* 2. Connected Sensors */}
      <div className="kpi-card">
        <div className="kpi-head">
          <span className="kpi-title">TELEMETRY CHANNELS</span>
          <span className="kpi-badge-green">100% ONLINE</span>
        </div>
        <div className="kpi-main">
          <span className="kpi-value">{connectedCount} / 15</span>
          <span className="kpi-sub">7 Analog · 8 Digital (1 Hz)</span>
        </div>
      </div>

      {/* 3. Active Anomalies */}
      <div className="kpi-card">
        <div className="kpi-head">
          <span className="kpi-title">ISOLATION FOREST</span>
          <span className={isAnomaly ? 'kpi-badge-red' : 'kpi-badge-green'}>
            {isAnomaly ? 'DRIFT FLAGGED' : 'NOMINAL'}
          </span>
        </div>
        <div className="kpi-main">
          <span className="kpi-value" style={{ color: isAnomaly ? '#ef4444' : '#38bdf8' }}>
            {ifPred?.score != null ? fmtNum(ifPred.score, 4) : '–'}
          </span>
          <span className="kpi-sub">Threshold: {fmtNum(ifThr, 3)}</span>
        </div>
      </div>

      {/* 4. Active Alerts */}
      <div className="kpi-card">
        <div className="kpi-head">
          <span className="kpi-title">ACTIVE ALERTS</span>
          <span className="kpi-sub-hint">{alertList.length} Recorded</span>
        </div>
        <div className="kpi-main">
          <span className="kpi-value" style={{ color: criticalAlertsCount > 0 ? '#ef4444' : warningAlertsCount > 0 ? '#f59e0b' : '#22c55e' }}>
            {criticalAlertsCount > 0 ? `${criticalAlertsCount} Critical` : warningAlertsCount > 0 ? `${warningAlertsCount} Warning` : '0 Alarms'}
          </span>
          <span className="kpi-sub">Slack Integration Active</span>
        </div>
      </div>

      {/* 5. Latest Prediction Status */}
      <div className="kpi-card">
        <div className="kpi-head">
          <span className="kpi-title">INFERENCE PIPELINE</span>
          <span className="kpi-badge-cyan">STREAMING</span>
        </div>
        <div className="kpi-main">
          <span className="kpi-value-sm">
            {latestPredictionTime ? fmtFull(toMs(latestPredictionTime)) : 'Awaiting Kafka Batch'}
          </span>
          <span className="kpi-sub">Kafka Consumer · TimescaleDB</span>
        </div>
      </div>
    </div>
  )
}
