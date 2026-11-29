/**
 * Overall status from the newest stored scores.
 *   alert   : the failure-risk model AND an anomaly model flag the newest window
 *   watch   : exactly one of them flags it
 *   healthy : nothing flagged
 * The flags come from the API (score above the model's threshold). Sustained-alert logic
 * (3 windows in a row) is applied when alerts are created in Phase 6.
 */
export function computeStatus(latest, apiOk) {
  if (!apiOk) return { level: 'offline', label: 'Offline' }
  const preds = latest?.predictions
  if (!preds || Object.keys(preds).length === 0) return { level: 'unknown', label: 'No scores yet' }

  const currentWindowTime = preds.iforest?.time || preds.failure_risk?.time
  const isCurrent = (t) => {
    if (!t || !currentWindowTime) return true
    return Math.abs(new Date(t).getTime() - new Date(currentWindowTime).getTime()) <= 15 * 60 * 1000
  }

  const riskFlag = isCurrent(preds.failure_risk?.time) && Boolean(preds.failure_risk?.flag)
  const ifFlag = isCurrent(preds.iforest?.time) && Boolean(preds.iforest?.flag)
  const lstmFlag = isCurrent(preds.lstm_ae?.time) && Boolean(preds.lstm_ae?.flag)
  const anomalyFlag = Boolean(ifFlag || lstmFlag)

  if (riskFlag && anomalyFlag) return { level: 'alert', label: 'Alert' }
  if (riskFlag || anomalyFlag) return { level: 'watch', label: 'Watch' }
  return { level: 'healthy', label: 'Healthy' }
}

// colour band of the gauge: green below half the threshold, amber up to it, red above it
export function riskLevel(value, threshold) {
  if (value == null) return 'unknown'
  if (value > threshold) return 'alert'
  if (value > threshold / 2) return 'watch'
  return 'healthy'
}

/**
 * Composite equipment failure risk:
 * Combines predictive lead-time failure risk (pre-failure warning)
 * with real-time anomaly severity (active ongoing failure detection).
 */
export function computeEffectiveRisk(latest, config) {
  const preds = latest?.predictions
  if (!preds || Object.keys(preds).length === 0) return null

  const rawRisk = preds.failure_risk?.score ?? null
  const currentWindowTime = preds.iforest?.time || preds.failure_risk?.time

  // Ignore predictions that belong to stale/previous intervals (e.g. older than 15 mins)
  const isCurrent = (predTime) => {
    if (!predTime || !currentWindowTime) return true
    return Math.abs(new Date(predTime).getTime() - new Date(currentWindowTime).getTime()) <= 15 * 60 * 1000
  }

  const ifValid = isCurrent(preds.iforest?.time)
  const ifFlag = ifValid && Boolean(preds.iforest?.flag)
  const ifScore = ifValid ? preds.iforest?.score : null
  const ifThr = config?.iforest_threshold

  const lstmValid = isCurrent(preds.lstm_ae?.time)
  const lstmFlag = lstmValid && Boolean(preds.lstm_ae?.flag)
  const lstmScore = lstmValid ? preds.lstm_ae?.score : null
  const lstmThr = config?.lstm_threshold

  // If the predictive failure risk model has already flagged or is high, respect its score
  if (rawRisk != null && rawRisk >= (config?.failure_threshold ?? 0.5)) {
    return rawRisk
  }

  // Active anomaly detection: gradually scales risk as the anomaly score increases above threshold
  let anomalyRisk = 0

  if (lstmFlag && lstmScore != null && lstmThr && lstmScore > lstmThr) {
    // Scales smoothly from 0.50 (at threshold) up to 1.0 (at critical level)
    const progress = Math.min(1.0, Math.max(0.0, (lstmScore - lstmThr) / (lstmThr * 1.5)))
    const lstmSeverity = 0.50 + 0.50 * progress
    anomalyRisk = Math.max(anomalyRisk, lstmSeverity)
  }

  if (ifFlag && ifScore != null && ifThr && ifScore > ifThr) {
    // Isolation Forest typical alert range is ~0.674 to ~0.710 (span of ~0.035)
    // Scales smoothly from 0.50 (at threshold) up to 1.0 (at peak breakdown)
    const progress = Math.min(1.0, Math.max(0.0, (ifScore - ifThr) / 0.035))
    const ifSeverity = 0.50 + 0.50 * progress
    anomalyRisk = Math.max(anomalyRisk, ifSeverity)
  }

  if (anomalyRisk === 0) {
    return rawRisk
  }

  return Math.min(1.0, Math.max(rawRisk ?? 0, anomalyRisk))
}
