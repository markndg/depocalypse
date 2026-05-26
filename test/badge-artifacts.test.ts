import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildProgram } from "../src/cli.js";

/**
 * End-to-end tests for the v4 dual-size badge artefact set.
 *
 * Each test scans a tiny fixture in a tmpdir, runs a real CLI
 * command, and asserts on the on-disk SVG output.
 */

async function mkProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "depocalypse-badge-"));
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({ name: "tiny", version: "1.0.0", dependencies: {} }, null, 2)
  );
  await writeFile(
    join(dir, "package-lock.json"),
    JSON.stringify(
      {
        name: "tiny",
        version: "1.0.0",
        lockfileVersion: 3,
        requires: true,
        packages: {
          "": { name: "tiny", version: "1.0.0" },
        },
      },
      null,
      2
    )
  );
  return dir;
}

async function runCli(argv: string[]): Promise<void> {
  const program = buildProgram();
  // Silence stdout for cleaner test logs.
  const realOut = process.stdout.write.bind(process.stdout);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process.stdout as any).write = () => true;
  try {
    await program.parseAsync(["node", "depocalypse", ...argv]);
  } finally {
    process.stdout.write = realOut;
  }
}

describe("badge artefact layout (CLI integration)", () => {
  let project: string;
  let outDir: string;

  beforeAll(async () => {
    project = await mkProject();
    outDir = join(project, "depocalypse-report");
  });

  afterAll(async () => {
    await rm(project, { recursive: true, force: true });
  });

  it("`depocalypse badge` writes badges/readme.svg and horror-badge.svg", async () => {
    await runCli(["badge", "--cwd", project, "--output", outDir, "--no-fun"]);
    const readme = await readFile(join(outDir, "badges", "readme.svg"), "utf8");
    const legacy = await readFile(join(outDir, "horror-badge.svg"), "utf8");
    expect(readme).toContain('width="420"');
    expect(readme).toContain('height="120"');
    // horror-badge.svg MUST equal readme.svg byte-for-byte — this is the
    // README compatibility contract.
    expect(legacy).toBe(readme);
  });

  it("`depocalypse badge` on a hero score also writes the atlas PNG", async () => {
    // The tiny fixture has zero dependencies → score 0 → Cornetto Clean,
    // which is a hero classification covered by the bundled atlas.
    await runCli(["badge", "--cwd", project, "--output", outDir, "--no-fun"]);
    const pngBuf = await readFile(join(outDir, "badges", "readme.png"));
    // First 8 bytes of a PNG: 89 50 4E 47 0D 0A 1A 0A
    expect(pngBuf.subarray(0, 4).toString("hex")).toBe("89504e47");
    expect(pngBuf.length).toBeGreaterThan(1000);
    // Legacy horror-badge.png slot must mirror the primary PNG.
    const legacyPng = await readFile(join(outDir, "horror-badge.png"));
    expect(legacyPng.equals(pngBuf)).toBe(true);
  });

  it("`depocalypse badge --svg` skips the atlas PNG entirely", async () => {
    // Clean slate: delete any leftover .png so we can assert absence.
    await rm(join(outDir, "badges", "readme.png"), { force: true });
    await rm(join(outDir, "horror-badge.png"), { force: true });
    await runCli(["badge", "--svg", "--cwd", project, "--output", outDir, "--no-fun"]);
    const svg = await readFile(join(outDir, "badges", "readme.svg"), "utf8");
    expect(svg).toContain('width="420"');
    let pngExists = true;
    try {
      await readFile(join(outDir, "badges", "readme.png"));
    } catch {
      pngExists = false;
    }
    expect(pngExists).toBe(false);
  });

  it("`depocalypse badge --png` succeeds for hero scores", async () => {
    await runCli(["badge", "--png", "--cwd", project, "--output", outDir, "--no-fun"]);
    const png = await readFile(join(outDir, "badges", "readme.png"));
    expect(png.subarray(0, 4).toString("hex")).toBe("89504e47");
  });

  it("`depocalypse badge --poster` writes badges/poster.svg at 1200×300", async () => {
    await runCli(["badge", "--poster", "--cwd", project, "--output", outDir, "--no-fun"]);
    const poster = await readFile(join(outDir, "badges", "poster.svg"), "utf8");
    expect(poster).toContain('width="1200"');
    expect(poster).toContain('height="300"');
  });

  it("`depocalypse badges` writes readme.svg + poster.svg + badges.json", async () => {
    await runCli(["badges", "--cwd", project, "--output", outDir, "--no-fun"]);
    const readme = await readFile(join(outDir, "badges", "readme.svg"), "utf8");
    const poster = await readFile(join(outDir, "badges", "poster.svg"), "utf8");
    const json = JSON.parse(
      await readFile(join(outDir, "badges.json"), "utf8")
    );
    expect(readme).toContain('width="420"');
    expect(poster).toContain('width="1200"');
    expect(json.schemaVersion).toBe(1);
    expect(Array.isArray(json.achievements)).toBe(true);
  });

  it("locked achievements DO NOT get polished SVGs by default", async () => {
    await runCli(["badges", "--cwd", project, "--output", outDir, "--no-fun"]);
    const json = JSON.parse(
      await readFile(join(outDir, "badges.json"), "utf8")
    );
    const lockedSampled = json.achievements
      .filter((a: { earned: boolean }) => !a.earned)
      .slice(0, 3);
    expect(lockedSampled.length).toBeGreaterThan(0);
    for (const a of lockedSampled) {
      const file = join(outDir, "badges", `achievement-${a.id}.svg`);
      let exists = true;
      try {
        await readFile(file, "utf8");
      } catch {
        exists = false;
      }
      // Tiny fixture earns nothing, but locked SVGs should be skipped
      // unless --include-locked is passed.
      expect(exists).toBe(false);
    }
  });

  it("`depocalypse badges --include-locked` writes locked README badges too", async () => {
    await runCli([
      "badges",
      "--include-locked",
      "--cwd",
      project,
      "--output",
      outDir,
      "--no-fun",
    ]);
    const json = JSON.parse(
      await readFile(join(outDir, "badges.json"), "utf8")
    );
    const sample = json.achievements
      .filter((a: { earned: boolean }) => !a.earned)
      .slice(0, 1);
    expect(sample.length).toBeGreaterThan(0);
    for (const a of sample) {
      const file = join(outDir, "badges", `achievement-${a.id}.svg`);
      const svg = await readFile(file, "utf8");
      expect(svg).toContain('width="420"');
      expect(svg).toContain("[ LOCKED ]");
    }
  });

  it("`depocalypse badges --readme` markdown points at badges/readme.svg", async () => {
    const realOut = process.stdout.write.bind(process.stdout);
    const chunks: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (process.stdout as any).write = (chunk: string | Uint8Array) => {
      chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString());
      return true;
    };
    try {
      const program = buildProgram();
      await program.parseAsync([
        "node",
        "depocalypse",
        "badges",
        "--readme",
        "--cwd",
        project,
        "--output",
        outDir,
        "--no-fun",
      ]);
    } finally {
      process.stdout.write = realOut;
    }
    const out = chunks.join("");
    // For a hero score (score 0) the primary is the PNG.
    expect(out).toContain("depocalypse-report/badges/readme.png");
    expect(out.toLowerCase()).not.toContain("badges/main.svg");
  });

  it("`depocalypse badges --all-classifications` extracts PNGs for hero scores + SVGs for the rest", async () => {
    await runCli([
      "badges",
      "--all-classifications",
      "--cwd",
      project,
      "--output",
      outDir,
      "--no-fun",
    ]);
    const badgesDir = join(outDir, "badges");
    // Hero classifications get both .svg AND .png.
    const heroPng = await readFile(join(badgesDir, "score-000-cornetto-clean.png"));
    expect(heroPng.subarray(0, 4).toString("hex")).toBe("89504e47");
    const heroSvg = await readFile(join(badgesDir, "score-000-cornetto-clean.svg"), "utf8");
    expect(heroSvg).toContain('width="420"');
    // Beyond Repair has a flat slug and should also get a PNG.
    const beyondPng = await readFile(join(badgesDir, "beyond-repair.png"));
    expect(beyondPng.subarray(0, 4).toString("hex")).toBe("89504e47");
    // A non-hero score (score 50 — "Killer Dress") must still produce
    // an SVG fallback even though no PNG exists.
    const nonHeroSvg = await readFile(join(badgesDir, "score-050-killer-dress.svg"), "utf8");
    expect(nonHeroSvg).toContain('width="420"');
    let nonHeroPngExists = true;
    try {
      await readFile(join(badgesDir, "score-050-killer-dress.png"));
    } catch {
      nonHeroPngExists = false;
    }
    expect(nonHeroPngExists).toBe(false);
  });
});
