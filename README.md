# GIWA Forge

A dark-themed token launchpad and bonding curve simulator for GIWA Sepolia (chain 91342), built on the Ammora SDK. Preview a curve and its fee earnings, launch a token, trade it with a full transaction preview, and graduate it into a liquidity pool.

Built with [Arc Studio](https://studio.arc.io)

## What you can do

- Connect a browser wallet (MetaMask, Rabby). The app asks you to switch to GIWA Sepolia and blocks writes on any other network.
- Simulate a bonding curve with sliders for trading fee, graduation target, tokens sold, starting price and trading volume. See projected price, market cap, graduation progress and estimated fee earnings.
- Launch a token with a name, symbol, description and image. The default fee is 1.5%. If a fee is not supported, the supported presets are shown.
- Buy and sell on a curve. Before your wallet is asked to sign, a preview shows the expected output, minimum received, fee split and every wallet step.
- Follow graduation progress, see the pool once it exists, and graduate a curve that reached its target.

## Tech stack

- React 18, Vite, TypeScript, Tailwind CSS
- wagmi, viem, ConnectKit (injected wallets)
- `@ammora-protocol/sdk` 0.4.4 (pinned exactly)

## Development

Prerequisites: [Bun](https://bun.sh).

```bash
bun install
bun run dev      # http://localhost:5173
bun run check    # lint and typecheck
bunx vite build  # production build
```

### Environment variables

None.

## Notes

- Testnet only. Tokens and balances on GIWA Sepolia have no real value.
- Images you upload are shrunk and embedded in the token metadata. For large artwork, paste a hosted image URL.
- Graduated pool trading is not part of this app. After graduation, use the pool address shown in the Graduation view.
