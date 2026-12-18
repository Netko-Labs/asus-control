/**
 * The documented config.json is a flat set of mode-suffixed fields.
 * Use only keys with a local equivalent. Do not run actions or load paths.
 */
import type { PowerMode } from "@dashi/applet";
import type { Point, Recipe } from "./hardware.ts";
import { chosenMode } from "./modes.ts";
import { checkedCurve, FORMAT, type Profile, parseProfile, profileName, type Review, slot, type Target } from "./profiles.ts";
import { type Column, effective } from "./recipes.ts";

const modes: PowerMode[] = ["balanced", "performance", "low-power"];
const sourceKey = /^(?:mode_base|auto_boost|auto_apply_power|limit_total|gpu_power|gpu_boost|gpu_temp|fan_profile_cpu|fan_profile_gpu|auto_apply)_(\d{1,2})$/;
const GPU = [
  ["gpu_power", "nv-tgp"],
  ["gpu_boost", "nv-dynamic-boost"],
  ["gpu_temp", "nv-temp-target"],
] as const;

function integer(fields: Record<string, unknown>, key: string): number | undefined {
  const value = fields[key];
  const raw = typeof value === "string" && /^(?:-1|[0-9]{1,7})$/.test(value) ? Number(value) : value;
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
  if (
    ids.size === 0 &&
    fields.performance_mode === undefined &&
    fields.charge_limit === undefined &&
    fields.performance_0 === undefined &&
    fields.performance_1 === undefined
  )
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
  if (power?.plan) {
    for (const source of sources) {
      const id = integer(fields, source === "plugged" ? "performance_1" : "performance_0");
      if (id === undefined) continue;
      const base = id < 3 ? id : integer(fields, `mode_base_${id}`);
      const mode = base === undefined ? undefined : modes[base];
      if (!mode) continue;
      item.plan = { ...item.plan, [source === "plugged" ? "automaticPlugged" : "automaticBattery"]: mode };
      item.choice = "automatic";
      if (id >= 3) addMode(item, fields, id, mode, [source]);
      imported = true;
    }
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
      "Active limits, fan curves, CPU boost, GPU power and temperature, cable modes and charge limit carry over. Windows boost levels become on or off.",
      "Voltage, clock offsets, GPU switching, key bindings, actions and other Windows options stay out.",
    ],
  };
}

/** G-Helper stores an eight-byte temperature table followed by eight
 * percentages. Quantisation is limited to the exported copy. */
export function windowsCurve(points: Point[]): string {
  const safe = checkedCurve(points);
  return [...safe.map(([t]) => t), ...safe.map(([, pwm]) => Math.round((pwm * 100) / 255))].map((n) => n.toString(16).toUpperCase().padStart(2, "0")).join("-");
}

type Fields = Record<string, string | number>;
function encodeMode(output: Fields, id: number, recipe: Recipe, fans: Record<string, Point[]>) {
  const put = (key: string, value: number | string) => {
    output[`${key}_${id}`] = value;
  };
  const limit = recipe["ppt-spl"];
  if (typeof limit === "number") {
    const slow = recipe["ppt-sppt"];
    const fast = recipe["ppt-fppt"];
    put("limit_total", limit);
    put("limit_slow", typeof slow === "number" ? slow : limit);
    put("limit_fast", typeof fast === "number" ? fast : typeof slow === "number" ? slow : limit);
    put("auto_apply_power", 1);
  }
  if (typeof recipe.boost === "boolean") put("auto_boost", recipe.boost ? 1 : 0);
  for (const [field, key] of GPU) {
    const value = recipe[key];
    if (typeof value === "number") put(field, value);
  }
  for (const fan of ["cpu", "gpu"]) {
    const points = fans[fan];
    if (points) {
      put(`fan_profile_${fan}`, windowsCurve(points));
      put("auto_apply", 1);
    }
  }
}

/** One source, three mode records. G-Helper shares values between power
 * sources. Never silently collapse both columns or emit executable settings. */
export function toGhelper(value: Profile, target: Target, source: Column): string {
  const profile = parseProfile(value, target);
  const { machine, power } = target;
  const set = profile.plan?.recipeSet === undefined ? power?.plan?.recipeSet : profile.plan.recipeSet;
  const defaults = set ? (machine.recipeSets[set] ?? null) : machine.recipes;
  const selected = profile.choice !== "automatic" ? profile.choice : source === "plugged" ? profile.plan?.automaticPlugged : profile.plan?.automaticBattery;
  const output: Fields = { model: profile.model };
  if (selected) {
    output.performance_mode = modes.indexOf(selected);
    if (profile.choice === "automatic") output[source === "plugged" ? "performance_1" : "performance_0"] = output.performance_mode;
  }
  const charge = profile.plan?.chargeLimit ?? profile.devices["charge-limit"];
  if (typeof charge === "number") output.charge_limit = charge;
  for (const [id, mode] of modes.entries()) {
    const recipe = effective(mode, source, defaults, profile.edits, machine.knobs);
    encodeMode(output, id, recipe, profile.fans[slot(mode, source)] ?? {});
  }
  if (Object.keys(output).length === 1) throw new Error("There are no compatible settings for this source.");
  return JSON.stringify(output);
}
