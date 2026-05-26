import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scan } from "../src/scanner/index.js";
import { parsePackageLock } from "../src/scanner/packageLock.js";
import { readJsonFile } from "../src/utils/fs.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const minimalDir = path.join(__dirname, "fixtures/minimal");
const horrorDir = path.join(__dirname, "fixtures/horror");

describe("parsePackageLock", () => {
  it("parses lockfile v3 packages map", async () => {
    const lock = await readJsonFile(path.join(minimalDir, "package-lock.json"));
    const parsed = parsePackageLock(lock);
    expect(parsed.lockfileVersion).toBe(3);
    expect(parsed.rootDirectDeps.map((d) => d.name).sort()).toEqual(
      ["debug", "left-pad", "lodash"].sort()
    );
    expect(parsed.packages.some((p) => p.name === "lodash" && p.version === "4.17.21")).toBe(
      true
    );
  });
});

describe("scan", () => {
  it("scans minimal fixture with expected counts", async () => {
    const result = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    expect(result.packageManager).toBe("npm");
    expect(result.ecosystem).toBe("javascript");
    expect(result.confidence).toBe("high");
    expect(result.supportedFeatures.transitiveDependencies).toBe(true);
    expect(result.rootName).toBe("minimal-fixture");
    expect(result.summary.directCount).toBe(2);
    expect(result.summary.devCount).toBe(1);
    expect(result.summary.duplicates.some((d) => d.name === "lodash")).toBe(true);
    expect(result.summary.installScriptPackages.some((p) => p.name === "left-pad")).toBe(true);
    expect(result.summary.staleHeuristic.some((p) => p.name === "request")).toBe(true);
    expect(result.generatedAt).toBe("2020-01-01T00:00:00.000Z");
  });

  it("flags typo-like package names", async () => {
    const result = await scan({
      cwd: horrorDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const loddash = result.summary.suspiciousPackages.find((p) => p.name === "loddash");
    expect(loddash).toBeDefined();
    expect(loddash?.reasons.some((r) => r.includes("lodash"))).toBe(true);
  });

  it("is deterministic for the same fixture", async () => {
    const a = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const b = await scan({
      cwd: minimalDir,
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
