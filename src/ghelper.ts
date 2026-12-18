/**
 * The documented config.json is a flat set of mode-suffixed fields.
 * Use only keys with a local equivalent. Do not run actions or load paths.
 */
import type { PowerMode } from "@dashi/applet";
import type { Point, Recipe } from "./hardware.ts";
import { chosenMode } from "./modes.ts";
import { checkedCurve, FORMAT, type Profile, parseProfile, profileName, type Review, slot, type Target } from "./profiles.ts";
import type { Column } from "./recipes.ts";

const modes: PowerMode[] = ["balanced", "performance", "low-power"];
const sourceKey = /^(?:mode_base|auto_boost|auto_apply_power|limit_total|gpu_power|gpu_boost|gpu_temp|fan_profile_cpu|fan_profile_gpu|auto_apply)_(\d{1,2})$/;
const GPU = [
  ["gpu_power", "nv-tgp"],
  ["gpu_boost", "nv-dynamic-boost"],
  ["gpu_temp", "nv-temp-target"],
] as const;

function integer(fields: Record<string, unknown>, key: string): number | undefined {
  const raw = fields[key];
  if (raw === undefined || raw === -1) return;
  if (typeof raw !== "number" || !Number.isSafeInteger(raw) || raw < 0) throw new Error(`Invalid G-Helper field “${key}”.`);
  return raw;
}

export function ghelperCurve(raw: unknown): Point[] {
  if (typeof raw !== "string" || !/^(?:[0-9a-f]{2}-){15}[0-9a-f]{2}$/i.test(raw)) throw new Error("Invalid G-Helper fan curve.");
  const bytes = raw.split("-").map((part) => Number.parseInt(part, 16));
  return checkedCurve(bytes.slice(0, 8).map((t, index) => [t, Math.round((Number(bytes[index + 8]) * 255) / 100)]));
}

function decodeMode(fields: Record<string, unknown>, id: number): { recipe: Recipe; fans: Record<string, Point[]> } {
  const get = (key: string) => integer(fields, `${key}_${id}`);
  const recipe: Recipe = {};
  const fans: Record<string, Point[]> = {};
  if (get("auto_apply_power") === 1) {
    const spl = get("limit_total");
    if (spl !== undefined) {
      const slow = get("limit_slow") ?? spl;
      recipe["ppt-spl"] = spl;
      recipe["ppt-sppt"] = slow;
      recipe["ppt-fppt"] = get("limit_fast") ?? slow;
    }
  }
  const boost = get("auto_boost");
  if (boost !== undefined) {
    if (boost > 6) throw new Error("Unknown Windows boost policy.");
    recipe.boost = boost > 0;
  }
  for (const [field, key] of GPU) {
    const n = get(field);
    if (n !== undefined) recipe[key] = n;
  }
  if (get("auto_apply") === 1) {
    for (const fan of ["cpu", "gpu"]) {
      const raw = fields[`fan_profile_${fan}_${id}`];
      if (raw !== undefined && raw !== "") fans[fan] = ghelperCurve(raw);
    }
  }
  return { recipe, fans };
}

function addMode(item: Profile, fields: Record<string, unknown>, id: number, mode: PowerMode, sources: readonly Column[]): boolean {
  const { recipe, fans } = decodeMode(fields, id);
  if (!Object.keys(recipe).length && !Object.keys(fans).length) return false;
  for (const source of sources) {
    if (Object.keys(recipe).length) {
      const columns = item.edits[mode] ?? { plugged: {}, battery: {} };
      item.edits[mode] = { ...columns, [source]: recipe };
    }
    if (Object.keys(fans).length) item.fans[slot(mode, source)] = fans;
  }
  return true;
}

/** A Windows mode has no cable column. The person can explicitly include battery before importing. */
export function fromGhelper(fields: Record<string, unknown>, target: Target, sources: readonly Column[] = ["plugged"]): Review {
  const ids = new Set<number>();
  for (const key of Object.keys(fields)) {
    const match = sourceKey.exec(key);
    if (match) ids.add(Number(match[1]));
  }
  if (ids.size === 0 && fields.performance_mode === undefined && fields.charge_limit === undefined)
    throw new Error("Choose an ASUS Control profile or G-Helper config.json.");
  if (ids.size > 24 || sources.length === 0) throw new Error("Choose up to 24 modes and at least one power source.");
  const { machine, power } = target;
  const model = machine.model ?? machine.product;
  if (!model || (typeof fields.model === "string" && !fields.model.includes(model))) throw new Error("Check the laptop model before importing.");
  const current = integer(fields, "performance_mode");
  const limit = integer(fields, "charge_limit");
  const initial = chosenMode(machine.knobs["platform-profile"], power);
  if (!initial) throw new Error("Power modes are unavailable.");
  const item: Profile = {
    format: FORMAT,
    version: 1,
    name: "G-Helper",
    model,
    choice: current !== undefined ? (modes[current] ?? initial) : initial,
    devices: {},
    edits: {},
    fans: {},
  };
  if (limit !== undefined) {
    if (power?.plan) item.plan = { chargeLimit: limit, fullChargeOnce: false };
    else item.devices["charge-limit"] = limit;
  }
  let imported = limit !== undefined || (current !== undefined && modes[current] !== undefined);
  for (const [id, mode] of modes.entries()) {
    if (addMode(item, fields, id, mode, sources)) imported = true;
  }
  const profiles: Profile[] = [];
  if (imported) profiles.push(parseProfile(item, target));
  for (const id of ids) {
    if (id < 3) continue;
    const base = integer(fields, `mode_base_${id}`);
    const mode = base === undefined ? null : modes[base];
    if (!mode) continue;
    const name = profileName(fields[`mode_name_${id}`] ?? `Custom ${id}`);
    const variant: Profile = { ...item, choice: mode, name, edits: { ...item.edits }, fans: { ...item.fans } };
    if (addMode(variant, fields, id, mode, sources)) profiles.push(parseProfile(variant, target));
  }
  if (!profiles.length) throw new Error("No enabled G-Helper settings match this laptop.");
  return {
    profiles,
    notes: [
      "G-Helper uses one set of values per mode. Choose which power sources should receive it.",
      "Only active limits, fan curves, CPU boost, GPU power and temperature, mode and charge limit carry over. Windows boost levels become on or off.",
      "Voltage, clock offsets, GPU switching, key bindings, actions and other Windows options stay out.",
    ],
  };
}
