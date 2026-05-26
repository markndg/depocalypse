import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scan, buildGraph, explainWhy } from "../src/scanner/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const minimalDir = path.join(__dirname, "fixtures/minimal");

describe("explainWhy", () => {
  it("finds a path from root to lodash", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const graph = buildGraph(result.packages, result.edges);
    const rootPaths = result.packages.filter((p) => p.isRoot).map((p) => p.path);
    const why = explainWhy(graph, rootPaths, "lodash");
    expect(why.matches.length).toBeGreaterThan(0);
    expect(why.paths.length).toBeGreaterThan(0);
    const first = why.paths[0]!;
    expect(first[0]?.name).toBe("minimal-fixture");
    expect(first.some((s) => s.name === "lodash")).toBe(true);
  });

  it("finds why ms is included via debug", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const graph = buildGraph(result.packages, result.edges);
    const rootPaths = result.packages.filter((p) => p.isRoot).map((p) => p.path);
    const why = explainWhy(graph, rootPaths, "ms");
    expect(why.paths.some((p) => p.some((s) => s.name === "debug"))).toBe(true);
  });
});
