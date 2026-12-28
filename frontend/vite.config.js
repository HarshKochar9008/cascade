import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // ../shared has no node_modules; resolve its imports from this app.
  resolve: { dedupe: ["@stellar/stellar-sdk", "@stellar/freighter-api"] },
  server: { port: 5173, fs: { allow: [".", "../shared", "../cascade/src/logo.svg"] } },
});
