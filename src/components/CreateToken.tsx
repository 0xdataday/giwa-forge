import { useMemo, useRef, useState } from 'react'
import { useSendTransaction } from 'wagmi'
import { zeroAddress, type Hex } from 'viem'
import { ImagePlus, X, ExternalLink, CheckCircle2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  buildRegisterConfigAndCreateAmmoraV4Launch,
  parseAmmoraV4ConfigCreatedReceipt,
  parseAmmoraV4LaunchCreatedReceipt,
} from '@ammora-protocol/sdk'
import { useForge } from '@/state/forge'
import { useNetworkGuard, useTemplate } from '@/hooks/useOnchain'
import { CORE, GIWA_CHAIN_ID, explorerAddress, explorerTx, publicClient } from '@/lib/ammora'
import { deriveConfig, validateFee, type CurvePolicy } from '@/lib/launchConfig'
import { MAX_METADATA_BYTES, buildMetadataUri, shrinkImage } from '@/lib/metadata'
import { fmtCompact, fmtPct, fmtToken, fmtWeth, parseOnchainError, shortAddress } from '@/lib/format'
import { Button, Card, Field, Notice, Row, inputClass } from './ui'

interface Created {
  token: string
  curve: string
  hash: Hex
  configId: bigint
}

export function CreateToken() {
  const { draft } = useForge()
  // A fresh "Launch with these settings" remounts the form with the new values.
  return <CreateForm key={draft.nonce} initial={draft.policy} />
}

function CreateForm({ initial }: { initial: CurvePolicy }) {
  const { addLaunch, openTrade, setTab } = useForge()
  const guard = useNetworkGuard()
  const template = useTemplate()
  const { sendTransactionAsync } = useSendTransaction()

  const policy = initial
  const [feeText, setFeeText] = useState(String(initial.feeBps / 100))
  const [name, setName] = useState('')
  const [symbol, setSymbol] = useState('')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [imageData, setImageData] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<Created | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const image = imageData || imageUrl.trim()
  const feePct = Number(feeText)
  const feeBps = Number.isFinite(feePct) ? Math.round(feePct * 100) : NaN
  const feeParsed = Number.isInteger(feeBps) && Math.abs(feePct * 100 - feeBps) < 1e-6
  const effective = useMemo<CurvePolicy>(
    () => ({ ...policy, feeBps: feeParsed ? feeBps : policy.feeBps }),
    [policy, feeParsed, feeBps],
  )

  const tpl = template.data?.snapshot
  const validation = useMemo(
    () => (tpl && feeParsed ? validateFee(tpl, effective, guard.address) : null),
    [tpl, feeParsed, effective, guard.address],
  )
  const derived = useMemo(() => {
    if (!tpl || !validation?.ok) return null
    try {
      return deriveConfig(tpl, effective, guard.address)
    } catch {
      return null
    }
  }, [tpl, validation, effective, guard.address])

  const metadataUri = useMemo(
    () => buildMetadataUri({ name: name.trim(), symbol: symbol.trim(), description: description.trim(), image }),
    [name, symbol, description, image],
  )
  const tooBig = metadataUri.length > MAX_METADATA_BYTES

  const formError = (() => {
    if (!name.trim()) return 'Give your token a name.'
    if (!/^[A-Za-z0-9]{2,10}$/.test(symbol.trim())) return 'Symbol must be 2 to 10 letters or digits.'
    if (tooBig) return 'Metadata is too large. Use a smaller image or an image URL.'
    if (!feeParsed) return 'Enter a fee with at most two decimals, like 1.5.'
    if (validation && !validation.ok) return 'This fee is not supported. Pick one of the presets below.'
    if (!derived) return 'Settings could not be turned into a valid Config.'
    return null
  })()

  const onFile = async (file: File | undefined) => {
    if (!file) return
    try {
      setImageData(await shrinkImage(file))
      setImageUrl('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not use that image')
    }
  }

  const onCreate = async () => {
    setError(null)
    if (!guard.ready || !guard.address || !derived) return
    setBusy(true)
    try {
      const tx = buildRegisterConfigAndCreateAmmoraV4Launch(derived.config, derived.curve, {
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        metadataURI: metadataUri,
        creatorMetadataURI: metadataUri,
        tokenDecimals: derived.config.tokenDecimals,
        callback: zeroAddress,
        callbackData: '0x',
      })
      const request = { to: CORE.launchFactory, data: tx.data, value: tx.value }
      // Pre-flight on the node: a revert is reported here, before the wallet is ever asked to sign.
      await publicClient.call({ account: guard.address, ...request })
      const hash = await sendTransactionAsync({ ...request, chainId: GIWA_CHAIN_ID })
      toast.message('Transaction sent. Waiting for confirmation...')
      const receipt = await publicClient.waitForTransactionReceipt({ hash })
      if (receipt.status !== 'success') throw new Error('The launch transaction reverted.')
      const config = parseAmmoraV4ConfigCreatedReceipt(receipt, CORE.configRegistry)
      const launch = parseAmmoraV4LaunchCreatedReceipt(receipt, CORE.launchFactory)
      setCreated({ token: launch.token, curve: launch.curve, hash, configId: config.configId })
      addLaunch({
        token: launch.token,
        curve: launch.curve,
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        hash,
        createdAt: Date.now(),
      })
      toast.success('Token launched')
    } catch (e) {
      const msg = parseOnchainError(e)
      if (!msg.startsWith('Request cancelled')) setError(msg)
      else toast.message(msg)
    } finally {
      setBusy(false)
    }
  }

  if (created) {
    return (
      <Card className="mx-auto max-w-xl">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="size-8 text-emerald-400" aria-hidden />
          <div>
            <div className="font-display text-xl font-semibold">{symbol.toUpperCase()} is live</div>
            <div className="text-sm text-mist-500">Config #{created.configId.toString()} registered and token created.</div>
          </div>
        </div>
        <div className="mt-5 divide-y divide-white/5">
          <Row label="Token" value={<AddressLink address={created.token} />} />
          <Row label="Bonding curve" value={<AddressLink address={created.curve} />} />
          <Row
            label="Transaction"
            value={
              <a className="inline-flex items-center gap-1 hover:text-mist-100" href={explorerTx(created.hash)} target="_blank" rel="noopener noreferrer">
                {shortAddress(created.hash)}
                <ExternalLink className="size-3" aria-hidden />
              </a>
            }
          />
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={() => openTrade(created.curve)}>Open trading</Button>
          <Button variant="ghost" onClick={() => setCreated(null)}>
            Launch another
          </Button>
          <Button variant="quiet" onClick={() => setTab('graduate')}>
            Graduation view
          </Button>
        </div>
      </Card>
    )
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_minmax(0,400px)]">
      <Card title="Token details">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <Field label="Name">
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Forge Cat" maxLength={40} />
            </Field>
            <Field label="Symbol">
              <input
                className={inputClass}
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                placeholder="FCAT"
                maxLength={10}
              />
            </Field>
          </div>
          <Field label="Description">
            <textarea
              className={`${inputClass} min-h-24 resize-y`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What is this token about?"
              maxLength={280}
            />
          </Field>

          <div>
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-[0.08em] text-mist-500">Image</span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-white/20 bg-ink-800/60 text-mist-500 transition hover:border-ember-500/60 hover:text-mist-300"
                aria-label="Upload token image"
              >
                {image ? (
                  <img src={image} alt="Token preview" className="size-full object-cover" />
                ) : (
                  <ImagePlus className="size-6" aria-hidden />
                )}
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
              <div className="min-w-0 flex-1 space-y-2">
                <input
                  className={inputClass}
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value)
                    setImageData('')
                  }}
                  placeholder="https:// or ipfs:// image URL"
                />
                {image && (
                  <button
                    onClick={() => {
                      setImageData('')
                      setImageUrl('')
                    }}
                    className="inline-flex items-center gap-1 text-xs text-mist-500 hover:text-mist-300"
                  >
                    <X className="size-3" aria-hidden /> Remove image
                  </button>
                )}
              </div>
            </div>
            <p className="mt-2 text-xs text-mist-500">
              Uploads are shrunk and stored inside the token metadata, so no hosting account is needed. Use a URL for large artwork.
            </p>
          </div>

          <Field
            label="Owner fee (trading fee, %)"
            hint={
              validation?.ok
                ? `${fmtPct(effective.feeBps)} per trade. Protocol keeps 20% of it. Supported by the SDK.`
                : 'Charged on every curve trade.'
            }
          >
            <input className={inputClass} inputMode="decimal" value={feeText} onChange={(e) => setFeeText(e.target.value)} />
          </Field>
          {validation && !validation.ok && (
            <Notice tone="warn">
              <p className="font-medium">
                {fmtPct(effective.feeBps)} is not supported for this Config.
              </p>
              <p className="mt-1 text-xs opacity-90">{validation.error}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {validation.supportedPresets.map((bps) => (
                  <button
                    key={bps}
                    onClick={() => setFeeText(String(bps / 100))}
                    className="min-h-9 rounded-xl border border-ember-500/40 bg-ink-900/60 px-3 text-xs font-semibold text-ember-300 hover:bg-ink-800"
                  >
                    {fmtPct(bps)}
                  </button>
                ))}
              </div>
            </Notice>
          )}
        </div>
      </Card>

      <div className="space-y-5">
        <Card title="Launch preview">
          {template.isLoading && <p className="text-sm text-mist-500">Reading reviewed Config templates from the registry...</p>}
          {template.isError && (
            <Notice tone="error">Could not load a Config template from GIWA Sepolia. {parseOnchainError(template.error)}</Notice>
          )}
          {derived && tpl && (
            <div className="divide-y divide-white/5">
              <Row label="Network" value="GIWA Sepolia (91342)" />
              <Row label="Owner and fee receiver" value={guard.address ? shortAddress(guard.address) : 'Your wallet'} />
              <Row label="Trading fee" value={fmtPct(effective.feeBps)} strong />
              <Row label="Creator share of non-protocol fee" value={fmtPct(effective.creatorShareBps)} />
              <Row label="Graduation target" value={`${fmtWeth(derived.config.migrationQuoteThreshold, 3)} WETH`} />
              <Row label="Sold on curve" value={`${fmtCompact(effective.saleSupplyTokens)} tokens`} />
              <Row label="Total supply" value={`${fmtToken(derived.economics.totalSupplyRaw, 0)} tokens`} />
              <Row label="Seeds pool at graduation" value={`${fmtToken(derived.economics.destinationBaseRaw, 0)} tokens`} />
              <Row label="Creation fee" value={`${fmtWeth(derived.config.poolCreationFee)} ETH`} />
              <Row label="Config template" value={`Registry #${template.data?.id.toString()}`} />
            </div>
          )}
          <p className="mt-4 text-xs text-mist-500">
            This registers your own immutable Config and creates the token in one transaction. Unlisted settings come from the
            reviewed template shown above.
          </p>
        </Card>

        {!guard.isConnected && <Notice>Connect your wallet to launch.</Notice>}
        {guard.wrongNetwork && (
          <Notice tone="warn">
            Switch to GIWA Sepolia to launch.{' '}
            <button className="font-semibold underline" onClick={() => void guard.switchToGiwa()}>
              Switch now
            </button>
          </Notice>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        {formError && guard.ready && <Notice tone="info">{formError}</Notice>}
        <Button className="w-full" onClick={() => void onCreate()} loading={busy} disabled={!guard.ready || !!formError}>
          Review in wallet and launch
        </Button>
      </div>
    </div>
  )
}

function AddressLink({ address }: { address: string }) {
  return (
    <a
      className="inline-flex items-center gap-1 hover:text-mist-100"
      href={explorerAddress(address)}
      target="_blank"
      rel="noopener noreferrer"
    >
      {shortAddress(address)}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  )
}
