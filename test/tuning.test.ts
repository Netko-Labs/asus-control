import { expect, test } from "bun:test";
import { fanCurve } from "../src/controls.ts";
import { Library } from "../src/library.ts";
import { rig } from "./profile-kit.ts";

const game = { performance: { plugged: { "ppt-spl": 45, "cpu-max-freq": 3600000 }, battery: { boost: false } } };
const balances = { balanced: { plugged: { "ppt-spl": 30 }, battery: {} } };

test("wait for successful mode completion, no polling writes and no platform-profile replay on battery", async () => {
  const { live, calls, swap, settings, writes } = await rig();
  live.saveEdits(game);
  await live.tick();
  expect(writes).toEqual([]);
  swap("performance", "plugged", null);
  await live.tick();
  expect(writes).toEqual([]);
  swap("performance", "plugged", 2);
  await live.tick();
  await live.tick();
  expect(writes).toEqual([game.performance.plugged]);
  settings.knobs["ppt-spl"].value = 50;
  swap("performance", "plugged", 3);
  await live.tick();
  expect(writes.at(-1)).toEqual({ "ppt-spl": 45 });
  swap("performance", "battery", 4);
  await live.tick();
  expect(writes.at(-1)).toMatchObject({ "cpu-max-freq": 0, "ppt-spl": 35, boost: false });
  expect(calls.some((call) => call[4] === "SetMany" && call.includes("platform-profile"))).toBe(false);
  live.saveEdits({});
  await live.tick();
  expect(writes.at(-1)).toEqual({ boost: true });
});

test("the last owned fan and clock overrides are removed when the applet restarts in a different mode", async () => {
  const lib = new Library();
  const { live, swap } = await rig(lib);
  swap("performance", "plugged", 2);
  await live.tick();
  live.saveEdits(game);
  await live.setFans({ gpu: fanCurve("Quiet") });
  const after = await rig(lib);
  expect(after.calls.filter((call) => call[4] === "ResetFanCurves").length).toBe(1);
  expect(after.writes).toEqual([{ "ppt-spl": 35 }]);
  await after.live.tick();
  expect(after.calls.filter((call) => call[4] === "ResetFanCurves").length).toBe(1);
  after.swap("performance", "plugged", 2);
  await after.live.tick();
  expect(after.calls.filter((call) => call[4] === "SetFanCurve").length).toBe(1);
  expect(after.writes.at(-1)).toEqual(game.performance.plugged);
});

test("refusal waits for a fresh revision and never tries to reset fans on a denied first write", async () => {
  const { live, hardware, swap, calls } = await rig();
  live.saveEdits(game);
  await live.tick();
  let refused = 0;
  hardware.setMany = async () => {
    refused++;
    throw new Error("Denied");
  };
  swap("performance", "plugged", 2);
  await live.tick();
  await live.tick();
  await live.tick();
  expect(refused).toBe(1);
  expect(live.getSnapshot().failure).toContain("Denied");
  swap("balanced", "plugged", 3);
  await live.tick();
  hardware.setFanCurve = async () => {
    throw new Error("Denied");
  };
  await expect(live.setFans({ cpu: fanCurve("Quiet") })).rejects.toThrow("Denied");
  expect(calls.some((call) => call[4] === "ResetFanCurves")).toBe(false);
});

test("a partially failed apply rolls back settings and fans and retains the source profile", async () => {
  const { live, hardware, settings, slash, power, calls } = await rig();
  const before = live.capture("Before applying");
  const next = {
    ...before,
    name: "Desk",
    choice: "performance" as const,
    plan: { chargeLimit: 90 },
    devices: { "kbd-backlight": 3 },
    slash: { enabled: false },
    edits: game,
    fans: { "performance/plugged": { cpu: fanCurve("Quiet"), gpu: fanCurve("Max") } },
  };
  const write = hardware.setFanCurve.bind(hardware);
  hardware.setFanCurve = async (fan, points) => {
    if (fan === "gpu") throw new Error("No GPU fan");
    await write(fan, points);
  };
  await expect(live.applyProfile(next)).rejects.toThrow("previous settings were restored");
  expect(live.library.previous(live.target())).toEqual(before);
  expect(settings.knobs["kbd-backlight"].value).toBe(1);
  expect(settings.knobs["cpu-max-freq"].value).toBe(0);
  expect(power.plan?.chargeLimit).toBe(80);
  expect(power.choice).toBe("automatic");
  expect(slash.enabled).toBe(true);
  expect(calls.some((call) => call[4] === "ResetFanCurves")).toBe(true);
  expect(live.getSnapshot().working).toBe(false);
});

test("apply is explicit, backup precedes first write and undo restores every setting", async () => {
  const { live, settings, power, slash, writes } = await rig();
  const before = live.capture("Before applying");
  const next = { ...before, name: "Work", devices: { "kbd-backlight": 3 }, slash: { enabled: false }, edits: balances, plan: { chargeLimit: 90 } };
  live.library.add([next], live.target());
  expect(writes).toHaveLength(0);
  await live.applyProfile(next);
  expect(live.getSnapshot().name).toBe("Work");
  expect(live.library.previous(live.target())).toEqual(before);
  expect(power.plan?.chargeLimit).toBe(90);
  expect(settings.knobs["ppt-spl"].value).toBe(30);
  expect(slash.enabled).toBe(false);
  await live.applyProfile(before);
  expect(settings.knobs["kbd-backlight"].value).toBe(1);
  expect(settings.knobs["ppt-spl"].value).toBe(35);
  expect(power.plan?.chargeLimit).toBe(80);
  expect(live.capture("Before applying")).toEqual(before);
});

test("editing a fan in an inactive column changes only its saved curve, and Restore there leaves the running fans alone", async () => {
  const { live, calls, swap } = await rig();
  const where = { mode: "balanced", column: "battery" } as const;
  const fans = () => calls.filter((c) => c[4] === "SetFanCurve" || c[4] === "ResetFanCurves");
  await live.setFans({ cpu: fanCurve("Quiet") }, where);
  expect(fans()).toHaveLength(0);
  expect(live.getSnapshot().fans["balanced/battery"]?.cpu).toEqual(fanCurve("Quiet"));
  await live.setFans(null, where);
  expect(fans()).toHaveLength(0);
  await live.setFans({ cpu: fanCurve("Quiet") }, where);
  swap("balanced", "battery", 2);
  await live.tick();
  expect(fans().map((c) => c[4])).toEqual(["SetFanCurve"]);
  swap("balanced", "plugged", 3);
  await live.tick();
  expect(fans().map((c) => c[4])).toEqual(["SetFanCurve", "ResetFanCurves"]);
});
