import { computeStatus, computeEffectiveRisk } from './status'

const preds = (risk, iforest, lstm) => ({
  predictions: {
    failure_risk: { flag: risk },
    iforest: { flag: iforest },
    ...(lstm === undefined ? {} : { lstm_ae: { flag: lstm } }),
  },
})

describe('computeStatus', () => {
  it('is offline when the API is down', () => {
    expect(computeStatus(preds(true, true), false).level).toBe('offline')
  })
  it('has no scores before the first prediction', () => {
    expect(computeStatus(null, true).level).toBe('unknown')
    expect(computeStatus({ predictions: {} }, true).level).toBe('unknown')
  })
  it('is healthy when nothing is flagged', () => {
    expect(computeStatus(preds(false, false), true).level).toBe('healthy')
  })
  it('is watch when exactly one kind of model flags', () => {
    expect(computeStatus(preds(true, false), true).level).toBe('watch')
    expect(computeStatus(preds(false, true), true).level).toBe('watch')
    expect(computeStatus(preds(false, false, true), true).level).toBe('watch')
  })
  it('is alert when risk and anomaly both flag', () => {
    expect(computeStatus(preds(true, true), true).level).toBe('alert')
    expect(computeStatus(preds(true, false, true), true).level).toBe('alert')
  })
})

describe('computeEffectiveRisk', () => {
  const cfg = { failure_threshold: 0.5, iforest_threshold: 0.674, lstm_threshold: 4.0 }

  it('returns null when no predictions are available', () => {
    expect(computeEffectiveRisk(null, cfg)).toBeNull()
    expect(computeEffectiveRisk({ predictions: {} }, cfg)).toBeNull()
  })

  it('uses base failure risk score when normal', () => {
    const data = {
      predictions: {
        failure_risk: { score: 0.15, flag: false },
        iforest: { score: 0.45, flag: false },
        lstm_ae: { score: 1.2, flag: false },
      },
    }
    expect(computeEffectiveRisk(data, cfg)).toBe(0.15)
  })

  it('does not elevate risk when anomaly models have not crossed threshold', () => {
    const now = '2020-05-29T18:40:00Z'
    const data = {
      predictions: {
        failure_risk: { time: now, score: 0.274, flag: false },
        iforest: { time: now, score: 0.416, flag: false },
        // Stale LSTM score from 2 days ago
        lstm_ae: { time: '2020-05-28T00:30:00Z', score: 13.0587, flag: true },
      },
    }
    expect(computeEffectiveRisk(data, cfg)).toBe(0.274)
  })

  it('increases risk gradually as anomaly score rises above threshold', () => {
    const now = '2020-05-30T01:00:00Z'
    // Score slightly above threshold (0.680 > 0.674)
    const mild = {
      predictions: {
        failure_risk: { time: now, score: 0.0, flag: false },
        iforest: { time: now, score: 0.680, flag: true },
      },
    }
    const mildRisk = computeEffectiveRisk(mild, cfg)
    expect(mildRisk).toBeGreaterThan(0.50)
    expect(mildRisk).toBeLessThan(0.70)

    // Score significantly above threshold (0.710 > 0.674)
    const severe = {
      predictions: {
        failure_risk: { time: now, score: 0.0, flag: false },
        iforest: { time: now, score: 0.710, flag: true },
      },
    }
    expect(computeEffectiveRisk(severe, cfg)).toBe(1.0)
  })

  it('elevates risk to 1.0 (100%) when severe active anomaly occurs even if failure risk is 0', () => {
    const now = '2020-05-30T01:00:00Z'
    const data = {
      predictions: {
        failure_risk: { time: now, score: 0.0, flag: false },
        iforest: { time: now, score: 0.71, flag: true },
        lstm_ae: { time: now, score: 13.0, flag: true },
      },
    }
    expect(computeEffectiveRisk(data, cfg)).toBe(1.0)
  })
})
