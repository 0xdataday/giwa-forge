import { useId } from 'react'
import type { SimPoint } from '@/lib/curveSim'
import { fmtPriceNano } from '@/lib/format'

const W = 640
const H = 240
const PAD = { l: 52, r: 16, t: 16, b: 30 }

/** Price (nano-ETH per token) against graduation progress. Marker shows the simulated position. */
export function CurveChart({ points, progress }: { points: SimPoint[]; progress: number }) {
  const gradId = useId()
  if (points.length < 2) return <div className="grid h-60 place-items-center text-sm text-mist-500">No curve</div>

  const maxP = Math.max(...points.map((p) => p.price))
  const minP = Math.min(...points.map((p) => p.price))
  const x = (v: number) => PAD.l + v * (W - PAD.l - PAD.r)
  const y = (p: number) => PAD.t + (1 - (p - minP) / Math.max(maxP - minP, 1e-12)) * (H - PAD.t - PAD.b)

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.x).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ')
  const area = `${line} L${x(1)},${H - PAD.b} L${x(0)},${H - PAD.b} Z`

  const clamped = Math.min(1, Math.max(0, progress))
  const idx = Math.min(points.length - 1, Math.round(clamped * (points.length - 1)))
  const current = points[idx]
  const reached = points.slice(0, idx + 1)
  const reachedLine = reached.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.x).toFixed(1)},${y(p.price).toFixed(1)}`).join(' ')

  const yTicks = [minP, (minP + maxP) / 2, maxP]
  const xTicks = [0, 0.25, 0.5, 0.75, 1]

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Bonding curve price versus graduation progress">
      <defs>
        <linearGradient id={gradId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#FF8A3D" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#FF8A3D" stopOpacity="0" />
        </linearGradient>
      </defs>
      {yTicks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#232D4B" strokeDasharray="3 5" />
          <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#7C87A8" className="tabular">
            {fmtPriceNano(t)}
          </text>
        </g>
      ))}
      {xTicks.map((t) => (
        <text key={t} x={x(t)} y={H - 8} textAnchor="middle" fontSize="10" fill="#7C87A8" className="tabular">
          {Math.round(t * 100)}%
        </text>
      ))}
      <path d={area} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke="#4B5575" strokeWidth="2" />
      <path d={reachedLine} fill="none" stroke="#FF8A3D" strokeWidth="3" strokeLinecap="round" />
      <line x1={x(current.x)} x2={x(current.x)} y1={PAD.t} y2={H - PAD.b} stroke="#FF8A3D" strokeOpacity="0.4" strokeDasharray="4 4" />
      <circle cx={x(current.x)} cy={y(current.price)} r="6" fill="#fff" stroke="#FF8A3D" strokeWidth="3" />
      <text x={PAD.l} y={12} fontSize="10" fill="#7C87A8">
        nano-ETH per token
      </text>
    </svg>
  )
}
