/**
 * The portable format. Only user-adjustable settings cross this boundary.
 * The model, its ranges and its installed recipes come from dashi-hardware.
 * An import is data for review. No hardware writes occur in this module.
 */
import { type PowerChoice, type PowerPlan, type PowerState, parsePowerAsk } from "@dashi/applet";
import { type Aura, checkedAura } from "./aura.ts";
import { isValidCurve, TEMP_RANGE } from "./curve.ts";
import type { KnobValue, Machine, Point, Recipe, Recipes } from "./hardware.ts";
import { chosenMode, modeOptions } from "./modes.ts";
import { type Column, MODES, RECIPE_KNOBS } from "./recipes.ts";
import { SHOW_FLAGS, type SlashState } from "./slash.ts";

export const FORMAT = "dev.netko.asus.profile";
export const COLUMNS = ["plugged", "battery"] as const;
export const DEVICE_KEYS = ["kbd-backlight", "panel-overdrive", "charge-limit"] as const;
export const LIMITS = ["ppt-spl", "ppt-sppt", "ppt-fppt"] as const;
const allowed = RECIPE_KNOBS.map((x) => x.knob);

export type FanEdits = Record<string, Record<string, Point[]>>;
export interface Tuning {
  edits: Recipes;
  fans: FanEdits;
}
export interface Profile extends Tuning {
  format: typeof FORMAT;
  version: 1;
  name: string;
  model: string;
  choice: PowerChoice;
  plan?: PowerPlan;
  devices: Recipe;
  slash?: Recipe;
  aura?: Aura;
}
export interface Target {
  machine: Machine;
  slash: SlashState | null;
  power: PowerState | null;
}
export interface Review {
  profiles: Profile[];
  notes: string[];
}
export const slot = (mode: string, column: Column): string => `${mode}/${column}`;

export function object(value: unknown, label: string, keys?: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Expected an object for ${label}.`);
  const fields = Object.fromEntries(Object.entries(value));
  if (keys) for (const key of Object.keys(fields)) if (!keys.includes(key)) throw new Error(`Unknown ${label} field “${key.slice(0, 40)}”.`);
  return fields;
}

export function profileName(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 40 || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value))
    throw new Error("Use a profile name of 1 to 40 characters.");
  return value.trim();
}

export function validKnob(machine: Machine, key: string, value: unknown): value is KnobValue {
  const knob = Object.hasOwn(machine.knobs, key) ? machine.knobs[key] : undefined;
  if (!knob || typeof value !== typeof knob.value) return false;
  if (typeof value === "boolean") return true;
  if (typeof value === "string") return knob.choices?.includes(value) === true;
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return false;
  if (key === "cpu-max-freq" && value === 0) return true;
  return knob.min !== undefined && knob.max !== undefined && value >= knob.min && value <= knob.max;
}

export function checkedKnobs(value: unknown, machine: Machine, keys: readonly string[] = allowed): Recipe {
  const result: Recipe = {};
  for (const [key, n] of Object.entries(object(value, "setting", keys))) {
    if (!validKnob(machine, key, n)) throw new Error(`Unsupported setting or value for ${key}.`);
    result[key] = n;
  }
  return result;
}

export function checkLimits(recipe: Recipe): void {
  let previous = 0;
  for (const name of LIMITS) {
    const power = recipe[name];
    if (typeof power !== "number") continue;
    if (power < previous) throw new Error("Sustained power must not exceed short bursts or peak power. Check the three limits.");
    previous = power;
  }
}

export function checkedCurve(value: unknown): Point[] {
  if (!Array.isArray(value) || value.length !== 8) throw new Error("A fan curve needs eight points.");
  const points = value.map((pair: unknown): Point => {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(Number.isInteger) || pair[0] < TEMP_RANGE[0] || pair[0] > TEMP_RANGE[1])
      throw new Error("Invalid fan point.");
    return [pair[0], pair[1]];
  });
  if (!isValidCurve(points)) throw new Error("Fan temperatures must rise and speed cannot fall.");
  // A flat or nearly stationary fan at high temperatures is never a portable preset.
  if (!points.some(([temp, duty]) => temp <= 90 && duty >= 102)) throw new Error("Use at least 40% fan speed by 90 °C.");
  return points;
}

export function checkedFans(value: unknown, machine: Machine): FanEdits {
  const out: FanEdits = {};
  const slots = MODES.flatMap(({ id }) => COLUMNS.map((source) => slot(id, source)));
  const supported = machine.fans.filter((f) => f.curve).map((f) => f.id);
  for (const [where, entries] of Object.entries(object(value, "fan mode", slots))) {
    const fans = object(entries, "fan", supported);
    out[where] = Object.fromEntries(Object.entries(fans).map(([id, points]) => [id, checkedCurve(points)]));
  }
  return out;
}

export function checkedEdits(value: unknown, machine: Machine, defaults: Recipes | null): Recipes {
  const edits: Recipes = {};
  for (const [id, modes] of Object.entries(
    object(
      value,
      "mode",
      MODES.map((m) => m.id),
    ),
  )) {
    const columns = object(modes, "source", COLUMNS);
    const read = (column: Column) => {
      const picked = checkedKnobs(columns[column], machine);
      checkLimits({ ...defaults?.[id]?.[column], ...picked });
      return picked;
    };
    edits[id] = { plugged: read("plugged"), battery: read("battery") };
  }
  return edits;
}

function checkedSlash(value: unknown, slash: SlashState | null): Recipe {
  if (!slash) throw new Error("The lid light is unavailable.");
  const flags = SHOW_FLAGS.map((flag) => flag.property);
  const fields = object(value, "lid light", ["mode", "brightness", "interval", "enabled", ...flags]);
  const out: Recipe = {};
  for (const [key, n] of Object.entries(fields)) {
    if (key === "mode" && typeof n === "string" && slash.modes.includes(n)) out[key] = n;
    else if ((key === "brightness" || key === "interval") && typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= (key === "brightness" ? 255 : 5))
      out[key] = n;
    else if ((key === "enabled" || flags.some((flag) => flag === key)) && typeof n === "boolean") out[key] = n;
    else throw new Error(`Invalid lid setting “${key}”.`);
  }
  return out;
}

function checkedPlan(fields: Record<string, unknown>, target: Target): { choice: PowerChoice; plan?: PowerPlan } {
  const asked = parsePowerAsk({ type: "power", choice: fields.choice, plan: fields.plan });
  if ("error" in asked) throw new Error("The profile includes an invalid power setting.");
  const { choice, plan } = asked;
  const available = modeOptions(target.machine.knobs["platform-profile"], target.power).filter((x) => x.enabled);
  for (const mode of [choice, plan?.automaticPlugged, plan?.automaticBattery]) {
    if (mode !== undefined && !available.some((x) => x.id === mode)) throw new Error(`This laptop does not offer ${mode}.`);
  }
  if (!plan) return { choice };
  if (!target.power?.plan) throw new Error("Update Dashi to use profiles with automatic switching.");
  for (const key of ["keyboardIdleBattery", "keyboardIdlePlugged"] as const) {
    if (plan[key] !== undefined && target.power.plan[key] === undefined) throw new Error("Allow keyboard lighting to import idle timers.");
  }
  if (plan.recipeSet && !Object.hasOwn(target.machine.recipeSets, plan.recipeSet)) throw new Error("This laptop does not have those power recipes.");
  if (plan.chargeLimit !== undefined && !validKnob(target.machine, "charge-limit", plan.chargeLimit)) throw new Error("Unsupported charge limit.");
  return { choice, plan };
}

export function profileRecipes(target: Pick<Target, "machine" | "power">, plan: PowerPlan | undefined): Recipes | null {
  const set = plan?.recipeSet === undefined ? target.power?.plan?.recipeSet : plan.recipeSet;
  return set ? (target.machine.recipeSets[set] ?? null) : target.machine.recipes;
}

export function parseProfile(raw: unknown, target: Target): Profile {
  const fields = object(raw, "profile", ["format", "version", "name", "model", "choice", "plan", "devices", "edits", "fans", "slash", "aura"]);
  if (fields.format !== FORMAT || fields.version !== 1) throw new Error("This is not an ASUS Control profile version 1.");
  const { machine, slash } = target;
  const model = machine.model ?? machine.product;
  if (!model || fields.model !== model) throw new Error(`This profile was made for another model. Choose one for ${model ?? "this laptop"}.`);
  const { choice, plan } = checkedPlan(fields, target);
  const defaults = profileRecipes(target, plan);
  const devices = checkedKnobs(fields.devices, machine, DEVICE_KEYS);
  if (fields.aura !== undefined && !machine.lighting.aura) throw new Error("Keyboard effects are unavailable on this machine.");
  if (plan?.chargeLimit !== undefined && devices["charge-limit"] !== undefined) throw new Error("Set the charge limit only once.");
  return {
    format: FORMAT,
    version: 1,
    name: profileName(fields.name),
    model,
    choice,
    ...(plan ? { plan } : {}),
    devices,
    edits: checkedEdits(fields.edits, machine, defaults),
    fans: checkedFans(fields.fans, machine),
    ...(fields.aura !== undefined ? { aura: checkedAura(fields.aura) } : {}),
    ...(fields.slash !== undefined ? { slash: checkedSlash(fields.slash, slash) } : {}),
  };
}

export function snapshot(name: string, target: Target, tuning: Tuning): Profile {
  const { machine, slash, power } = target;
  const plan = power?.plan ? { ...power.plan } : undefined;
  const devices: Recipe = {};
  for (const key of DEVICE_KEYS) {
    const value = machine.knobs[key]?.value;
    if (value === undefined) continue;
    if (key === "charge-limit" && plan && typeof value === "number") {
      plan.chargeLimit ??= value;
      continue;
    }
    devices[key] = value;
  }
  const choice = chosenMode(machine.knobs["platform-profile"], power);
  const lid = slash ? { enabled: slash.enabled, mode: slash.mode, interval: slash.interval, brightness: slash.brightness, ...slash.show } : undefined;
  return parseProfile(
    {
      format: FORMAT,
      version: 1,
      name,
      model: machine.model ?? machine.product,
      choice,
      plan,
      devices,
      edits: tuning.edits,
      fans: tuning.fans,
      slash: lid,
      aura: machine.lighting.auraSettings ?? undefined,
    },
    target,
  );
}
