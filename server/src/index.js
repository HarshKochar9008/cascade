import * as sdk from "@stellar/stellar-sdk";
import { createLedgerReader } from "../../shared/ledger.js";
import { config } from "./config.js";
import { openDb } from "./db.js";
import { createApi } from "./http.js";
import { createIndexer } from "./indexer.js";

const { streamContract, poolContract } = config;
const server = new sdk.rpc.Server(config.rpcUrl, { allowHttp: config.rpcUrl.startsWith("http://") });
const db = openDb(config.dbPath);
const reader = createLedgerReader({ sdk, server, streamContract, poolContract });
const indexer = createIndexer({
  db, reader, server, contracts: { streamContract, poolContract }, pollMs: config.pollMs,
});
const api = createApi({ db, status: indexer.status, lookup: indexer.lookup, ...config });

api.listen(config.port, config.host, () => {
  console.log(`Cascade API on http://${config.host}:${api.address().port}`);
  indexer.start();
});

async function shutdown() {
  api.close();
  api.closeAllConnections();
  await indexer.stop();
  db.close();
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
