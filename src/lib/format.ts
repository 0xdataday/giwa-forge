import { formatUnits } from 'viem'
import { QUOTE_DECIMALS, TOKEN_DECIMALS } from './ammora'

export function trimDecimals(value: string, max: number): string {
  const [whole, frac = ''] = value.split('.')
  const cut = frac.slice(0, max).replace(/0+$/, '')
  return cut ? `${whole}.${cut}` : whole
}

export function groupThousands(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** WETH amount (18 decimals) for display. */
export function fmtWeth(raw: bigint, max = 6): string {
  const text = trimDecimals(formatUnits(raw, QUOTE_DECIMALS), max)
  const [whole, frac] = text.split('.')
  return frac ? `${groupThousands(whole)}.${frac}` : groupThousands(whole)
}

/** Token amount (9 decimals) for display. */
export function fmtToken(raw: bigint, max = 2): string {
  const text = trimDecimals(formatUnits(raw, TOKEN_DECIMALS), max)
  const [whole, frac] = text.split('.')
  return frac ? `${groupThousands(whole)}.${frac}` : groupThousands(whole)
}

export function fmtCompact(value: number): string {
  if (!Number.isFinite(value)) return '-'
  return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(value)
}

/** Nano-ETH per token price, shown with sensible precision. */
export function fmtPriceNano(value: number): string {
  if (!Number.isFinite(value)) return '-'
  if (value >= 100) return value.toFixed(1)
  if (value >= 1) return value.toFixed(3)
  return value.toPrecision(3)
}

export function fmtPct(bps: number): string {
  return `${trimDecimals((bps / 100).toFixed(2), 2)}%`
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`
}

export function parseOnchainError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const message = raw.toLowerCase()
  const code = (error as { code?: number } | null)?.code
  if (code === 4001 || message.includes('user rejected') || message.includes('user denied')) {
    return 'Request cancelled in your wallet.'
  }
  if (message.includes('insufficient funds') || message.includes('exceeds balance')) {
    return 'Insufficient balance for this transaction plus gas.'
  }
  if (message.includes('reverted') || message.includes('revert')) {
    const reason = /reason:\s*([^\n]+)/i.exec(raw)?.[1] ?? /reverted with[^:]*:\s*([^\n]+)/i.exec(raw)?.[1]
    return reason ? `The transaction would revert: ${reason}` : 'The transaction would revert. Re-quote and try again.'
  }
  if (message.includes('network') || message.includes('timeout') || message.includes('fetch')) {
    return 'Network issue reaching GIWA Sepolia. Check your connection and retry.'
  }
  const first = raw.split('\n')[0]
  return first.length > 200 ? `${first.slice(0, 200)}...` : first
}
