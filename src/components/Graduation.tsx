import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSendTransaction } from 'wagmi'
import { formatEther } from 'viem'
import { CheckCircle2, ExternalLink, GraduationCap } from 'lucide-react'
import { toast } from 'sonner'
import { parseAmmoraV4MigratedReceipt } from '@ammora-protocol/sdk'
import { useForge } from '@/state/forge'
import { useCurve, useNetworkGuard } from '@/hooks/useOnchain'
import { GIWA_CHAIN_ID, explorerAddress, explorerTx, publicClient } from '@/lib/ammora'
import { getPool, planGraduate, type LoadedCurve } from '@/lib/trading'
import { fmtWeth, parseOnchainError, shortAddress } from '@/lib/format'
import { Button, Card, Notice, ProgressBar, Row, Stat } from './ui'

export function Graduation() {
  const { curveAddress, launches, setCurveAddress, setTab } = useForge()
  const curve = useCurve(curveAddress)

  if (!curveAddress) {
    return (
      <Card className="mx-auto max-w-xl">
        <div className="py-6 text-center">
          <GraduationCap className="mx-auto size-8 text-ember-400" aria-hidden />
          <p className="mt-3 text-sm text-mist-300">Pick a curve to see its pool status and graduation progress.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {launches.map((l) => (
              <Button key={l.curve} variant="ghost" onClick={() => setCurveAddress(l.curve)}>
                {l.symbol}
              </Button>
            ))}
            <Button variant="quiet" onClick={() => setTab('trade')}>
              Enter a curve address
            </Button>
          </div>
        </div>
      </Card>
    )
  }
  if (curve.isError) {
    return (
      <Card className="mx-auto max-w-xl">
        <Notice tone="error">{parseOnchainError(curve.error)}</Notice>
      </Card>
    )
  }
  if (!curve.data) return <Card className="mx-auto max-w-xl"><p className="text-sm text-mist-500">Loading curve state...</p></Card>
  return <GraduationPanel loaded={curve.data} />
}

function GraduationPanel({ loaded }: { loaded: LoadedCurve }) {
  const { openTrade } = useForge()
  const guard = useNetworkGuard()
  const qc = useQueryClient()
  const { sendTransactionAsync } = useSendTransaction()
  const pool = getPool(loaded)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [graduatedHash, setGraduatedHash] = useState<`0x${string}` | null>(null)
  const [newPool, setNewPool] = useState<string | null>(null)

  const onGraduate = async () => {
    if (!guard.ready || !guard.address) return
    setBusy(true)
    setError(null)
    try {
      const plan = await planGraduate(loaded)
      // Simulate against the node before the wallet is asked to sign.
      await publicClient.call({ account: guard.address, to: plan.to, data: plan.data, value: plan.value })
      const hash = await sendTransactionAsync({ to: plan.to, data: plan.data, value: plan.value, chainId: GIWA_CHAIN_ID })
      const receipt = await publicClient.waitForTransactionReceipt({ hash })
      if (receipt.status !== 'success') throw new Error('Graduation transaction reverted.')
      const migrated = parseAmmoraV4MigratedReceipt(receipt, loaded.curve)
      setGraduatedHash(hash)
      setNewPool(migrated.canonicalPool)
      toast.success('Graduated to a liquidity pool')
      await qc.invalidateQueries({ queryKey: ['curve'] })
    } catch (e) {
      const msg = parseOnchainError(e)
      if (msg.startsWith('Request cancelled')) toast.message(msg)
      else setError(msg)
    } finally {
      setBusy(false)
    }
  }

  const poolAddress = pool.pool ?? newPool
  const gradStatusTone = pool.graduated ? 'good' : pool.readyToGraduate ? 'accent' : 'default'

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_minmax(0,420px)]">
      <Card title={`${loaded.token.symbol} graduation`}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Stat label="Status" value={pool.statusLabel} tone={gradStatusTone} />
          <Stat label="Reserve" value={`${fmtWeth(pool.currentReserve, 4)} WETH`} sub={`of ${fmtWeth(pool.targetReserve, 3)}`} />
          <Stat label="Progress" value={`${(pool.progressBps / 100).toFixed(1)}%`} />
        </div>
        <div className="mt-6">
          <ProgressBar bps={pool.graduated ? 10_000 : pool.progressBps} label="Progress toward graduation" />
          <div className="mt-2 flex justify-between text-xs text-mist-500">
            <span>Curve opens</span>
            <span>Graduates at {fmtWeth(pool.targetReserve, 3)} WETH net</span>
          </div>
        </div>

        <div className="mt-6 divide-y divide-white/5">
          <Row label="Token" value={`${loaded.token.name} (${loaded.token.symbol})`} />
          <Row label="Curve" value={<ExplorerLink address={loaded.curve} />} />
          <Row label="Pool" value={poolAddress ? <ExplorerLink address={poolAddress} /> : 'Created at graduation'} strong />
          {!pool.graduated && pool.grossToTarget > 0n && (
            <Row label="WETH to reach target (incl. fees)" value={`${fmtWeth(pool.grossToTarget, 5)} WETH`} />
          )}
        </div>
      </Card>

      <div className="space-y-5">
        <Card title="Graduate">
          {pool.graduated ? (
            <div className="space-y-3">
              <Notice tone="good">
                <span className="flex items-center gap-2"><CheckCircle2 className="size-4" aria-hidden /> This token has graduated.</span>
              </Notice>
              {poolAddress && (
                <p className="text-sm text-mist-300">
                  Liquidity now lives in pool <span className="tabular text-mist-100">{shortAddress(poolAddress)}</span>. Curve trading is closed.
                </p>
              )}
              {graduatedHash && (
                <a className="inline-flex items-center gap-1 text-sm text-mist-300 underline" href={explorerTx(graduatedHash)} target="_blank" rel="noopener noreferrer">
                  Graduation transaction <ExternalLink className="size-3" aria-hidden />
                </a>
              )}
            </div>
          ) : pool.readyToGraduate ? (
            <div className="space-y-4">
              <Notice tone="good">The curve reached its target. Anyone can now move its liquidity into a pool.</Notice>
              {!guard.isConnected ? (
                <Notice>Connect your wallet to graduate.</Notice>
              ) : guard.wrongNetwork ? (
                <Button className="w-full" onClick={() => void guard.switchToGiwa()} loading={guard.switching}>Switch to GIWA Sepolia</Button>
              ) : (
                <Button className="w-full" onClick={() => void onGraduate()} loading={busy}>
                  <GraduationCap className="size-4" aria-hidden />
                  Graduate now
                </Button>
              )}
              {error && <Notice tone="error">{error}</Notice>}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-mist-300">
                Graduation unlocks when the curve holds {fmtWeth(pool.targetReserve, 3)} WETH in net reserves.{' '}
                {pool.grossToTarget > 0n && <>About <span className="tabular text-mist-100">{fmtWeth(pool.grossToTarget, 4)} WETH</span> of buying remains.</>}
              </p>
              <Button
                variant="ghost"
                className="w-full"
                disabled={pool.status !== 1 || pool.grossToTarget === 0n}
                onClick={() => openTrade(loaded.curve, formatEther(pool.grossToTarget))}
              >
                Prefill the final buy in Trade
              </Button>
              <Button className="w-full" disabled>
                Graduate (not eligible yet)
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

function ExplorerLink({ address }: { address: string }) {
  return (
    <a className="inline-flex items-center gap-1 hover:text-mist-100" href={explorerAddress(address)} target="_blank" rel="noopener noreferrer">
      {shortAddress(address)}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  )
}
