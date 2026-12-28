import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Address, Hex } from 'viem'
import { DEFAULT_POLICY, type CurvePolicy } from '@/lib/launchConfig'

export type Tab = 'simulate' | 'launch' | 'trade' | 'graduate'

export interface MyLaunch {
  token: Address
  curve: Address
  name: string
  symbol: string
  hash: Hex
  createdAt: number
}

interface ForgeState {
  tab: Tab
  setTab: (tab: Tab) => void
  /** Policy being explored in the simulator. */
  simPolicy: CurvePolicy
  setSimPolicy: (policy: CurvePolicy) => void
  /** Policy handed to the launch form by "Launch with these settings". */
  draft: { policy: CurvePolicy; nonce: number }
  launchWithSettings: (policy: CurvePolicy) => void
  curveAddress: string
  setCurveAddress: (address: string) => void
  launches: MyLaunch[]
  addLaunch: (launch: MyLaunch) => void
  /** Optional buy amount (WETH, decimal string) that the trade tab should start with. */
  tradePrefill: string
  openTrade: (curve: string, buyAmount?: string) => void
}

const Ctx = createContext<ForgeState | null>(null)

const LAUNCHES_KEY = 'giwa-forge:launches'
const CURVE_KEY = 'giwa-forge:curve'

function readLaunches(): MyLaunch[] {
  try {
    const raw = localStorage.getItem(LAUNCHES_KEY)
    return raw ? (JSON.parse(raw) as MyLaunch[]) : []
  } catch {
    return []
  }
}

export function ForgeProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<Tab>('simulate')
  const [simPolicy, setSimPolicy] = useState<CurvePolicy>(DEFAULT_POLICY)
  const [draft, setDraft] = useState({ policy: DEFAULT_POLICY, nonce: 0 })
  const [curveAddress, setCurveState] = useState(() => localStorage.getItem(CURVE_KEY) ?? '')
  const [launches, setLaunches] = useState<MyLaunch[]>(readLaunches)
  const [tradePrefill, setTradePrefill] = useState('')

  const setCurveAddress = useCallback((address: string) => {
    setCurveState(address)
    try {
      localStorage.setItem(CURVE_KEY, address)
    } catch {
      /* storage unavailable */
    }
  }, [])

  const launchWithSettings = useCallback((policy: CurvePolicy) => {
    setDraft((d) => ({ policy, nonce: d.nonce + 1 }))
    setTab('launch')
  }, [])

  const addLaunch = useCallback((launch: MyLaunch) => {
    setLaunches((prev) => {
      const next = [launch, ...prev.filter((l) => l.curve.toLowerCase() !== launch.curve.toLowerCase())].slice(0, 12)
      try {
        localStorage.setItem(LAUNCHES_KEY, JSON.stringify(next))
      } catch {
        /* storage unavailable */
      }
      return next
    })
  }, [])

  const openTrade = useCallback(
    (curve: string, buyAmount?: string) => {
      setCurveAddress(curve)
      setTradePrefill(buyAmount ?? '')
      setTab('trade')
    },
    [setCurveAddress],
  )

  const value = useMemo<ForgeState>(
    () => ({
      tab,
      setTab,
      simPolicy,
      setSimPolicy,
      draft,
      launchWithSettings,
      curveAddress,
      setCurveAddress,
      launches,
      addLaunch,
      tradePrefill,
      openTrade,
    }),
    [tab, simPolicy, draft, launchWithSettings, curveAddress, setCurveAddress, launches, addLaunch, tradePrefill, openTrade],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useForge(): ForgeState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useForge must be used inside ForgeProvider')
  return ctx
}
