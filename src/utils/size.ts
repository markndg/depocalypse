import { promises as fs } from "node:fs";
import path from "node:path";

/**
 * Format a byte count into a short, friendly string.
 * Always uses base-1024 (KiB/MiB/GiB) and rounds to two significant places.
 */
export function formatBytes(bytes: number | undefined | null): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return "?";
  if (bytes < 0) return "?";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  if (unit === 0) return `${value.toFixed(0)} ${units[unit]}`;
  return `${value < 10 ? value.toFixed(2) : value.toFixed(1)} ${units[unit]}`;
}

/**
 * Walk a directory tree and sum apparent file sizes.
 *
 * - Skips symlinks (avoids cycles).
 * - Skips errors silently (best-effort: a partial sum is still useful).
 */
export async function dirSize(dir: string): Promise<number> {
  let total = 0;
  const stack: string[] = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries;
    try {
      entries = await fs.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          const s = await fs.stat(full);
          total += s.size;
        } catch {
          // ignore unreadable files
        }
      }
    }
  }
  return total;
}
