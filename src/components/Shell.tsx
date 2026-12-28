import { ConnectKitButton } from 'connectkit'
import { Flame, Gauge, GraduationCap, Rocket, ArrowLeftRight, ExternalLink, TriangleAlert } from 'lucide-react'
import { clsx } from 'clsx'
import { toast } from 'sonner'
import { useNetworkGuard } from '@/hooks/useOnchain'
import { useForge, type Tab } from '@/state/forge'
import { DEPLOYMENT, GIWA_CHAIN_ID, GIWA_EXPLORER_URL } from '@/lib/ammora'
import { shortAddress } from '@/lib/format'
import { Button } from './ui'

const TABS: { id: Tab; label: string; icon: typeof Gauge }[] = [
  { id: 'simulate', label: 'Simulator', icon: Gauge },
  { id: 'launch', label: 'Launch', icon: Rocket },
  { id: 'trade', label: 'Trade', icon: ArrowLeftRight },
  { id: 'graduate', label: 'Graduation', icon: GraduationCap },
]

export function Header() {
  const { tab, setTab } = useForge()
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-ink-950/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-ember-400 to-ember-600 text-ink-950">
            <Flame className="size-5" aria-hidden />
          </div>
          <div className="leading-tight">
            <div className="font-display text-lg font-bold tracking-tight">GIWA Forge</div>
            <div className="hidden text-[11px] uppercase tracking-[0.1em] text-mist-500 sm:block">
              Launchpad on GIWA Sepolia
            </div>
          </div>
        </div>

        <nav aria-label="Sections" className="hidden items-center gap-1 rounded-2xl bg-ink-800/70 p-1 md:flex">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-current={tab === id ? 'page' : undefined}
              className={clsx(
                'flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium transition',
                tab === id ? 'bg-ember-500 text-ink-950' : 'text-mist-300 hover:text-mist-100',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </nav>

        <WalletButton />
      </div>
    </header>
  )
}

export function MobileTabs() {
  const { tab, setTab } = useForge()
  return (
    <nav
      aria-label="Sections"
      className="sticky top-[65px] z-20 grid grid-cols-4 border-b border-white/10 bg-ink-950/90 backdrop-blur-xl md:hidden"
    >
      {TABS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => setTab(id)}
          aria-current={tab === id ? 'page' : undefined}
          className={clsx(
            'flex min-h-12 flex-col items-center justify-center gap-0.5 text-[11px] font-medium',
            tab === id ? 'text-ember-400' : 'text-mist-500',
          )}
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </button>
      ))}
    </nav>
  )
}

function WalletButton() {
  const guard = useNetworkGuard()
  return (
    <ConnectKitButton.Custom>
      {({ isConnected, show, address }) => (
        <button
          onClick={show}
          className={clsx(
            'tabular flex min-h-11 items-center gap-2 rounded-2xl border px-4 text-sm font-semibold transition',
            isConnected
              ? 'border-white/15 bg-white/[0.04] text-mist-100 hover:bg-white/[0.08]'
              : 'border-transparent bg-ember-500 text-ink-950 hover:bg-ember-400',
          )}
        >
          {isConnected && (
            <span
              aria-hidden
              className={clsx('size-2 rounded-full', guard.onGiwa ? 'bg-emerald-400' : 'bg-ember-400')}
            />
          )}
          {isConnected && address ? shortAddress(address) : 'Connect wallet'}
        </button>
      )}
    </ConnectKitButton.Custom>
  )
}

/** Banner that appears when the wallet sits on any chain other than GIWA Sepolia. */
export function NetworkGuard() {
  const guard = useNetworkGuard()
  if (!guard.wrongNetwork) return null

  const onSwitch = async () => {
    try {
      await guard.switchToGiwa()
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not switch network'
      toast.error(msg.includes('rejected') ? 'Network switch cancelled.' : 'Could not switch to GIWA Sepolia.')
    }
  }

  return (
    <div role="alert" className="border-b border-ember-500/30 bg-ember-500/10">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p className="flex items-center gap-2 text-sm text-ember-300">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          Your wallet is on the wrong network. GIWA Forge works only on GIWA Sepolia (chain {GIWA_CHAIN_ID}).
        </p>
        <Button onClick={() => void onSwitch()} loading={guard.switching} className="min-h-10">
          Switch to GIWA Sepolia
        </Button>
      </div>
    </div>
  )
}

/** Required Ammora attribution badge (the SDK has no poweredBy helper, so it is rendered here). */
export function PoweredBy({ brand = 'Ammora' }: { brand?: string }) {
  return (
    <a
      href="https://docs.ammora.org"
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-mist-300 transition hover:border-ember-500/50 hover:text-mist-100"
    >
      <span aria-hidden className="size-2 rounded-full bg-ember-500" />
      Powered by {brand}
    </a>
  )
}

export function Footer() {
  return (
    <footer className="mx-auto mt-12 max-w-6xl px-4 pb-24 md:pb-12">
      <div className="flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row sm:items-center">
        <div className="space-y-1 text-xs text-mist-500">
          <p>Testnet software on GIWA Sepolia. Tokens and balances here have no real value.</p>
          <p className="tabular">
            Launch factory{' '}
            <a
              className="inline-flex items-center gap-1 text-mist-300 hover:text-mist-100"
              href={`${GIWA_EXPLORER_URL}/address/${DEPLOYMENT.contracts.launch.factory}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {shortAddress(DEPLOYMENT.contracts.launch.factory)}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </p>
        </div>
        <PoweredBy brand="Ammora" />
      </div>
    </footer>
  )
}
