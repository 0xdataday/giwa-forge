/**
 * Launch Config authoring on top of the Ammora SDK.
 *
 * A V4 Config has dozens of coupled fields. Following the SDK's own guidance, the app exposes a
 * small policy editor (fee, supply, graduation target, start price) and derives everything else
 * from a reviewed, enabled Config that already lives in the on-chain registry (the "template").
 */
import { parseUnits, type Address } from 'viem'
import {
  AmmoraV4MigrationMode,
  Q128,
  assertAmmoraV4Config,
  buildSingleSegmentCurve,
  concentratedDepositQuote,
  getAmmoraV4ConfigAtBlock,
  getAmmoraV4NextConfigId,
  sqrtBigInt,
  verifyAmmoraV4CoreAtBlock,
  type AmmoraV4Config,
  type AmmoraV4ConfigSnapshot,
  type AmmoraV4Segment,
} from '@ammora-protocol/sdk'
import { CORE, QUOTE_DECIMALS, TOKEN_DECIMALS, WETH, publicClient } from './ammora'

export interface CurvePolicy {
  /** Tokens sold along the bonding curve (whole tokens). */
  saleSupplyTokens: number
  /** Net WETH reserve that triggers graduation. */
  graduationWeth: number
  /** Start price, in nano-ETH (1e-9 WETH) per token. */
  startPriceNano: number
  /** Total trading fee in basis points (150 = 1.5%). */
  feeBps: number
  /** Creator's share of the non-protocol fee, in basis points. */
  creatorShareBps: number
}

export const DEFAULT_POLICY: CurvePolicy = {
  saleSupplyTokens: 800_000_000,
  graduationWeth: 6.5,
  startPriceNano: 2,
  feeBps: 150, // preferredOwnerFeePercent 1.5
  creatorShareBps: 5000,
}

/** Fee presets offered when the requested fee is rejected by the SDK validation. */
export const FEE_PRESET_BPS = [25, 50, 75, 100, 125, 150, 200, 250, 300, 500] as const

export interface Template {
  id: bigint
  snapshot: AmmoraV4ConfigSnapshot
  blockNumber: bigint
}

export interface Derived {
  config: AmmoraV4Config
  curve: readonly AmmoraV4Segment[]
  economics: {
    saleAllocationRaw: bigint
    destinationBaseRaw: bigint
    destinationQuoteRaw: bigint
    migrationQuoteFeeRaw: bigint
    lockedBaseRaw: bigint
    totalSupplyRaw: bigint
  }
}

export const toQuoteRaw = (weth: number) => parseUnits(weth.toFixed(6), QUOTE_DECIMALS)
export const toTokenRaw = (tokens: number) => parseUnits(Math.round(tokens).toString(), TOKEN_DECIMALS)

/**
 * nano-ETH per token -> sqrt price (Q64). With a 9-decimal token against an 18-decimal quote,
 * one nano-ETH per token is exactly 1 raw quote unit per raw base unit.
 */
export function sqrtPriceFromNano(priceNano: number): bigint {
  const micro = BigInt(Math.max(1, Math.round(priceNano * 1_000_000)))
  return sqrtBigInt((micro * Q128) / 1_000_000n)
}

const isPlainTemplate = (s: AmmoraV4ConfigSnapshot) => {
  const c = s.config
  const v = c.lockedBaseVesting
  return (
    s.enabled &&
    c.migrationMode === AmmoraV4MigrationMode.Concentrated &&
    c.quoteToken.toLowerCase() === WETH.toLowerCase() &&
    c.tokenDecimals === TOKEN_DECIMALS &&
    !c.rateLimiterEnabled &&
    !c.dynamicFeeEnabled &&
    Number(c.feeSchedulerMode) === 0 &&
    Number(c.postMigrationFeeSchedulerMode) === 0 &&
    c.feeNumberOfPeriods === 0 &&
    Number(c.collectFeeMode) === 0 &&
    c.activationDelay === 0 &&
    c.poolCreationFee === 0n &&
    v.cliffUnlockAmount === 0n &&
    v.amountPerPeriod === 0n &&
    v.numberOfPeriods === 0 &&
    c.liquidityDistribution.partnerVesting.allocationBps === 0 &&
    c.liquidityDistribution.creatorVesting.allocationBps === 0 &&
    s.segments.length === 1
  )
}

/** Finds the newest enabled, plain concentrated-graduation Config in the registry (bounded scan). */
export async function loadTemplate(): Promise<Template> {
  const blockNumber = await publicClient.getBlockNumber()
  await verifyAmmoraV4CoreAtBlock(publicClient, CORE, blockNumber)
  const next = await getAmmoraV4NextConfigId(publicClient, CORE.configRegistry, blockNumber)
  const lowest = next > 41n ? next - 40n : 1n
  for (let top = next - 1n; top >= lowest; top -= 6n) {
    const ids: bigint[] = []
    for (let i = 0n; i < 6n && top - i >= lowest; i++) ids.push(top - i)
    const results = await Promise.all(
      ids.map(async (id) => {
        try {
          return { id, snapshot: await getAmmoraV4ConfigAtBlock(publicClient, CORE.configRegistry, id, blockNumber) }
        } catch {
          return null
        }
      }),
    )
    for (const r of results) {
      if (r && isPlainTemplate(r.snapshot)) return { id: r.id, snapshot: r.snapshot, blockNumber }
    }
  }
  throw new Error('No reviewed Config template is available in the registry right now.')
}

/**
 * Builds a complete registry-valid Config from the template and the creator's policy.
 * Mirrors the SDK example's template derivation; `assertAmmoraV4Config` is the final gate.
 */
export function deriveConfig(
  template: Pick<AmmoraV4ConfigSnapshot, 'config'>,
  policy: CurvePolicy,
  wallet?: Address,
): Derived {
  const saleSupply = toTokenRaw(policy.saleSupplyTokens)
  const threshold = toQuoteRaw(policy.graduationWeth)
  const startSqrtPrice = sqrtPriceFromNano(policy.startPriceNano)
  const curve = buildSingleSegmentCurve(startSqrtPrice, saleSupply, threshold)
  const segment = curve[0]
  if (!segment) throw new Error('Curve construction returned no segment')

  const range = {
    sqrtPriceX64: segment.upperSqrtPrice,
    sqrtMinPriceX64: segment.lowerSqrtPrice,
    sqrtMaxPriceX64: segment.upperSqrtPrice * 2n,
  }
  const t = template.config
  const quoteFee = (threshold * BigInt(t.migrationQuoteFeeBps)) / 10_000n
  const quoteAfterFee = threshold - quoteFee
  const destination = concentratedDepositQuote(range, { quoteAmount: quoteAfterFee })
  const vesting = t.lockedBaseVesting
  const lockedBase = vesting.cliffUnlockAmount + vesting.amountPerPeriod * BigInt(vesting.numberOfPeriods)
  const owner = wallet ?? t.partnerRecipient

  const config: AmmoraV4Config = {
    ...t,
    startSqrtPrice,
    cliffFeeBps: policy.feeBps,
    creatorShareOfNonProtocolBps: policy.creatorShareBps,
    partnerRecipient: owner,
    leftoverReceiver: owner,
    liquidityDistribution: { ...t.liquidityDistribution, partner: owner },
    totalSupply: saleSupply + destination.baseAmount + lockedBase,
    migrationQuoteThreshold: threshold,
    migrationBaseThreshold: destination.baseAmount,
    postMigrationSqrtMinPrice: range.sqrtMinPriceX64,
    postMigrationSqrtMaxPrice: range.sqrtMaxPriceX64,
    postMigrationLiquidity: destination.liquidity,
  }
  return {
    config,
    curve,
    economics: {
      saleAllocationRaw: saleSupply,
      destinationBaseRaw: destination.baseAmount,
      destinationQuoteRaw: destination.quoteAmount,
      migrationQuoteFeeRaw: quoteFee,
      lockedBaseRaw: lockedBase,
      totalSupplyRaw: config.totalSupply,
    },
  }
}

export interface FeeValidation {
  ok: boolean
  error?: string
  /** Presets the SDK accepts for this exact Config. Only filled when `ok` is false. */
  supportedPresets: number[]
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Validates the whole derived Config with the SDK; on failure, lists the presets that pass. */
export function validateFee(
  template: Pick<AmmoraV4ConfigSnapshot, 'config'>,
  policy: CurvePolicy,
  wallet?: Address,
): FeeValidation {
  const attempt = (p: CurvePolicy) => {
    const d = deriveConfig(template, p, wallet)
    assertAmmoraV4Config(d.config, d.curve)
  }
  try {
    attempt(policy)
    return { ok: true, supportedPresets: [] }
  } catch (e) {
    const supportedPresets = FEE_PRESET_BPS.filter((bps) => {
      try {
        attempt({ ...policy, feeBps: bps })
        return true
      } catch {
        return false
      }
    })
    return { ok: false, error: messageOf(e), supportedPresets: [...supportedPresets] }
  }
}
