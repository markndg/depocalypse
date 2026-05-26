import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: { cli: "src/cli.ts" },
    format: ["esm"],
    target: "node18",
    platform: "node",
    splitting: false,
    clean: true,
    sourcemap: true,
    dts: false,
    shims: true,
    banner: { js: "#!/usr/bin/env node" },
    outExtension() {
      return { js: ".js" };
    },
  },
  {
    entry: { index: "src/index.ts" },
    format: ["esm"],
    target: "node18",
    platform: "node",
    splitting: false,
    clean: false,
    sourcemap: true,
    dts: true,
    shims: true,
    outExtension() {
      return { js: ".js" };
    },
  },
]);
