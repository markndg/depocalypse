import { promises as fs } from "node:fs";
import path from "node:path";

export async function readJsonFile<T = unknown>(file: string): Promise<T> {
  const raw = await fs.readFile(file, "utf8");
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Failed to parse JSON in ${file}: ${message}`);
  }
}

export async function readTextFile(file: string): Promise<string> {
  return fs.readFile(file, "utf8");
}

export async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function statSafe(p: string): Promise<{ size: number; isDir: boolean } | null> {
  try {
    const s = await fs.stat(p);
    return { size: s.size, isDir: s.isDirectory() };
  } catch {
    return null;
  }
}

export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

export async function writeFileSafe(file: string, contents: string): Promise<void> {
  await ensureDir(path.dirname(file));
  await fs.writeFile(file, contents, "utf8");
}
