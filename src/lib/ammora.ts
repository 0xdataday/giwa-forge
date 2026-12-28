/**
 * GIWA Sepolia + Ammora SDK 0.4.4 bindings.
 *
 * The SDK ships a pinned deployment catalog; every address used by the app is read from it.
 * Nothing is typed in by hand except the RPC URL the project was asked to use.
 */
import { createPublicClient, defineChain, http, type Address } from 'viem'
import {
  getDeploymentFromCatalog,
  giwaSepoliaAutoRouteDeploymentCatalog,
  type AmmoraV4CoreAddresses,
} from '@ammora-protocol/sdk'

export const GIWA_CHAIN_ID = 91342
export const GIWA_RPC_URL = 'https://sepolia-rpc.giwa.io'
export const GIWA_EXPLORER_URL = 'https://sepolia-explorer.giwa.io'
export const TOKEN_DECIMALS = 9
export const QUOTE_DECIMALS = 18

/** The pinned deployment catalog of the installed SDK (GIWA Sepolia, auto-route generation). */
export function getDeploymentCatalog() {
  return giwaSepoliaAutoRouteDeploymentCatalog
}

const deployment = getDeploymentFromCatalog(getDeploymentCatalog(), GIWA_CHAIN_ID)
if (!deployment) throw new Error('The pinned Ammora catalog has no GIWA Sepolia (91342) deployment')
if (deployment.chain.id !== GIWA_CHAIN_ID) throw new Error('Unexpected chain in the pinned Ammora catalog')
if (deployment.contracts.launch.protocolVersion !== 4) {
  throw new Error('GIWA Forge requires the V4 Launch deployment')
}

export const DEPLOYMENT = deployment
export const LAUNCH = deployment.contracts.launch

export const CORE: AmmoraV4CoreAddresses = {
  configRegistry: LAUNCH.configRegistry,
  launchFactory: LAUNCH.factory,
  graduationAdapter: LAUNCH.graduationAdapter,
  feePolicy: LAUNCH.feePolicy,
}

/** The quote asset every launch curve in this release settles in (WETH). */
export const WETH: Address = deployment.contracts.tokens.wrappedNative

export const giwaSepolia = defineChain({
  id: GIWA_CHAIN_ID,
  name: 'GIWA Sepolia',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [GIWA_RPC_URL] } },
  blockExplorers: { default: { name: 'GIWA Explorer', url: GIWA_EXPLORER_URL } },
  testnet: true,
})

/** Chain-less client: the SDK expects a plain PublicClient. */
export const publicClient = createPublicClient({ transport: http(GIWA_RPC_URL) })

export const explorerAddress = (address: string) => `${GIWA_EXPLORER_URL}/address/${address}`
export const explorerTx = (hash: string) => `${GIWA_EXPLORER_URL}/tx/${hash}`

export const wethAbi = [
  { type: 'function', name: 'deposit', stateMutability: 'payable', inputs: [], outputs: [] },
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const
