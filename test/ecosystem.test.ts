import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  detectEcosystems,
  normalizeEcosystemId,
  pickPrimary,
} from "../src/ecosystems/detect.js";
import { scanPython } from "../src/ecosystems/python/scanner.js";
import { parsePep508 } from "../src/ecosystems/python/scanner.js";
import { scanRust } from "../src/ecosystems/rust/scanner.js";
import { scanGo, parseGoMod, parseGoSum } from "../src/ecosystems/go/scanner.js";
import { scan } from "../src/scanner/index.js";
import { computeScore } from "../src/scoring/score.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtures = (name: string) => path.join(__dirname, "fixtures", name);

describe("ecosystem detection", () => {
  it("detects JavaScript in npm fixture", async () => {
    const dets = await detectEcosystems(fixtures("minimal"));
    expect(dets.some((d) => d.id === "javascript")).toBe(true);
    const primary = pickPrimary(dets);
    expect(primary?.id).toBe("javascript");
  });

  it("detects Python, Rust, and Go in their fixtures", async () => {
    const py = await detectEcosystems(fixtures("python-basic"));
    expect(py.some((d) => d.id === "python")).toBe(true);

    const rs = await detectEcosystems(fixtures("rust-basic"));
    expect(rs.some((d) => d.id === "rust")).toBe(true);
    expect(rs.find((d) => d.id === "rust")?.confidence).toBe("medium");

    const go = await detectEcosystems(fixtures("go-basic"));
    expect(go.some((d) => d.id === "go")).toBe(true);
  });

  it("normalizes CLI ecosystem aliases", () => {
    expect(normalizeEcosystemId("js")).toBe("javascript");
    expect(normalizeEcosystemId("py")).toBe("python");
    expect(normalizeEcosystemId("rs")).toBe("rust");
    expect(normalizeEcosystemId("nope")).toBeNull();
  });
});

describe("experimental scanners", () => {
  it("parses PEP 508 specs", () => {
    expect(parsePep508("django>=4.2,<5")).toEqual({ name: "django", version: "4.2" });
    expect(parsePep508("requests")).toEqual({ name: "requests", version: "*" });
  });

  it("scans python-basic with direct deps and missing signals", async () => {
    const dets = await detectEcosystems(fixtures("python-basic"));
    const det = dets.find((d) => d.id === "python")!;
    const result = await scanPython(fixtures("python-basic"), det, {
      now: "2020-01-01T00:00:00.000Z",
    });
    expect(result.ecosystem).toBe("python");
    expect(result.confidence).toBe("low");
    expect(result.summary.directCount).toBeGreaterThanOrEqual(2);
    expect(result.missingSignals.length).toBeGreaterThan(0);
    expect(result.supportedFeatures.transitiveDependencies).toBe(false);
  });

  it("scans rust-basic with lockfile packages", async () => {
    const dets = await detectEcosystems(fixtures("rust-basic"));
    const det = dets.find((d) => d.id === "rust")!;
    const result = await scanRust(fixtures("rust-basic"), det, {
      now: "2020-01-01T00:00:00.000Z",
    });
    expect(result.ecosystem).toBe("rust");
    expect(result.packageManager).toBe("cargo");
    expect(result.summary.totalUniquePackages).toBeGreaterThanOrEqual(2);
    expect(result.supportedFeatures.transitiveDependencies).toBe(true);
  });

  it("parses go.mod and go.sum", () => {
    const mod = parseGoMod(`module example.com/foo
go 1.22
require github.com/bar/baz v1.0.0 // indirect
require github.com/direct/dep v2.0.0
`);
    expect(mod.module).toBe("example.com/foo");
    expect(mod.requires.filter((r) => !r.indirect)).toHaveLength(1);
    const sums = parseGoSum(
      "github.com/foo/bar v1.0.0 h1:abc\n" +
        "github.com/foo/bar v1.0.0/go.mod h1:def\n"
    );
    expect(sums).toHaveLength(1);
    expect(sums[0]).toEqual({ name: "github.com/foo/bar", version: "v1.0.0" });
  });

  it("scans go-basic", async () => {
    const dets = await detectEcosystems(fixtures("go-basic"));
    const det = dets.find((d) => d.id === "go")!;
    const result = await scanGo(fixtures("go-basic"), det, {
      now: "2020-01-01T00:00:00.000Z",
    });
    expect(result.ecosystem).toBe("go");
    expect(result.summary.directCount).toBe(2);
    expect(result.summary.totalUniquePackages).toBeGreaterThanOrEqual(2);
  });
});

describe("confidence floor scoring", () => {
  it("does not let low-confidence scans earn Cornetto (score < 11)", async () => {
    const result = await scan({
      cwd: fixtures("python-basic"),
      noFun: true,
      measureNodeModules: false,
      ecosystem: "python",
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    expect(result.confidence).not.toBe("high");
    expect(score.total).toBeGreaterThanOrEqual(11);
    expect(score.floorApplied).toBe(true);
    expect(score.isCornettoTier).toBe(false);
  });

  it("allows perfect fixture to reach Cornetto Clean on full-confidence JS scan", async () => {
    const result = await scan({
      cwd: fixtures("perfect"),
      noFun: true,
      measureNodeModules: false,
      now: "2020-01-01T00:00:00.000Z",
    });
    const score = computeScore(result, { threshold: 80 });
    expect(result.confidence).toBe("high");
    expect(score.total).toBe(0);
    expect(score.isPerfectCornetto).toBe(true);
    expect(score.floorApplied).toBe(false);
  });
});
