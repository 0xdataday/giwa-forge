/**
 * Curve reads, quotes, previews and graduation planning, built on the Ammora V4 curve client.
 *
 * Function map (the SDK has no single call with these names, each wraps real SDK exports):
 *   loadCurve          -> verifyAmmoraV4CoreAtBlock + AmmoraV4LaunchCurveClient.getStateAtBlock
 *   quoteBuy/quoteSell -> AmmoraV4LaunchCurveClient.quoteExactInputAtBlock + classifyAmmoraV4ExactInputFill
 *   getFeeBreakdown    -> previewAmmoraLaunchFeeDistribution
 *   previewTransaction -> AmmoraV4LaunchCurveClient.planSwapExactInput (+ balance and allowance reads)
 *   getPool            -> curve state canonicalPool + migration progress
 *   planGraduate       -> AmmoraV4LaunchCurveClient.planMigrateAtBlock
 */
import { erc20Abi, isAddress, zeroAddress, type Address, type Hex } from 'viem'
import {
  AMMORA_FEE_POLICY_VERSION,
  AmmoraV4LaunchCurveClient,
  ammoraLaunchFactoryV4Abi,
  classifyAmmoraV4ExactInputFill,
  getAmmoraV4ConfigAtBlock,
  includeAmmoraFee,
  previewAmmoraLaunchFeeDistribution,
  verifyAmmoraV4CoreAtBlock,
  type AmmoraV4ExactInputFill,
  type AmmoraV4ExactInputQuote,
  type AmmoraV4LaunchCurveState,
} from '@ammora-protocol/sdk'
import { CORE, WETH, publicClient, wethAbi } from './ammora'

export const CURVE_STATUS: Record<number, string> = {
  0: 'Not started',
  1: 'Active',
  2: 'Ready to graduate',
  3: 'Graduated',
}

export interface TokenMeta {
  address: Address
  name: string
  symbol: string
  decimals: number
}

export interface LoadedCurve {
  curve: Address
  sdk: AmmoraV4LaunchCurveClient
  block: bigint
  state: AmmoraV4LaunchCurveState
  token: TokenMeta
  quote: TokenMeta
  feeBps: number
  creatorShareBps: number
  collectFeeMode: number
  progress: { ready: boolean; migrated: boolean; current: bigint; target: bigint; progressBps: number; canonicalPool: Address }
}

export type Side = 'buy' | 'sell'

async function readMeta(address: Address): Promise<TokenMeta> {
  const [name, symbol, decimals] = await Promise.all([
    publicClient.readContract({ address, abi: erc20Abi, functionName: 'name' }),
    publicClient.readContract({ address, abi: erc20Abi, functionName: 'symbol' }),
    publicClient.readContract({ address, abi: erc20Abi, functionName: 'decimals' }),
  ])
  return { address, name, symbol, decimals }
}

/** Loads and authenticates a launch curve against the reviewed factory and fee policy. */
export async function loadCurve(curve: string): Promise<LoadedCurve> {
  if (!isAddress(curve)) throw new Error('Enter a valid curve address.')
  const block = await publicClient.getBlockNumber()
  await verifyAmmoraV4CoreAtBlock(publicClient, CORE, block)
  const code = await publicClient.getCode({ address: curve, blockNumber: block })
  if (!code || code === '0x') throw new Error('No contract at this address on GIWA Sepolia yet.')

  const sdk = new AmmoraV4LaunchCurveClient(publicClient, curve, CORE)
  const state = await sdk.getStateAtBlock(block)
  const factoryToken = await publicClient.readContract({
    address: CORE.launchFactory,
    abi: ammoraLaunchFactoryV4Abi,
    functionName: 'tokenForCurve',
    args: [curve],
    blockNumber: block,
  })
  if (
    factoryToken === zeroAddress ||
    factoryToken.toLowerCase() !== state.baseToken.toLowerCase() ||
    state.feePolicy.toLowerCase() !== CORE.feePolicy.toLowerCase() ||
    state.feePolicyVersion !== AMMORA_FEE_POLICY_VERSION
  ) {
    throw new Error('This address is not a curve created by the reviewed Ammora V4 factory.')
  }
  const [config, token, quote, progress] = await Promise.all([
    getAmmoraV4ConfigAtBlock(publicClient, CORE.configRegistry, state.configId, block),
    readMeta(state.baseToken),
    readMeta(state.quoteToken),
    sdk.getMigrationProgressAtBlock(block),
  ])
  return {
    curve,
    sdk,
    block,
    state,
    token,
    quote,
    feeBps: config.config.cliffFeeBps,
    creatorShareBps: config.config.creatorShareOfNonProtocolBps,
    collectFeeMode: config.config.collectFeeMode,
    progress,
  }
}

export interface TradeQuote {
  side: Side
  amountIn: bigint
  quote: AmmoraV4ExactInputQuote
  fill: AmmoraV4ExactInputFill
  tokenIn: TokenMeta
  tokenOut: TokenMeta
}

async function quoteTrade(loaded: LoadedCurve, side: Side, amountIn: bigint): Promise<TradeQuote> {
  if (amountIn <= 0n) throw new Error('Enter an amount greater than zero.')
  if (loaded.state.status !== 1) throw new Error('This curve is not active, so there is nothing to trade on it.')
  const baseForQuote = side === 'sell'
  const quote = await loaded.sdk.quoteExactInputAtBlock(amountIn, baseForQuote, loaded.block)
  const fill = classifyAmmoraV4ExactInputFill(quote, baseForQuote)
  if (fill.kind === 'terminal-dust') {
    throw new Error('This amount would return zero tokens at the end of the curve. Try a different amount.')
  }
  if (quote.amountOut <= 0n) throw new Error('This amount is too small to return any output.')
  return {
    side,
    amountIn,
    quote,
    fill,
    tokenIn: baseForQuote ? loaded.token : loaded.quote,
    tokenOut: baseForQuote ? loaded.quote : loaded.token,
  }
}

export const quoteBuy = (loaded: LoadedCurve, quoteAmountIn: bigint) => quoteTrade(loaded, 'buy', quoteAmountIn)
export const quoteSell = (loaded: LoadedCurve, tokenAmountIn: bigint) => quoteTrade(loaded, 'sell', tokenAmountIn)

/** Splits one curve fee into protocol / creator / owner (partner) shares with the SDK's fee policy. */
export function getFeeBreakdown(loaded: LoadedCurve, fee: bigint) {
  const split = previewAmmoraLaunchFeeDistribution(fee, loaded.creatorShareBps, false)
  return {
    total: split.totalFee,
    protocol: split.protocolFeeNet,
    creator: split.creatorFee,
    owner: split.partnerFee,
  }
}

export interface TxPreview {
  trade: TradeQuote
  slippageBps: number
  minimumAmountOut: bigint
  consumedAmountIn: bigint
  refundableAmountIn: bigint
  tx: { to: Address; data: Hex; value?: bigint }
  approval: { token: Address; spender: Address; amount: bigint }
  allowance: bigint
  balance: bigint
  /** WETH the account still needs to wrap before a buy (0 when funded). */
  wethShortfall: bigint
  nativeBalance: bigint
  fee: ReturnType<typeof getFeeBreakdown>
  deadline: bigint
  recipient: Address
}

/** Everything the wallet will be asked to sign, computed BEFORE any signature is requested. */
export async function previewTransaction(
  loaded: LoadedCurve,
  trade: TradeQuote,
  account: Address,
  slippageBps: number,
): Promise<TxPreview> {
  const baseForQuote = trade.side === 'sell'
  const latest = await publicClient.getBlock({ blockTag: 'latest' })
  const deadline = latest.timestamp + 20n * 60n
  const plan = await loaded.sdk.planSwapExactInput({
    includedAmountIn: trade.amountIn,
    baseForQuote,
    allowPartialFill: trade.fill.allowPartialFill,
    slippageBps,
    recipient: account,
    deadline,
  })
  const approval = plan.approvalRequirement
  const [allowance, balance, nativeBalance] = await Promise.all([
    publicClient.readContract({
      address: approval.token,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [account, approval.spender],
    }),
    publicClient.readContract({ address: approval.token, abi: erc20Abi, functionName: 'balanceOf', args: [account] }),
    publicClient.getBalance({ address: account }),
  ])
  const needed = plan.quote.amountIn
  const wethShortfall =
    !baseForQuote && approval.token.toLowerCase() === WETH.toLowerCase() && balance < needed ? needed - balance : 0n
  return {
    trade,
    slippageBps,
    minimumAmountOut: plan.quote.minimumAmountOut,
    consumedAmountIn: trade.fill.consumedAmountIn,
    refundableAmountIn: trade.fill.refundableAmountIn,
    tx: { to: plan.transaction.to, data: plan.transaction.data, value: plan.transaction.value },
    approval: { token: approval.token, spender: approval.spender, amount: approval.amount },
    allowance,
    balance,
    wethShortfall,
    nativeBalance,
    fee: getFeeBreakdown(loaded, trade.quote.fee),
    deadline,
    recipient: account,
  }
}

export const wrapEthRequest = (amount: bigint) =>
  ({ address: WETH, abi: wethAbi, functionName: 'deposit', value: amount }) as const

export interface PoolView {
  status: number
  statusLabel: string
  graduated: boolean
  readyToGraduate: boolean
  pool: Address | null
  currentReserve: bigint
  targetReserve: bigint
  progressBps: number
  /** Gross WETH a buyer must send for the curve to reach its graduation target. */
  grossToTarget: bigint
}

/** Pool status of a curve: progress toward graduation and, once graduated, the canonical pool. */
export function getPool(loaded: LoadedCurve): PoolView {
  const { state, progress } = loaded
  const remainingNet = progress.target > progress.current ? progress.target - progress.current : 0n
  const graduated = state.status === 3
  return {
    status: state.status,
    statusLabel: CURVE_STATUS[state.status] ?? `Status ${state.status}`,
    graduated,
    readyToGraduate: state.status === 2,
    pool: graduated && state.canonicalPool !== zeroAddress ? state.canonicalPool : null,
    currentReserve: progress.current,
    targetReserve: progress.target,
    progressBps: progress.progressBps,
    grossToTarget: remainingNet > 0n ? includeAmmoraFee(remainingNet, BigInt(loaded.feeBps)).included : 0n,
  }
}

/** Plans the permissionless graduation (`migrate`) at the loaded block; simulate before signing. */
export async function planGraduate(loaded: LoadedCurve) {
  if (loaded.state.status !== 2) throw new Error('Graduation opens once the curve reaches its target.')
  const block = await publicClient.getBlockNumber()
  const plan = await loaded.sdk.planMigrateAtBlock(block)
  return { to: plan.transaction.to, data: plan.transaction.data, value: plan.transaction.value, block }
}
