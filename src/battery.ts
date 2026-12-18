/** Static pack data changes slowly. Read it when the Battery card opens. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface PackHealth {
  capacity: number | null;
  cycles: number | null;
}

function number(dir: string, name: string): number | null {
  try {
    const value = readFileSync(join(dir, name), "utf8").trim();
    const parsed = Number(value);
    return value && Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  } catch {
    return null;
  }
}

function remaining(dir: string): number | null {
  for (const unit of ["energy", "charge"]) {
    const full = number(dir, `${unit}_full`);
    const design = number(dir, `${unit}_full_design`);
    if (full !== null && full > 0 && design) return Math.round((100 * full) / design);
  }
  return null;
}

export function packHealth(root = "/sys/class/power_supply"): PackHealth | null {
  let supplies: string[];
  try {
    supplies = readdirSync(root).sort();
  } catch {
    return null;
  }
  for (const name of supplies) {
    const dir = join(root, name);
    try {
      if (readFileSync(join(dir, "type"), "utf8").trim() !== "Battery") continue;
      if (readFileSync(join(dir, "scope"), "utf8").trim() === "Device") continue;
    } catch {
      if (!/^BAT\d+$/.test(name)) continue;
    }
    const capacity = remaining(dir);
    const cycles = number(dir, "cycle_count");
    if (capacity !== null || cycles !== null) return { capacity, cycles };
  }
  return null;
}

export const validTime = (s: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s);
