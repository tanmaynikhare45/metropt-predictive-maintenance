import { useMemo, useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getPredictions } from '../api'
import usePolling from '../hooks/usePolling'
import { fmtFull, fmtNum, tickFormatterFor, toMs } from '../utils/time'
import Card from './Card'
import { axisProps, COLORS, failureAreas, tooltipProps } from './chartTheme'

const HOURS = [6, 24, 72]

export default function AnomalyChart({ end, refreshMs, config, failures, className }) {
  const [hours, setHours] = useState(24)
  const threshold = config?.iforest_threshold

  const { data, error, loading } = usePolling(() => getPredictions({ model: 'iforest', hours, end }), [hours, end], refreshMs)

  const rows = useMemo(() => {
    if (!data) return []
    return data.map((d) => ({
      t: toMs(d.time),
      score: d.score,
      flag: d.flag,
    }))
  }, [data])

  const flagged = rows.filter((r) => r.flag).length
  const tMin = rows.length ? rows[0].t : null
  const tMax = rows.length ? rows[rows.length - 1].t : null

  const controls = (
    <div className="controls">
      <div className="seg" role="group" aria-label="Hours">
        {HOURS.map((h) => (
          <button key={h} className={h === hours ? 'on' : ''} onClick={() => setHours(h)}>{h} h</button>
        ))}
      </div>
    </div>
  )

  return (
    <Card
      className={className}
      title="Real-Time Anomaly Detection (Isolation Forest)"
      subtitle={
        rows.length
          ? `${flagged} of ${rows.length} 10-min windows above threshold (${fmtNum(threshold)}) · red = documented failures`
          : 'Live Isolation Forest anomaly scores across telemetry windows'
      }
      right={controls}
      loading={loading && !data}
      error={error}
      empty={!loading && rows.length === 0}
      emptyText="No anomaly scores recorded in this time range."
    >
      <div className="chart" style={{ height: 260 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={COLORS.grid} vertical={false} />
            <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={tickFormatterFor((tMax ?? 0) - (tMin ?? 0))} {...axisProps} />
            <YAxis domain={['auto', 'auto']} tickFormatter={(v) => fmtNum(v, 2)} width={48} {...axisProps} />
            <Tooltip {...tooltipProps} labelFormatter={(t) => fmtFull(t)} formatter={(v) => [fmtNum(v, 4), 'anomaly score']} />
            {failureAreas(failures, tMin, tMax)}
            {threshold != null && <ReferenceLine y={threshold} stroke={COLORS.threshold} strokeDasharray="5 4" label={{ value: 'threshold', fill: COLORS.threshold, fontSize: 11, position: 'insideTopRight' }} />}
            <Line type="monotone" dataKey="score" stroke={COLORS.line} dot={false} strokeWidth={1.8} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}
