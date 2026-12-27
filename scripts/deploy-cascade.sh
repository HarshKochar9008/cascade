#!/usr/bin/env bash
# Build Cascade and deploy the contract to Stellar testnet. Prints the id to
# paste into cascade/.env (VITE_CONTRACT_ID).
set -euo pipefail
NET=${1:-testnet}
stellar contract build --package cascade-stream
WASM=target/wasm32v1-none/release/cascade_stream.wasm
stellar keys generate cascade_deploy --fund --network "$NET" 2>/dev/null || true
CID=$(stellar contract deploy --wasm "$WASM" --source cascade_deploy --network "$NET")
echo "CONTRACT_ID=$CID"
echo "Native XLM SAC (testnet): CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"
