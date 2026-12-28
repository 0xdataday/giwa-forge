/**
 * Bonding curve + fee simulator.
 *
 * Uses the SDK's own curve math (single-segment concentrated curve, fee inclusion/exclusion and
 * the launch fee distribution) so the preview matches how the contracts price and split fees.
 * It is a projection, not a quote: live trades always use on-chain quotes.
 */
import {
  Q64,
  buildSingleSegmentCurve,
  concentratedDepositQuote,
  deltaBase,
  excludeAmmoraFee,
  includeAmmoraFee,
  nextFromQuoteIn,
  previewAmmoraLaunchFeeDistribution,
} from '@ammora-protocol/sdk'
import { TOKEN_DECIMALS } from './ammora'
import { sqrtPriceFromNano, toQuoteRaw, toTokenRaw, type CurvePolicy } from './launchConfig'

export interface SimPoint {
  /** Fraction of the graduation target reached (0..1). */
  x: number
  /** Price in nano-ETH per token. */
  price: number
}

export interface SimResult {
  error?: string
  points: SimPoint[]
  startPrice: number
  endPrice: number
  currentPrice: number
  multiple: number
  totalSupplyTokens: number
  marketCapStart: number
  marketCapNow: number
  marketCapGraduation: number
  tokensSoldRaw: bigint
  tokensSoldPct: number
  netReserveRaw: bigint
  targetRaw: bigint
  progressBps: number
  graduated: boolean
  grossToGraduateRaw: bigint
  grossBuyRaw: bigint
  feeVolumeRaw: bigint
  totalFeeRaw: bigint
  protocolFeeRaw: bigint
  creatorFeeRaw: bigint
  ownerFeeRaw: bigint
}

export interface SimInput {
  policy: CurvePolicy
  /** Gross WETH spent by buyers on the curve (fees included). */
  grossBuyWeth: number
  /** Extra round-trip volume as a multiple of the buys (0 = buys only). */
  churn: number
  /** Template-provided migration quote fee, default 0. */
  migrationQuoteFeeBps?: number
}

const ratioToNano = (sqrt: bigint) => (Number(sqrt) / Number(Q64)) ** 2

const EMPTY: SimResult = {
  points: [],
  startPrice: 0,
  endPrice: 0,
  currentPrice: 0,
  multiple: 1,
  totalSupplyTokens: 0,
  marketCapStart: 0,
  marketCapNow: 0,
  marketCapGraduation: 0,
  tokensSoldRaw: 0n,
  tokensSoldPct: 0,
  netReserveRaw: 0n,
  targetRaw: 0n,
  progressBps: 0,
  graduated: false,
  grossToGraduateRaw: 0n,
  grossBuyRaw: 0n,
  feeVolumeRaw: 0n,
  totalFeeRaw: 0n,
  protocolFeeRaw: 0n,
  creatorFeeRaw: 0n,
  ownerFeeRaw: 0n,
}

const POINTS = 48

export function grossToGraduate(policy: CurvePolicy): bigint {
  return includeAmmoraFee(toQuoteRaw(policy.graduationWeth), BigInt(policy.feeBps)).included
}

export function simulate(input: SimInput): SimResult {
  const { policy } = input
  try {
    const saleSupply = toTokenRaw(policy.saleSupplyTokens)
    const target = toQuoteRaw(policy.graduationWeth)
    const sqrt0 = sqrtPriceFromNano(policy.startPriceNano)
    const curve = buildSingleSegmentCurve(sqrt0, saleSupply, target)
    const segment = curve[0]
    if (!segment) throw new Error('Curve construction returned no segment')
    const { liquidity, upperSqrtPrice } = segment

    const migrationFee = (target * BigInt(input.migrationQuoteFeeBps ?? 0)) / 10_000n
    const destination = concentratedDepositQuote(
      {
        sqrtPriceX64: upperSqrtPrice,
        sqrtMinPriceX64: sqrt0,
        sqrtMaxPriceX64: upperSqrtPrice * 2n,
      },
      { quoteAmount: target - migrationFee },
    )
    const totalSupplyTokens = Number(saleSupply + destination.baseAmount) / 10 ** TOKEN_DECIMALS

    const points: SimPoint[] = []
    for (let i = 0; i <= POINTS; i++) {
      const reserve = (target * BigInt(i)) / BigInt(POINTS)
      const sqrt = i === POINTS ? upperSqrtPrice : nextFromQuoteIn(sqrt0, liquidity, reserve)
      points.push({ x: i / POINTS, price: ratioToNano(sqrt) })
    }

    const feeBps = BigInt(policy.feeBps)
    const gradGross = includeAmmoraFee(target, feeBps).included
    const grossInput = toQuoteRaw(Math.max(0, input.grossBuyWeth))
    const graduated = grossInput >= gradGross
    const grossBuyRaw = graduated ? gradGross : grossInput
    const net = graduated ? target : excludeAmmoraFee(grossBuyRaw, feeBps).excluded
    const sqrt1 = graduated ? upperSqrtPrice : nextFromQuoteIn(sqrt0, liquidity, net)
    const sold = deltaBase(sqrt0, sqrt1, liquidity, false)

    const startPrice = ratioToNano(sqrt0)
    const currentPrice = ratioToNano(sqrt1)
    const endPrice = ratioToNano(upperSqrtPrice)
    const mc = (p: number) => p * 1e-9 * totalSupplyTokens

    const churnMilli = BigInt(Math.round((1 + Math.max(0, input.churn)) * 1000))
    const feeVolumeRaw = (grossBuyRaw * churnMilli) / 1000n
    const totalFeeRaw = (feeVolumeRaw * feeBps) / 10_000n
    const split = previewAmmoraLaunchFeeDistribution(totalFeeRaw, policy.creatorShareBps, false)

    return {
      points,
      startPrice,
      endPrice,
      currentPrice,
      multiple: startPrice > 0 ? currentPrice / startPrice : 1,
      totalSupplyTokens,
      marketCapStart: mc(startPrice),
      marketCapNow: mc(currentPrice),
      marketCapGraduation: mc(endPrice),
      tokensSoldRaw: sold,
      tokensSoldPct: saleSupply > 0n ? Number((sold * 10_000n) / saleSupply) / 100 : 0,
      netReserveRaw: net,
      targetRaw: target,
      progressBps: Number((net * 10_000n) / target),
      graduated,
      grossToGraduateRaw: gradGross,
      grossBuyRaw,
      feeVolumeRaw,
      totalFeeRaw,
      protocolFeeRaw: split.protocolFeeNet,
      creatorFeeRaw: split.creatorFee,
      ownerFeeRaw: split.partnerFee,
    }
  } catch (e) {
    return { ...EMPTY, error: e instanceof Error ? e.message : String(e) }
  }
}
