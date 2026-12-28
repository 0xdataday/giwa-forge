import { useMemo, useState } from 'react'
import { Rocket, Info } from 'lucide-react'
import { useForge } from '@/state/forge'
import { useTemplate } from '@/hooks/useOnchain'
import { grossToGraduate, simulate } from '@/lib/curveSim'
import { DEFAULT_POLICY } from '@/lib/launchConfig'
import { fmtCompact, fmtPct, fmtPriceNano, fmtToken, fmtWeth } from '@/lib/format'
import { Button, Card, Notice, ProgressBar, Row, SliderField, Stat } from './ui'
import { CurveChart } from './CurveChart'

export function Simulator() {
  const { simPolicy: policy, setSimPolicy, launchWithSettings } = useForge()
  const template = useTemplate()
  const [fraction, setFraction] = useState(350) // of 1000
  const [churn, setChurn] = useState(1)

  const migrationFee = template.data?.snapshot.config.migrationQuoteFeeBps ?? 0
  const gradGross = useMemo(() => {
    try {
      return grossToGraduate(policy)
    } catch {
      return 0n
    }
  }, [policy])
  const gradGrossWeth = Number(gradGross) / 1e18
  const grossBuyWeth = (gradGrossWeth * fraction) / 1000

  const sim = useMemo(
    () => simulate({ policy, grossBuyWeth, churn, migrationQuoteFeeBps: migrationFee }),
    [policy, grossBuyWeth, churn, migrationFee],
  )
  const set = (patch: Partial<typeof policy>) => setSimPolicy({ ...policy, ...patch })
  const yours = sim.creatorFeeRaw + sim.ownerFeeRaw

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,380px)_1fr]">
      <Card title="Curve and fee settings">
        <div className="space-y-5">
          <SliderField
            label="Trading fee (owner fee)"
            value={policy.feeBps}
            min={25}
            max={500}
            step={5}
            display={fmtPct(policy.feeBps)}
            onChange={(feeBps) => set({ feeBps })}
            hint="Charged on every curve trade. The protocol keeps 20% of it."
          />
          <SliderField
            label="Creator share of the rest"
            value={policy.creatorShareBps}
            min={0}
            max={10000}
            step={500}
            display={fmtPct(policy.creatorShareBps)}
            onChange={(creatorShareBps) => set({ creatorShareBps })}
            hint="Split of the non-protocol fee between creator and owner."
          />
          <SliderField
            label="Graduation target"
            value={policy.graduationWeth}
            min={1}
            max={20}
            step={0.5}
            display={`${policy.graduationWeth} WETH`}
            onChange={(graduationWeth) => set({ graduationWeth })}
            hint="Net WETH the curve must collect before it graduates to a pool."
          />
          <SliderField
            label="Tokens sold on the curve"
            value={policy.saleSupplyTokens}
            min={100_000_000}
            max={900_000_000}
            step={50_000_000}
            display={fmtCompact(policy.saleSupplyTokens)}
            onChange={(saleSupplyTokens) => set({ saleSupplyTokens })}
          />
          <SliderField
            label="Starting price"
            value={policy.startPriceNano}
            min={0.5}
            max={6}
            step={0.1}
            display={`${policy.startPriceNano.toFixed(1)} nETH`}
            onChange={(startPriceNano) => set({ startPriceNano })}
            hint="Nano-ETH (1e-9 WETH) per token."
          />
        </div>
        <button
          onClick={() => setSimPolicy(DEFAULT_POLICY)}
          className="mt-4 text-xs text-mist-500 underline-offset-4 hover:text-mist-300 hover:underline"
        >
          Reset to defaults
        </button>
      </Card>

      <div className="space-y-5">
        <Card title="Simulate trading volume">
          <div className="grid gap-5 sm:grid-cols-2">
            <SliderField
              label="Buy volume (WETH)"
              value={fraction}
              min={0}
              max={1000}
              step={5}
              display={`${grossBuyWeth.toFixed(3)} WETH`}
              onChange={setFraction}
              hint={`Graduates at ${gradGrossWeth.toFixed(3)} WETH including fees.`}
            />
            <SliderField
              label="Extra round-trip volume"
              value={churn}
              min={0}
              max={5}
              step={0.25}
              display={`${churn.toFixed(2)}x`}
              onChange={setChurn}
              hint="Sells and re-buys that earn fees without moving the price."
            />
          </div>

          {sim.error ? (
            <div className="mt-5">
              <Notice tone="warn">
                This combination cannot form a curve: {sim.error}. Lower the starting price or the graduation target.
              </Notice>
            </div>
          ) : (
            <>
              <div className="mt-5">
                <CurveChart points={sim.points} progress={sim.progressBps / 10_000} />
              </div>
              <div className="mt-5">
                <div className="mb-2 flex items-baseline justify-between text-sm">
                  <span className="text-mist-300">Graduation progress</span>
                  <span className="tabular font-semibold text-mist-100">
                    {fmtWeth(sim.netReserveRaw, 3)} / {fmtWeth(sim.targetRaw, 3)} WETH ({(sim.progressBps / 100).toFixed(1)}%)
                  </span>
                </div>
                <ProgressBar bps={sim.progressBps} label="Simulated graduation progress" />
                {sim.graduated && (
                  <p className="mt-2 text-xs text-emerald-400">This volume reaches the target. The curve would graduate.</p>
                )}
              </div>
            </>
          )}
        </Card>

        {!sim.error && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat
                label="Price now"
                value={`${fmtPriceNano(sim.currentPrice)} nETH`}
                sub={`${sim.multiple.toFixed(2)}x from start`}
                tone="accent"
              />
              <Stat label="Market cap now" value={`${sim.marketCapNow.toFixed(2)} WETH`} sub={`start ${sim.marketCapStart.toFixed(2)}`} />
              <Stat
                label="Cap at graduation"
                value={`${sim.marketCapGraduation.toFixed(1)} WETH`}
                sub={`${fmtCompact(sim.totalSupplyTokens)} supply`}
              />
              <Stat label="Tokens sold" value={`${sim.tokensSoldPct.toFixed(1)}%`} sub={`${fmtToken(sim.tokensSoldRaw, 0)} tokens`} />
            </div>

            <Card title="Estimated fee earnings">
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-mist-500">You earn (creator + owner)</div>
                  <div className="tabular mt-1 font-display text-3xl font-semibold text-ember-400">
                    {fmtWeth(yours, 5)} <span className="text-base text-mist-500">WETH</span>
                  </div>
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-mist-500">
                    <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    Launching from one wallet makes you both creator and owner, so you collect both shares.
                  </p>
                </div>
                <div className="divide-y divide-white/5">
                  <Row label="Fee volume" value={`${fmtWeth(sim.feeVolumeRaw, 4)} WETH`} />
                  <Row label={`Total fees (${fmtPct(policy.feeBps)})`} value={`${fmtWeth(sim.totalFeeRaw, 5)} WETH`} strong />
                  <Row label="Protocol share" value={`${fmtWeth(sim.protocolFeeRaw, 5)} WETH`} />
                  <Row label="Creator share" value={`${fmtWeth(sim.creatorFeeRaw, 5)} WETH`} />
                  <Row label="Owner share" value={`${fmtWeth(sim.ownerFeeRaw, 5)} WETH`} />
                </div>
              </div>
              <p className="mt-4 text-xs text-mist-500">
                Projection from the SDK curve and fee math. Real earnings depend on actual trades.
              </p>
            </Card>

            <div className="flex flex-col items-stretch justify-between gap-3 rounded-3xl border border-ember-500/30 bg-ember-500/10 p-5 sm:flex-row sm:items-center">
              <div>
                <div className="font-display text-lg font-semibold">Happy with this curve?</div>
                <div className="text-sm text-mist-300">The launch form opens with every setting above pre-filled.</div>
              </div>
              <Button onClick={() => launchWithSettings(policy)}>
                <Rocket className="size-4" aria-hidden />
                Launch with these settings
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
