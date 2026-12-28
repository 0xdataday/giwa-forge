import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSendTransaction, useWriteContract } from 'wagmi'
import { erc20Abi, formatUnits, parseUnits } from 'viem'
import { CheckCircle2, ExternalLink, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { parseAmmoraV4SwapReceipt } from '@ammora-protocol/sdk'
import { useForge } from '@/state/forge'
import { useCurve, useNetworkGuard } from '@/hooks/useOnchain'
import { GIWA_CHAIN_ID, WETH, explorerTx, publicClient } from '@/lib/ammora'
import { quoteBuy, quoteSell, previewTransaction, wrapEthRequest, getFeeBreakdown, CURVE_STATUS, type LoadedCurve, type Side, type TradeQuote, type TxPreview } from '@/lib/trading'
import { fmtPct, fmtToken, fmtWeth, parseOnchainError, shortAddress } from '@/lib/format'
import { Button, Card, Field, Notice, ProgressBar, Row, inputClass } from './ui'

const SLIPPAGE = [50, 100, 300, 500] as const

export function Trade() {
  const { curveAddress, setCurveAddress, launches, tradePrefill } = useForge()
  const [edited, setEdited] = useState<string | null>(null)
  const input = edited ?? curveAddress
  const curve = useCurve(curveAddress)

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_1fr]">
      <div className="space-y-5">
        <Card title="Pick a launch curve">
          <Field label="Curve address">
            <div className="flex gap-2">
              <input className={inputClass} value={input} onChange={(e) => setEdited(e.target.value.trim())} placeholder="0x..." spellCheck={false} />
              <Button variant="ghost" onClick={() => {
                  setCurveAddress(input)
                  setEdited(null)
                }}>
                Load
              </Button>
            </div>
          </Field>
          {launches.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-mist-500">Your launches</div>
              <div className="flex flex-wrap gap-2">
                {launches.map((l) => (
                  <button
                    key={l.curve}
                    onClick={() => setCurveAddress(l.curve)}
                    className="min-h-9 rounded-xl border border-white/10 bg-ink-800/70 px-3 text-xs font-semibold text-mist-300 hover:border-ember-500/50"
                  >
                    {l.symbol}
                  </button>
                ))}
              </div>
            </div>
          )}
          {curve.isFetching && !curve.data && <p className="mt-4 text-sm text-mist-500">Verifying curve against the reviewed factory...</p>}
          {curve.isError && <div className="mt-4"><Notice tone="error">{parseOnchainError(curve.error)}</Notice></div>}
        </Card>
        {curve.data && <CurveSummary loaded={curve.data} />}
      </div>

      <div>
        {!curve.data ? (
          <Card>
            <p className="py-10 text-center text-sm text-mist-500">
              Paste a curve address, or launch a token first. Every curve is checked against the reviewed Ammora V4 factory before you can trade.
            </p>
          </Card>
        ) : (
          <TradePanel key={curve.data.curve} loaded={curve.data} prefill={tradePrefill} />
        )}
      </div>
    </div>
  )
}

function CurveSummary({ loaded }: { loaded: LoadedCurve }) {
  const { state, token, progress } = loaded
  return (
    <Card title={`${token.symbol} curve`}>
      <div className="divide-y divide-white/5">
        <Row label="Token" value={`${token.name} (${token.symbol})`} />
        <Row label="Status" value={CURVE_STATUS[state.status] ?? state.status} strong />
        <Row label="Trading fee" value={fmtPct(loaded.feeBps)} />
        <Row label="WETH reserve" value={`${fmtWeth(progress.current, 4)} / ${fmtWeth(progress.target, 3)}`} />
        <Row label="Curve" value={shortAddress(loaded.curve)} />
      </div>
      <div className="mt-4">
        <ProgressBar bps={progress.progressBps} label="Graduation progress" />
        <div className="tabular mt-1 text-right text-xs text-mist-500">{(progress.progressBps / 100).toFixed(1)}% to graduation</div>
      </div>
    </Card>
  )
}

type StepKey = 'wrap' | 'approve' | 'swap'

function TradePanel({ loaded, prefill }: { loaded: LoadedCurve; prefill: string }) {
  const guard = useNetworkGuard()
  const qc = useQueryClient()
  const { writeContractAsync } = useWriteContract()
  const { sendTransactionAsync } = useSendTransaction()

  const [side, setSide] = useState<Side>('buy')
  const [amount, setAmount] = useState(prefill)
  const [slippage, setSlippage] = useState<number>(100)
  const [running, setRunning] = useState<StepKey | null>(null)
  const [done, setDone] = useState<StepKey[]>([])
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ hash: `0x${string}`; consumed?: bigint; left?: bigint } | null>(null)

  const inDecimals = side === 'buy' ? loaded.quote.decimals : loaded.token.decimals
  const amountRaw = useMemo(() => {
    try {
      return amount && Number(amount) > 0 ? parseUnits(amount, inDecimals) : 0n
    } catch {
      return 0n
    }
  }, [amount, inDecimals])

  const quoteQ = useQuery({
    queryKey: ['quote', loaded.curve, side, amountRaw.toString(), loaded.block.toString()],
    queryFn: () => (side === 'buy' ? quoteBuy(loaded, amountRaw) : quoteSell(loaded, amountRaw)),
    enabled: amountRaw > 0n && loaded.state.status === 1,
    retry: false,
  })

  const previewQ = useQuery({
    queryKey: ['preview', loaded.curve, side, amountRaw.toString(), slippage, guard.address, loaded.block.toString(), done.length],
    queryFn: () => previewTransaction(loaded, quoteQ.data!, guard.address!, slippage),
    enabled: !!quoteQ.data && !!guard.address,
    retry: false,
  })

  const trade = quoteQ.data
  const preview = previewQ.data
  const busy = running !== null

  const waitFor = async (hash: `0x${string}`) => {
    const r = await publicClient.waitForTransactionReceipt({ hash })
    if (r.status !== 'success') throw new Error('Transaction reverted.')
    return r
  }

  const execute = async (p: TxPreview) => {
    if (!guard.ready || !guard.address) return
    setError(null)
    setResult(null)
    setDone([])
    try {
      // Re-check the allowance and balance at execution time, not just at preview time.
      if (p.wethShortfall > 0n) {
        setRunning('wrap')
        const hash = await writeContractAsync({ ...wrapEthRequest(p.wethShortfall), chainId: GIWA_CHAIN_ID })
        await waitFor(hash)
        setDone((d) => [...d, 'wrap'])
      }
      if (p.allowance < p.approval.amount) {
        setRunning('approve')
        const hash = await writeContractAsync({
          address: p.approval.token,
          abi: erc20Abi,
          functionName: 'approve',
          args: [p.approval.spender, p.approval.amount],
          chainId: GIWA_CHAIN_ID,
        })
        await waitFor(hash)
        setDone((d) => [...d, 'approve'])
      }
      setRunning('swap')
      await publicClient.call({ account: guard.address, to: p.tx.to, data: p.tx.data, value: p.tx.value })
      const hash = await sendTransactionAsync({ to: p.tx.to, data: p.tx.data, value: p.tx.value, chainId: GIWA_CHAIN_ID })
      const receipt = await waitFor(hash)
      let consumed: bigint | undefined
      let left: bigint | undefined
      try {
        const parsed = parseAmmoraV4SwapReceipt(receipt, loaded.curve, {
          trader: guard.address,
          recipient: guard.address,
          baseForQuote: p.trade.side === 'sell',
          requestedAmountIn: p.trade.amountIn,
          minimumAmountOut: p.minimumAmountOut,
        })
        consumed = parsed.consumedAmountIn
        left = parsed.amountLeft
      } catch {
        /* receipt confirmed; detailed decode is optional */
      }
      setResult({ hash, consumed, left })
      setDone((d) => [...d, 'swap'])
      toast.success(p.trade.side === 'buy' ? 'Buy confirmed' : 'Sell confirmed')
      setAmount('')
      await qc.invalidateQueries({ queryKey: ['curve'] })
    } catch (e) {
      const msg = parseOnchainError(e)
      if (msg.startsWith('Request cancelled')) toast.message(msg)
      else setError(msg)
    } finally {
      setRunning(null)
    }
  }

  const inactive = loaded.state.status !== 1
  const tokenIn = side === 'buy' ? loaded.quote : loaded.token

  return (
    <Card title="Trade">
      <div role="tablist" aria-label="Trade side" className="mb-5 grid grid-cols-2 gap-1 rounded-2xl bg-ink-800/80 p-1">
        {(['buy', 'sell'] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={side === s}
            onClick={() => {
              setSide(s)
              setAmount('')
              setResult(null)
            }}
            className={`min-h-11 rounded-xl text-sm font-semibold capitalize transition ${
              side === s ? (s === 'buy' ? 'bg-emerald-500 text-ink-950' : 'bg-red-500 text-white') : 'text-mist-300'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {inactive && (
        <div className="mb-4">
          <Notice tone="warn">
            This curve is {CURVE_STATUS[loaded.state.status]?.toLowerCase() ?? 'not active'}. Curve trading is only open while it is active.
          </Notice>
        </div>
      )}

      <Field
        label={`You pay (${tokenIn.symbol})`}
        hint={preview ? `Balance ${side === 'buy' ? fmtWeth(preview.balance, 4) : fmtToken(preview.balance, 2)} ${tokenIn.symbol}` : undefined}
      >
        <input
          className={`${inputClass} text-lg`}
          inputMode="decimal"
          placeholder="0.0"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))}
          disabled={inactive}
        />
      </Field>
      {side === 'buy' && (
        <div className="mt-2 flex flex-wrap gap-2">
          {['0.01', '0.05', '0.1', '0.5'].map((v) => (
            <button key={v} onClick={() => setAmount(v)} className="min-h-9 rounded-xl border border-white/10 px-3 text-xs font-semibold text-mist-300 hover:border-ember-500/50">
              {v} WETH
            </button>
          ))}
        </div>
      )}

      <div className="mt-5">
        <div className="mb-1.5 text-xs font-medium uppercase tracking-[0.08em] text-mist-500">Slippage tolerance</div>
        <div className="flex gap-2">
          {SLIPPAGE.map((s) => (
            <button
              key={s}
              onClick={() => setSlippage(s)}
              aria-pressed={slippage === s}
              className={`min-h-9 flex-1 rounded-xl border text-xs font-semibold ${slippage === s ? 'border-ember-500 bg-ember-500/15 text-ember-300' : 'border-white/10 text-mist-300'}`}
            >
              {fmtPct(s)}
            </button>
          ))}
        </div>
      </div>

      {quoteQ.isError && <div className="mt-5"><Notice tone="warn">{parseOnchainError(quoteQ.error)}</Notice></div>}
      {quoteQ.isFetching && !trade && amountRaw > 0n && <p className="mt-5 text-sm text-mist-500">Fetching quote...</p>}

      {trade && (
        <PreviewCard loaded={loaded} trade={trade} preview={preview} loading={previewQ.isFetching} previewError={previewQ.isError ? parseOnchainError(previewQ.error) : null} slippage={slippage} running={running} done={done} />
      )}

      {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
      {result && (
        <div className="mt-4">
          <Notice tone="good">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="size-4" aria-hidden /> Trade confirmed.
              <a className="inline-flex items-center gap-1 underline" href={explorerTx(result.hash)} target="_blank" rel="noopener noreferrer">
                View <ExternalLink className="size-3" aria-hidden />
              </a>
            </span>
            {result.consumed !== undefined && (
              <span className="tabular mt-1 block text-xs">
                Spent {side === 'buy' ? fmtWeth(result.consumed, 6) : fmtToken(result.consumed, 2)} {tokenIn.symbol}
                {result.left && result.left > 0n ? `, returned ${side === 'buy' ? fmtWeth(result.left, 6) : fmtToken(result.left, 2)}` : ''}.
              </span>
            )}
          </Notice>
        </div>
      )}

      <div className="mt-5">
        {!guard.isConnected ? (
          <Notice>Connect your wallet to trade.</Notice>
        ) : guard.wrongNetwork ? (
          <Button className="w-full" onClick={() => void guard.switchToGiwa()} loading={guard.switching}>
            Switch to GIWA Sepolia
          </Button>
        ) : (
          <Button className="w-full" disabled={!preview || inactive || busy} loading={busy} onClick={() => preview && void execute(preview)}>
            {busy
              ? running === 'wrap'
                ? 'Wrapping ETH...'
                : running === 'approve'
                  ? 'Approving...'
                  : 'Confirm in wallet...'
              : preview
                ? `Confirm ${side} in wallet`
                : 'Enter an amount'}
          </Button>
        )}
      </div>
    </Card>
  )
}

function PreviewCard({
  loaded,
  trade,
  preview,
  loading,
  previewError,
  slippage,
  running,
  done,
}: {
  loaded: LoadedCurve
  trade: TradeQuote
  preview: TxPreview | undefined
  loading: boolean
  previewError: string | null
  slippage: number
  running: StepKey | null
  done: StepKey[]
}) {
  const buy = trade.side === 'buy'
  const fmtIn = (v: bigint) => (buy ? fmtWeth(v, 6) : fmtToken(v, 2))
  const fmtOut = (v: bigint) => (buy ? fmtToken(v, 2) : fmtWeth(v, 6))
  const fee = preview?.fee ?? getFeeBreakdown(loaded, trade.quote.fee)
  const feeUnit = loaded.collectFeeMode === 0 ? loaded.quote.symbol : 'fee units'
  const fmtFee = (v: bigint) => (loaded.collectFeeMode === 0 ? fmtWeth(v, 6) : v.toString())

  const steps: { key: StepKey; label: string }[] = []
  if (preview && preview.wethShortfall > 0n) steps.push({ key: 'wrap', label: `Wrap ${fmtWeth(preview.wethShortfall, 6)} ETH into WETH` })
  if (preview && preview.allowance < preview.approval.amount) steps.push({ key: 'approve', label: `Approve ${fmtIn(preview.approval.amount)} ${trade.tokenIn.symbol} for the curve` })
  steps.push({ key: 'swap', label: `${buy ? 'Buy' : 'Sell'} on the curve` })

  return (
    <div className="mt-5 rounded-2xl border border-ember-500/25 bg-ink-800/60 p-4">
      <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-ember-400">
        <ShieldCheck className="size-4" aria-hidden /> Transaction preview. Nothing is signed yet.
      </div>
      <div className="divide-y divide-white/5">
        <Row label="You pay" value={`${fmtIn(trade.amountIn)} ${trade.tokenIn.symbol}`} />
        <Row label="Expected output" value={`${fmtOut(trade.quote.amountOut)} ${trade.tokenOut.symbol}`} strong />
        <Row
          label={`Minimum received (${fmtPct(slippage)} slippage)`}
          value={preview ? `${fmtOut(preview.minimumAmountOut)} ${trade.tokenOut.symbol}` : loading ? 'Calculating...' : 'Connect wallet'}
          strong
        />
        {trade.fill.refundableAmountIn > 0n && (
          <Row label="Unused input returned to you" value={`${fmtIn(trade.fill.refundableAmountIn)} ${trade.tokenIn.symbol}`} />
        )}
        <Row label={`Curve fee (${fmtPct(loaded.feeBps)})`} value={`${fmtFee(fee.total)} ${feeUnit}`} />
        <Row label="  Protocol" value={`${fmtFee(fee.protocol)} ${feeUnit}`} />
        <Row label="  Creator" value={`${fmtFee(fee.creator)} ${feeUnit}`} />
        <Row label="  Owner" value={`${fmtFee(fee.owner)} ${feeUnit}`} />
      </div>

      {trade.fill.kind === 'graduation-boundary' && (
        <div className="mt-3">
          <Notice tone="good">This buy reaches the end of the curve and fills partially. The rest is returned, then the curve can graduate.</Notice>
        </div>
      )}
      {previewError && <div className="mt-3"><Notice tone="error">{previewError}</Notice></div>}

      {preview && (
        <div className="mt-4">
          <div className="mb-2 text-xs font-medium uppercase tracking-[0.08em] text-mist-500">Wallet steps</div>
          <ol className="space-y-1.5">
            {steps.map((s, i) => (
              <li key={s.key} className="flex items-center gap-2 text-sm text-mist-300">
                <span className={`grid size-5 place-items-center rounded-full text-[11px] font-bold ${done.includes(s.key) ? 'bg-emerald-500 text-ink-950' : running === s.key ? 'bg-ember-500 text-ink-950' : 'bg-ink-600 text-mist-300'}`}>
                  {done.includes(s.key) ? '✓' : i + 1}
                </span>
                {s.label}
              </li>
            ))}
          </ol>
          {preview.wethShortfall > 0n && preview.nativeBalance < preview.wethShortfall && (
            <div className="mt-3"><Notice tone="warn">Not enough ETH to wrap. You have {fmtWeth(preview.nativeBalance, 5)} ETH.</Notice></div>
          )}
          <p className="tabular mt-3 text-xs text-mist-500">
            Quote token {shortAddress(WETH)} · recipient {shortAddress(preview.recipient)} · deadline {new Date(Number(preview.deadline) * 1000).toLocaleTimeString()} · wallet balance {formatUnits(preview.balance, trade.tokenIn.decimals).slice(0, 10)} {trade.tokenIn.symbol}
          </p>
        </div>
      )}
    </div>
  )
}

