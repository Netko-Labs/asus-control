import type { PowerMode, PowerState } from "@dashi/applet";
import { Hardware, type Recipe } from "../src/hardware.ts";
import { Library } from "../src/library.ts";
import { type DashiPower, Live } from "../src/live.ts";
import { Slash } from "../src/slash.ts";
import { fakeBus, G14_DESCRIBE } from "./fake.ts";

export const plan = {
  automaticPlugged: "balanced",
  automaticBattery: "low-power",
  recipeSet: "everyday",
  boostGames: true,
  chargeLimit: 80,
  fullChargeOnce: false,
  fullBy: "07:30",
  fullByDays: "daily",
  keyboardIdlePlugged: 0,
  keyboardIdleBattery: 30,
} as const;
const presets = (value: number) => ({ "ppt-spl": value, "ppt-sppt": value + 5, "ppt-fppt": value + 15 });
export function desk() {
  return structuredClone({
    ...G14_DESCRIBE,
    knobs: {
      ...G14_DESCRIBE.knobs,
      "ppt-fppt": { value: 80, min: 35, max: 80 },
      "cpu-max-freq": { value: 0, min: 650000, max: 5100000 },
      "gpu-mux": { value: 1, min: 0, max: 1, pendingReboot: false },
      "nv-dynamic-boost": { value: 25, min: 0, max: 25 },
      "nv-temp-target": { value: 87, min: 75, max: 87 },
    },
    recipeSets: {
      everyday: {
        "low-power": { plugged: presets(20), battery: { ...presets(20), boost: false } },
        balanced: { plugged: presets(35), battery: presets(25) },
        performance: { plugged: presets(50), battery: { ...presets(35), "platform-profile": "balanced" } },
      },
    },
  });
}

export async function rig(library = new Library()) {
  const settings = desk();
  const { bus, calls, slash } = fakeBus(settings);
  const hardware = new Hardware(bus);
  const writes: Recipe[] = [];
  const { knobs } = settings;
  const original = hardware.setMany.bind(hardware);
  hardware.setMany = async (values) => {
    await original(values);
    writes.push(values);
    for (const [name, value] of Object.entries(values)) {
      const knob = Object.entries(knobs).find(([id]) => id === name)?.[1];
      if (knob) knob.value = value;
    }
  };
  const live = new Live(
    hardware,
    new Slash(bus),
    () => [],
    () => true,
    library,
  );
  const power: PowerState = {
    mode: "balanced",
    choice: "automatic",
    automatic: true,
    why: "Plugged in",
    available: ["low-power", "balanced", "performance"],
    failed: false,
    plan: { ...plan },
    recipeRevision: 1,
    column: "plugged",
  };
  let hear: (power: PowerState | null) => void = () => {};
  const update = (next: Partial<PowerState>) => {
    Object.assign(power, next);
    hear({ ...power });
  };
  const swap = (mode: PowerMode, column: "plugged" | "battery", revision: number | null) => update({ mode, column, recipeRevision: revision });
  const dashi: DashiPower = {
    get powerMode() {
      return { ...power };
    },
    onPowerMode: (listener) => {
      const last = hear;
      hear = (state) => {
        last(state);
        listener(state);
      };
      return () => {
        hear = last;
      };
    },
    choosePowerMode(choice, patch) {
      const merged = { ...power.plan, ...patch };
      const mode = choice === "automatic" ? ((power.column === "plugged" ? merged.automaticPlugged : merged.automaticBattery) ?? "balanced") : choice;
      update({ choice, mode, plan: merged, recipeRevision: (power.recipeRevision ?? 0) + 1 });
      return true;
    },
  };
  live.followPower(dashi);
  await live.tick();
  return { live, hardware, settings, dashi, power, swap, update, calls, writes, slash };
}
