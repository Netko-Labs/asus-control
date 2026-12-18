import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GraphicsInfo } from "@dashi/applet";
import { type Aura, hex, INITIAL_EFFECT, parseAura } from "../src/aura.ts";
import { packHealth, validTime } from "../src/battery.ts";
import { parseProfile } from "../src/profiles.ts";
import { defaultsFor, edit, effective } from "../src/recipes.ts";
import { cardStatus, graphicsOptions } from "../src/ui/graphics.tsx";
import { limitsFor } from "../src/ui/power.tsx";
import { rig } from "./profile-kit.ts";

test("the actual preset, current power source and neighboring limits constrain each editor", async () => {
  const { live, swap } = await rig();
  const { machine, power } = live.target();
  const defaults = defaultsFor(machine, power);
  const limits = effective("balanced", "plugged", defaults, {}, machine.knobs);
  expect(limits["ppt-spl"]).toBe(35);
  expect(limitsFor("ppt-spl", { value: 35, min: 15, max: 80 }, limits)).toEqual([15, 40]);
  expect(limitsFor("ppt-sppt", { value: 40, min: 25, max: 80 }, limits)).toEqual([35, 50]);
  expect(limitsFor("ppt-fppt", { value: 50, min: 35, max: 80 }, limits)).toEqual([40, 80]);
  expect(limitsFor("nv-tgp", { value: 95, min: 80, max: 95 }, limits)).toEqual([80, 95]);
  const custom = edit({}, "performance", "battery", "cpu-max-freq", 0, defaults);
  swap("performance", "battery", 2);
  await live.tick();
  const lower = effective("performance", "battery", defaults, custom, machine.knobs);
  expect(lower).toMatchObject({ "platform-profile": "balanced", "ppt-spl": 35, "cpu-max-freq": 0 });
});

test("integrated cannot be picked with a display or an app on the dedicated GPU", () => {
  const gpu: GraphicsInfo = { switchable: true, choice: "hybrid", display: false, inUse: false, current: "hybrid", status: "awake" };
  expect(graphicsOptions(gpu)).toHaveLength(4);
  for (const patch of [{ display: true }, { inUse: true }]) {
    const next = { ...gpu, ...patch };
    expect(graphicsOptions(next).map((x) => x.value)).toEqual(["automatic", "smart", "hybrid"]);
    expect(cardStatus(next)).toContain("before choosing Integrated");
  }
  expect(cardStatus({ ...gpu, status: "lost" })).toContain("restart");
});

test("battery health matches comparable units and ignores external batteries", () => {
  const root = mkdtempSync(join(tmpdir(), "asus-battery-"));
  const add = (name: string, files: Record<string, string>) => {
    mkdirSync(join(root, name), { recursive: true });
    for (const [key, value] of Object.entries(files)) writeFileSync(join(root, name, key), value);
  };
  try {
    expect(packHealth(root)).toBeNull();
    add("BAT0", { type: "Battery", scope: "Device", cycle_count: "5" });
    add("BAT1", { type: "Battery", energy_full: "520", charge_full_design: "600", cycle_count: "0" });
    expect(packHealth(root)).toEqual({ capacity: null, cycles: 0 });
    add("BAT1", { charge_full: "547", cycle_count: "51" });
    expect(packHealth(root)).toEqual({ capacity: 91, cycles: 51 });
    add("BAT1", { energy_full_design: "540" });
    expect(packHealth(root)?.capacity).toBe(96);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  expect(["08:00", "23:59", "00:00"].every(validTime)).toBe(true);
  expect(["", "1:30", "22:60", "24:00", "8am"].some(validTime)).toBe(false);
});

test("keyboard effects validate all fields before touching a controller", async () => {
  const { live, settings, calls } = await rig();
  const first = live.capture("Daily");
  const packet: Aura = { ...INITIAL_EFFECT, primary: [16, 2, 255], mode: "breathe" };
  expect(hex(packet.primary)).toBe("#1002FF");
  expect(parseProfile(first, live.target()).aura).toBeUndefined();
  expect(() => parseProfile({ ...first, aura: packet }, live.target())).toThrow("unavailable");
  for (const patch of [
    { op: 212 },
    { mode: "stars" },
    { primary: [0, 1, 300] },
    { secondary: [1, 2.2, 3] },
    { speed: 0 },
    { direction: "auto" },
    { primary: "blue" },
  ])
    expect(parseAura({ ...packet, ...patch })).toBeNull();
  Object.assign(settings.lighting, { aura: true });
  await live.tick();
  await expect(live.applyProfile({ ...first, aura: packet })).rejects.toThrow("Choose an effect");
  expect(calls.filter((x) => x[4] === "SetAura")).toHaveLength(0);
  await live.setAura(packet);
  const next = live.capture("Lights");
  expect(next.aura).toEqual(packet);
  await live.applyProfile({ ...next, aura: INITIAL_EFFECT });
  expect(live.capture("Check").aura).toEqual(INITIAL_EFFECT);
  const prior = live.library.previous(live.target());
  expect(prior?.aura).toEqual(packet);
  if (!prior) throw new Error("missing undo");
  await live.applyProfile(prior);
  expect(live.capture("Check").aura).toEqual(packet);
  expect(calls.filter((x) => x[4] === "SetAura")).toHaveLength(3);
});
