import { useForge } from '@/state/forge'
import { Footer, Header, MobileTabs, NetworkGuard } from '@/components/Shell'
import { Simulator } from '@/components/Simulator'
import { CreateToken } from '@/components/CreateToken'
import { Trade } from '@/components/Trade'
import { Graduation } from '@/components/Graduation'

const TITLES = {
  simulate: ['Preview the curve before you forge it', 'Slide volume, fees and graduation targets to see price, progress and what you would earn.'],
  launch: ['Launch a token', 'Name it, set the fee, and register the curve in one wallet transaction.'],
  trade: ['Trade on the bonding curve', 'Every quote, minimum output and fee split is shown before your wallet is asked to sign.'],
  graduate: ['Graduation', 'Track pool status and move a full curve into its liquidity pool.'],
} as const

export default function App() {
  const { tab } = useForge()
  const [title, subtitle] = TITLES[tab]
  return (
    <div className="min-h-dvh">
      <Header />
      <MobileTabs />
      <NetworkGuard />
      <main className="mx-auto max-w-6xl px-4 pb-8 pt-8">
        <div className="mb-7 max-w-2xl">
          <h1 className="font-display text-3xl font-bold tracking-[-0.03em] text-balance sm:text-4xl">{title}</h1>
          <p className="mt-2 text-pretty text-mist-300">{subtitle}</p>
        </div>
        {tab === 'simulate' && <Simulator />}
        {tab === 'launch' && <CreateToken />}
        {tab === 'trade' && <Trade />}
        {tab === 'graduate' && <Graduation />}
      </main>
      <Footer />
    </div>
  )
}
