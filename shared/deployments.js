// Public testnet deployments, used when no contract ids are configured.
export const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
export const TESTNET = {
  streamContract: "CBSCHDRKBSK4XIXQMECT3PK4EOXQ4KXTUNS3VUHOPNHF5ACJ5T77TJZL",
  poolContract: "CA6RJWISJIY3JH2XGXI3JU2LV3OHBRKRIT2LU25IUDVO77AGMJQFHQAP",
  token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  // Circle's test USDC: its Stellar issuer, and the contract that wraps it.
  usdc: {
    issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    contract: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  },
};

// The indexer says which contracts it follows, so the app never mixes in
// payments from another deployment. Ids start at 0 in each, so they'd clash.
export const CONTRACTS_HEADER = "X-Cascade-Contracts";
export const contractsTag = (stream, pool) => `${stream},${pool}`;
