import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fanCurve } from "../src/controls.ts";
import { ghelperCurve, toGhelper, windowsCurve } from "../src/ghelper.ts";
import { Library, portable, review, suggestedFile } from "../src/library.ts";
import { checkedCurve, parseProfile } from "../src/profiles.ts";
import { rig } from "./profile-kit.ts";

test("a native profile round-trips all sources, both fans, lighting and power policy without any writes", async () => {
  const { live, writes, calls } = await rig();
  const before = calls.length;
  const first = live.capture("Day");
  const item = {
    ...first,
    edits: { "low-power": { plugged: { "ppt-spl": 18 }, battery: { boost: false } } },
    fans: { "balanced/plugged": { cpu: fanCurve("Quiet"), gpu: fanCurve("Max") } },
  };
  expect(review(portable(item), live.target()).profiles).toEqual([item]);
  expect(review(portable([item, first]), live.target()).profiles).toEqual([item, first]);
  expect(first).toMatchObject({
    choice: "automatic",
    plan: { chargeLimit: 80, keyboardIdleBattery: 30 },
    devices: { "kbd-backlight": 1, "panel-overdrive": false },
    slash: { enabled: true, brightness: 200 },
  });
  expect(calls.length).toBe(before);
  expect(writes).toHaveLength(0);
});

test("imports reject privileged settings, malformed data, bad ranges and the wrong model", async () => {
  const { live, writes } = await rig();
  const item = live.capture("Today");
  const edit = (key: string, value: unknown) => ({ edits: { balanced: { plugged: { [key]: value }, battery: {} } } });
  for (const next of [
    { name: "\n" },
    { name: "\u202ehello" },
    { version: 2 },
    { model: "GA402" },
    { autorun: "/bin/sh" },
    { devices: { "gpu-mux": 0 } },
    { devices: { "dgpu-disable": true } },
    { plan: { graphics: "integrated" } },
    { plan: { keyboardIdlePlugged: 50000 } },
    { plan: { fullBy: "26:00" } },
    { plan: { recipeSet: "alien" } },
    edit("gpu-mux", 1),
    edit("platform-profile", "performance"),
    edit("boost", "yes"),
    edit("epp", "unavailable"),
    edit("cpu-uv", -12),
    edit("ppt-spl", 81),
    edit("ppt-spl", 45),
    edit("cpu-max-freq", 1),
    edit("nv-dynamic-boost", 2.2),
    edit("__proto__", true),
    { slash: { mode: "unknown" } },
    { slash: { showOnBoot: 5 } },
    { fans: { "balanced/plugged": { gpu: [[20, 0]] } } },
    { fans: { "quiet/battery": {} } },
    { fans: { "balanced/plugged": { mid: fanCurve("Max") } } },
  ])
    expect(() => review(JSON.stringify({ ...item, ...next }), live.target())).toThrow();
  for (const line of ["null", "{}", "{", "[]", '{"__proto__":{"format":"x"}}', '{"format":"x","performance_mode":0}'])
    expect(() => review(line, live.target())).toThrow();
  expect(() => checkedCurve(fanCurve("Max").map(([t]) => [t, 0]))).toThrow();
  expect(() => checkedCurve(fanCurve("Max").reverse())).toThrow();
  expect(parseProfile({ ...item, ...edit("cpu-max-freq", 0) }, live.target()).edits.balanced?.plugged).toEqual({ "cpu-max-freq": 0 });
  expect(writes).toHaveLength(0);
});

test("G-Helper reads enabled fields only, previews AC by default and retains a custom mode as a separate profile", async () => {
  const { live, writes } = await rig();
  const foreign = {
    performance_mode: 0,
    auto_apply_power_0: 1,
    limit_total_0: 35,
    limit_slow_0: 40,
    limit_fast_0: 50,
    auto_boost_2: 0,
    limit_total_1: 99,
    gpu_power_1: 95,
    gpu_boost_1: 25,
    gpu_temp_1: 87,
    cpu_uv_0: -35,
    gpu_core_1: 200,
    charge_limit: 75,
    auto_apply_0: 1,
    fan_profile_cpu_0: "1E-28-32-3C-46-50-5A-64-00-0A-14-1E-28-32-50-64",
    mode_base_3: 1,
    mode_name_3: "Play",
    auto_boost_3: 1,
  };
  const text = JSON.stringify(foreign);
  const { profiles, notes } = review(text, live.target());
  expect(profiles).toHaveLength(2);
  expect(notes.length).toBeGreaterThan(0);
  const first = profiles[0];
  expect(first?.choice).toBe("balanced");
  expect(first?.plan?.chargeLimit).toBe(75);
  expect(first?.edits.balanced).toEqual({ plugged: { "ppt-spl": 35, "ppt-sppt": 40, "ppt-fppt": 50 }, battery: {} });
  expect(first?.edits.performance?.plugged).toEqual({ "nv-tgp": 95, "nv-dynamic-boost": 25, "nv-temp-target": 87 });
  expect(first?.fans["balanced/plugged"]?.cpu?.at(-1)).toEqual([100, 255]);
  expect(profiles[1]).toMatchObject({ name: "Play", choice: "performance" });
  expect(review(text, live.target(), ["battery"]).profiles[0]?.edits["low-power"]?.battery).toEqual({ boost: false });
  expect(() => review(JSON.stringify({ ...foreign, fan_profile_cpu_0: "00-zz" }), live.target())).toThrow();
  expect(() => review(JSON.stringify({ ...foreign, limit_fast_0: 500 }), live.target())).toThrow();
  expect(writes).toEqual([]);
});

test("library naming, backup, restart, rename, removal and a non-destructive restore of the collection", async () => {
  const folder = mkdtempSync(join(tmpdir(), "asus-profiles-"));
  try {
    const store = new Library(folder);
    const { live } = await rig(store);
    const target = live.target();
    const item = live.capture("Ágil");
    expect(store.add([item], target)).toEqual([item]);
    expect(store.add([item], target, item)[0]?.name).toBe("Ágil 2");
    expect(statSync(join(folder, "profiles.json")).mode & 0o777).toBe(0o600);
    const restored = new Library(folder);
    expect(restored.hasImportBackup()).toBe(true);
    restored.undoImport(target);
    expect(restored.list(target)).toEqual([item]);
    restored.undoImport(target);
    expect(restored.list(target)).toHaveLength(2);
    restored.edit(item.name, { ...item, name: "Desk" }, target);
    restored.edit("Ágil 2", null, target);
    expect(restored.list(target).map((p) => p.name)).toEqual(["Desk"]);
    expect(suggestedFile("../../\u202e Ágil")).toBe("Ágil.json");
    writeFileSync(join(folder, "profiles.json"), "{bad");
    expect(() => store.add([item], target)).toThrow();
    expect(readFileSync(join(folder, "profiles.json"), "utf8")).toBe("{bad");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("G-Helper exports one resolved column with percentages and no commands, curves for other power sources or GPU switching", async () => {
  const { live, writes } = await rig();
  const cpu = fanCurve("Quiet");
  const profile = {
    ...live.capture("AC"),
    fans: { "balanced/plugged": { cpu } },
    edits: { balanced: { plugged: { boost: true, "ppt-spl": 32 }, battery: { boost: false } } },
  };
  const ac = toGhelper(profile, live.target(), "plugged");
  const battery = toGhelper(profile, live.target(), "battery");
  expect(JSON.parse(ac)).toMatchObject({
    auto_apply_power_0: 1,
    limit_total_0: 32,
    limit_slow_0: 40,
    limit_fast_0: 50,
    auto_apply_0: 1,
    auto_boost_0: 1,
    performance_1: 0,
    charge_limit: 80,
  });
  expect(JSON.parse(battery)).toMatchObject({ limit_total_0: 25, auto_boost_0: 0, performance_0: 2 });
  expect(battery).not.toContain("fan_profile");
  expect(ac).not.toContain("performance_0");
  expect(ac).not.toMatch(/gpu_mode|cpu_uv|gpu_core|script|program|charge_full|kbd-backlight/);
  const windows = windowsCurve(cpu);
  expect(windows.split("-")).toHaveLength(16);
  const roundtrip = ghelperCurve(windows);
  for (const [i, [temperature, pwm]] of cpu.entries()) {
    expect(roundtrip[i]?.[0]).toBe(temperature);
    expect(Math.abs((roundtrip[i]?.[1] ?? -9) - pwm)).toBeLessThanOrEqual(1);
  }
  const again = review(ac, live.target()).profiles[0];
  expect(again?.choice).toBe("automatic");
  expect(again?.plan).toMatchObject({ automaticPlugged: "balanced", chargeLimit: 80 });
  expect(again?.edits.balanced?.plugged["ppt-spl"]).toBe(32);
  expect(again?.fans["balanced/plugged"]?.cpu).toEqual(roundtrip);
  expect(writes).toEqual([]);
});

test("G-Helper cable choices keep the matching custom variant and validate numeric strings like AppConfig", async () => {
  const { live } = await rig();
  const input = JSON.stringify({
    performance_0: "2",
    performance_1: "3",
    mode_base_3: "0",
    auto_boost_3: "0",
    mode_name_3: "Day",
    auto_boost_0: 1,
    auto_apply_power_3: "1",
    limit_total_3: "32",
    limit_slow_3: 40,
    limit_fast_3: 50,
  });
  const { profiles } = review(input, live.target(), ["plugged", "battery"]);
  expect(profiles[0]?.plan).toMatchObject({ automaticPlugged: "balanced", automaticBattery: "low-power" });
  expect(profiles[0]?.edits.balanced?.plugged.boost).toBe(false);
  expect(profiles[0]?.edits.balanced?.battery.boost).toBe(true);
  expect(profiles[1]?.name).toBe("Day");
  expect(profiles[1]?.choice).toBe("balanced");
  const ac = review(input, live.target()).profiles[0];
  expect(ac?.plan?.automaticBattery).toBeUndefined();
  expect(ac?.edits.balanced?.battery).toEqual({});
  expect(() => review('{"performance_mode":"2 + 2"}', live.target())).toThrow();
});
