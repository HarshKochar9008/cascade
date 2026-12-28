#!/usr/bin/env bash
# Build, deploy the Cascade pool contract to Stellar testnet, and print the ids the frontend needs.
#
# Prereqs: rustc + wasm32 target + stellar CLI (see README), and a funded
# testnet identity. Create one once with:
#   stellar keys generate --global deployer --network testnet --fund
set -euo pipefail

NETWORK="${NETWORK:-testnet}"
SOURCE="${SOURCE:-deployer}"
WASM="target/wasm32v1-none/release/cascade_pool.wasm"

echo "==> Building optimized Wasm"
stellar contract build
# Optional size optimization (ignored if wasm-opt isn't installed):
stellar contract optimize --wasm "$WASM" 2>/dev/null || true

echo "==> Deploying to $NETWORK"
CONTRACT_ID=$(stellar contract deploy \
  --wasm "$WASM" \
  --source "$SOURCE" \
  --network "$NETWORK")

echo "==> Resolving native XLM asset contract (SAC) id"
TOKEN_ID=$(stellar contract id asset --asset native --network "$NETWORK")

echo ""
echo "============================================================"
echo " Cascade pool contract deployed."
echo "   CONTRACT_ID = $CONTRACT_ID"
echo "   TOKEN_ID    = $TOKEN_ID  (native XLM)"
echo "============================================================"
echo ""
echo "Write these into frontend/.env:"
echo "   VITE_CONTRACT_ID=$CONTRACT_ID"
echo "   VITE_TOKEN_ID=$TOKEN_ID"
echo "   VITE_RPC_URL=https://soroban-testnet.stellar.org"
echo "   VITE_NETWORK_PASSPHRASE=Test SDF Network ; September 2015"
