import { useCallback } from 'react'
import { useAccount, useSwitchChain } from 'wagmi'
import { useQuery } from '@tanstack/react-query'
import { loadCurve } from '@/lib/trading'
import { loadTemplate } from '@/lib/launchConfig'
import { GIWA_CHAIN_ID } from '@/lib/ammora'

/** Wallet + network guard state. Writes are only allowed when `ready` is true. */
export function useNetworkGuard() {
  const { address, chainId, isConnected, isConnecting } = useAccount()
  const { switchChainAsync, isPending } = useSwitchChain()
  const onGiwa = chainId === GIWA_CHAIN_ID
  const switchToGiwa = useCallback(async () => {
    await switchChainAsync({ chainId: GIWA_CHAIN_ID })
  }, [switchChainAsync])
  return {
    address,
    isConnected,
    isConnecting,
    onGiwa,
    wrongNetwork: isConnected && !onGiwa,
    ready: isConnected && onGiwa,
    switchToGiwa,
    switching: isPending,
  }
}

/** Newest reviewed Config used as the template for Quick Create. */
export function useTemplate() {
  return useQuery({
    queryKey: ['config-template'],
    queryFn: loadTemplate,
    staleTime: 60_000,
    retry: 1,
  })
}

/** Authenticated launch curve, refreshed while the page is open. */
export function useCurve(curve: string) {
  return useQuery({
    queryKey: ['curve', curve.toLowerCase()],
    queryFn: () => loadCurve(curve),
    enabled: /^0x[0-9a-fA-F]{40}$/.test(curve),
    refetchInterval: 15_000,
    retry: 1,
  })
}
