/**
 * wagmi configuration: GIWA Sepolia only.
 * Built with Arc Studio — https://studio.arc.io
 */

import { http, createConfig } from 'wagmi'
import { injected } from 'wagmi/connectors'
import { registerChain } from './tracing'
import { GIWA_RPC_URL, giwaSepolia } from './lib/ammora'

// Pre-register the chain RPC URL so trace events show the right chain name immediately
registerChain(giwaSepolia.id, GIWA_RPC_URL)

export const config = createConfig({
  chains: [giwaSepolia],
  connectors: [injected()], // MetaMask, Rabby and other browser wallets
  transports: {
    [giwaSepolia.id]: http(GIWA_RPC_URL),
  },
})
