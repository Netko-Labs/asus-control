import { expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PowerChoice, PowerState } from "@dashi/applet";
import { type NativeEvent, type NativeRoot, type NativeTransport, render } from "@mirinjs/metal";
import type { ReactElement } from "react";
import { Hardware } from "../src/hardware.ts";
import { type DashiPower, Live } from "../src/live.ts";
import { Slash } from "../src/slash.ts";
import { LiveContext } from "../src/ui/controls.tsx";
import { AsusPopover } from "../src/ui/popover.tsx";
import { AsusWindow } from "../src/ui/window.tsx";
import { fakeBus, G14_DESCRIBE } from "./fake.ts";
import { desk, plan, rig } from "./profile-kit.ts";

// The popover and the window on a stand-in for the Metal host, over a G14 as dashi-hardware describes it.

const settle = (ms = 30): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function mount(element: (live: Live) => ReactElement, describe?: unknown) {
  process.env.HOME = mkdtempSync(join(tmpdir(), "asus-home-"));
  const { bus, calls } = fakeBus(describe);
  const sensors = [
    { id: "cpu", label: "Processor", value: 54, unit: "°C" as const },
    { id: "fan1", label: "CPU fan", value: 2300, unit: "rpm" as const },
  ];
  const live = new Live(
    new Hardware(bus),
    new Slash(bus),
    () => sensors,
    () => true,
  );
  await live.tick();
  const listeners: ((event: NativeEvent) => void)[] = [];
  const transport: NativeTransport = { send() {}, onEvent: (listener) => listeners.push(listener), onClose() {}, simulate() {}, close() {} };
  const root: NativeRoot = render(<LiveContext.Provider value={live}>{element(live)}</LiveContext.Provider>, transport);
  await settle();
  const press = async (testID: string): Promise<void> => {
    const nodeId = root.nodeId(testID);
    if (!nodeId) throw new Error(`no node ${testID}`);
    for (const listener of listeners) listener({ type: "press", nodeId });
    await settle(60);
  };
  return { root, press, calls, live };
}

const setCalls = (calls: string[][], knob: string): string[] => calls.filter((call) => call[4] === "Set" && call[6] === knob).map((call) => call[8] ?? "");

test("the popover: the header and its live line, the graph, the mode, the three rows, then Open ASUS Control…", async () => {
  let opened = 0;
  const { root, press, calls, live } = await mount(() => <AsusPopover onOpenWindow={() => opened++} />);
  const tree = root.lastTree() ?? "";
  // The header: the name, and the live line in figures.
  expect(tree).toContain('"ASUS Control"');
  expect(tree).toContain("54° · 2,300 rpm");
  // An older Dashi doesn't tell applets its power mode: the three modes it can set.
  for (const words of ["Quiet", "Balanced", "Turbo", "Keyboard light", "Lid lights", "Stop charging at 80%", "30 min ago", "Open ASUS Control…"])
    expect(tree).toContain(words);
  expect(tree).not.toContain('"Auto"');
  expect(root.nodeId("temperature-line")).toBeDefined();
  expect(root.nodeId("keyboard")).toBeDefined();
  await press("mode:performance");
  expect(setCalls(calls, "platform-profile")).toEqual(["performance"]);
  await press("charge");
  expect(setCalls(calls, "charge-limit")).toEqual(["100"]);
  await press("open-window");
  expect(opened).toBe(1);
  expect(live.history.of("cpu").length).toBeGreaterThan(0);
  root.unmount();
});

test("the window: five tabs in the title bar, each draws, and the links go where they say", async () => {
  const { root, press, calls } = await mount(() => <AsusWindow />);
  expect(root.nodeId("window-sidebar")).toBeUndefined();
  expect(root.nodeId("tabs")).toBeDefined();
  expect(root.nodeId("body:overview")).toBeDefined();
  for (const box of ["box:now", "box:power", "box:fans", "box:lighting"]) expect(root.nodeId(box)).toBeDefined();
  for (const words of [
    "Now",
    "Power mode",
    "Fans",
    "Lighting and battery",
    "Everyday",
    "Fans slow, runs cool",
    "Drag a point · 30° to 100°",
    "Stop charging at",
  ])
    expect(root.lastTree()).toContain(words);
  expect(root.lastTree()).toContain("Balanced plugged in: 55 W.");
  expect(root.nodeId("sensors")).toBeDefined();
  // The Overview's curve has Restore and Apply of its own.
  expect(root.nodeId("fan-thumb")).toBeDefined();
  expect(root.nodeId("overview-fan-apply")).toBeDefined();
  await press("tile:low-power");
  expect(setCalls(calls, "platform-profile")).toEqual(["low-power"]);
  await press("overview-keyboard:3");
  expect(setCalls(calls, "kbd-backlight")).toEqual(["3"]);
  await press("go:limits");
  expect(root.nodeId("body:advanced")).toBeDefined();
  for (const words of ["Recipes", "Sustained power", "Try for 20 Seconds"]) expect(root.lastTree()).toContain(words);
  await press("co-mode:each");
  expect(root.nodeId("co-core:11")).toBeDefined();
  expect(calls.some((call) => call[4] === "SetCurveOptimizer")).toBe(false);
  await press("advanced-section:battery");
  expect(root.lastTree()).toContain("Charge limit");
  await press("advanced-section:keys");
  expect(root.lastTree()).toContain("Fn F5");
  await press("tabs:lighting");
  expect(root.nodeId("slash-preview")).toBeDefined();
  expect(root.nodeId("kbd-level")).toBeDefined();
  await press("slash:showOnBattery");
  expect(calls.some((call) => call[4] === "SetSlash" && call.includes("showOnBattery") && call.includes("true"))).toBe(true);
  await press("tabs:fans");
  expect(root.nodeId("body:fans")).toBeDefined();
  expect(root.nodeId("curve")).toBeDefined();
  await press("tabs:advanced");
  await press("boost");
  expect(setCalls(calls, "boost")).toEqual(["false"]);
  root.unmount();
  // The countdown itself: a value applied with 20 seconds to keep it, kept with its token.
  expect(calls.some((call) => call[4] === "CurveOptimizer")).toBe(true);
});

test("an old pane's name opens the tab that holds it now", async () => {
  const { root } = await mount(() => <AsusWindow start="battery" />);
  expect(root.nodeId("body:advanced")).toBeDefined();
  expect(root.nodeId("battery")).toBeDefined();
  root.unmount();
});

test("an edited recipe follows the mode when it changes from anywhere", async () => {
  const { live, calls, swap } = await rig();
  live.saveEdits({ "low-power": { plugged: { "ppt-spl": 25 }, battery: {} } });
  await live.tick();
  expect(calls.some((call) => call[4] === "SetMany")).toBe(false);
  swap("low-power", "plugged", 2);
  await live.tick();
  expect(calls.some((call) => call[4] === "SetMany" && call.includes("25"))).toBe(true);
});

test("without a Slash bar there is no lid row", async () => {
  const noBar = { ...G14_DESCRIBE, lighting: { keyboard: { levels: 3 }, slash: false, aura: false } };
  const popover = await mount(() => <AsusPopover onOpenWindow={() => {}} />, noBar);
  expect(popover.root.nodeId("lid")).toBeUndefined();
  expect(popover.root.nodeId("keyboard")).toBeDefined();
  expect(popover.calls.some((call) => call[4] === "Slash")).toBe(false);
  popover.root.unmount();
  const window = await mount(() => <AsusWindow />, noBar);
  expect(window.root.nodeId("lid")).toBeUndefined();
  await window.press("tabs:lighting");
  expect(window.root.nodeId("slash-preview")).toBeUndefined();
  expect(window.root.lastTree()).not.toContain("Lid");
  window.root.unmount();
});

test("the lid's switch goes to dashi-hardware", async () => {
  const { root, press, calls } = await mount(() => <AsusPopover onOpenWindow={() => {}} />);
  await press("lid");
  expect(calls.some((call) => call[4] === "SetSlash" && call.includes("enabled") && call.includes("false"))).toBe(true);
  root.unmount();
});

/** A Dashi that tells applets its power mode (protocol 4), plugged in, on Automatic: every ask recorded, then answered as Dashi's store would. */
function fakeDashi(): DashiPower & { asked: PowerChoice[] } {
  const Label = { "low-power": "Low Power", balanced: "Balanced", performance: "High Performance" } as const;
  let state: PowerState | null = {
    choice: "automatic",
    available: ["low-power", "balanced", "performance"],
    mode: "performance",
    automatic: true,
    why: "Automatic chose High Performance: plugged in",
    failed: false,
  };
  const listeners = new Set<(state: PowerState | null) => void>();
  const asked: PowerChoice[] = [];
  return {
    asked,
    get powerMode() {
      return state;
    },
    onPowerMode(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    choosePowerMode(choice) {
      asked.push(choice);
      const mode = choice === "automatic" ? "performance" : choice;
      state = state && {
        ...state,
        choice,
        mode,
        automatic: choice === "automatic",
        why: choice === "automatic" ? "Automatic chose High Performance: plugged in" : `${Label[mode]}, chosen by you`,
      };
      for (const listener of listeners) listener(state);
      return true;
    },
  };
}

/** A node's accessibility state, from the tree the Metal host would draw. */
function access(root: NativeRoot, testID: string): { checked?: boolean; selected?: boolean; disabled?: boolean } {
  const id = root.nodeId(testID);
  const find = (node: { props?: { id?: string; access?: object }; children?: unknown[] }): object | null => {
    if (node.props?.id === id) return node.props?.access ?? {};
    for (const child of node.children ?? []) {
      const found = find(child as typeof node);
      if (found) return found;
    }
    return null;
  };
  return find(JSON.parse(root.lastTree() ?? "{}")) ?? {};
}

test("on a Dashi that tells applets its power mode: Auto in the control and chosen, a segment asks Dashi", async () => {
  const dashi = fakeDashi();
  let stop = (): void => {};
  const { root, press, calls } = await mount((live) => {
    stop = live.followPower(dashi);
    return <AsusPopover onOpenWindow={() => {}} />;
  });
  await settle();
  expect(access(root, "mode:automatic")).toMatchObject({ selected: true });
  expect(access(root, "mode:performance")).toMatchObject({ selected: false });
  // Quiet is a pick asked of Dashi (the same as Control Center's); the platform profile isn't touched.
  await press("mode:low-power");
  expect(dashi.asked).toEqual(["low-power"]);
  expect(setCalls(calls, "platform-profile")).toEqual([]);
  expect(access(root, "mode:low-power")).toMatchObject({ selected: true });
  expect(access(root, "mode:automatic")).toMatchObject({ selected: false });
  // And back to Automatic.
  await press("mode:automatic");
  expect(dashi.asked).toEqual(["low-power", "automatic"]);
  expect(access(root, "mode:automatic")).toMatchObject({ selected: true });
  // Dashi stops saying (the shell restarting): the platform profile again, Automatic out of reach.
  stop();
  await settle();
  expect(root.nodeId("mode:automatic")).toBeUndefined();
  await press("mode:balanced");
  expect(setCalls(calls, "platform-profile")).toEqual(["balanced"]);
  root.unmount();
});

test("the window's mode tiles: four with Auto on such a Dashi, and what Automatic chose, in Dashi's words", async () => {
  const dashi = fakeDashi();
  const { root } = await mount((live) => {
    live.followPower(dashi);
    return <AsusWindow />;
  });
  await settle();
  const tree = root.lastTree() ?? "";
  expect(tree).toContain("Automatic chose High Performance: plugged in.");
  // The recipe in effect is Automatic's mode's.
  expect(tree).toContain("Turbo plugged in:");
  for (const words of ["Auto", "Quiet", "Balanced", "Turbo"]) expect(tree).toContain(`"${words}"`);
  expect(access(root, "tile:automatic")).toMatchObject({ checked: true });
  root.unmount();
  // An older Dashi: three.
  const older = await mount(() => <AsusWindow />);
  expect(older.root.lastTree()).not.toContain("Automatic chose");
  expect(older.root.nodeId("tile:automatic")).toBeUndefined();
  older.root.unmount();
});

test("advanced routes graphics safely, confirms MUX changes, and keeps charge scheduling in Dashi", async () => {
  const desc = desk();
  const { live, root, calls, press } = await mount(() => <AsusWindow start="graphics" />, { ...desc, knobs: { ...desc.knobs, "boot-sound": { value: true } } });
  const requests: unknown[] = [];
  const power: PowerState = {
    choice: "automatic",
    mode: "balanced",
    available: ["balanced", "performance", "low-power"],
    automatic: true,
    failed: false,
    why: "AC",
    plan: { ...plan, gameOverlay: "off", gameFpsLimit: 0, gameOverlayPosition: "top-left" },
    graphics: { choice: "automatic", current: "hybrid", display: true, switchable: true, status: "awake", inUse: false },
    panel: { current: 120000, fast: 120000, battery: 60000, automatic: true },
  };
  const stop = live.followPower({
    powerMode: power,
    onPowerMode: () => () => {},
    choosePowerMode: (choice, partial) => {
      requests.push({ choice, partial });
      return true;
    },
    requestLaptop: (ask) => {
      requests.push(ask);
      return true;
    },
  });
  try {
    await settle();
    expect(root.nodeId("graphics-mode:integrated")).toBeUndefined();
    await press("graphics-mode:hybrid");
    await press("panel-rate:battery");
    await press("mux-request");
    await press("mux-cancel");
    expect(setCalls(calls, "gpu-mux")).toEqual([]);
    await press("mux-request");
    await press("mux-apply");
    expect(setCalls(calls, "gpu-mux")).toEqual(["0"]);
    await press("advanced-section:battery");
    await press("full-once");
    await press("scheduled-charge");
    await press("advanced-section:gaming");
    await press("game-overlay:shown");
    await press("advanced-section:keys");
    await press("open-keyboard");
    await press("open-updates");
    await press("boot-sound");
    expect(setCalls(calls, "boot-sound")).toEqual(["false"]);
    expect(requests).toEqual([
      { type: "laptop", graphics: "hybrid" },
      { type: "laptop", refresh: "battery" },
      { choice: "automatic", partial: { chargeLimit: 80, fullChargeOnce: true } },
      { choice: "automatic", partial: { fullBy: null } },
      { choice: "automatic", partial: { gameOverlay: "shown" } },
      { type: "laptop", pane: "keyboard" },
      { type: "laptop", pane: "updates" },
    ]);
  } finally {
    stop();
    root.unmount();
  }
});

test("opening Lighting and changing brightness does not program a keyboard effect", async () => {
  const { root, press, calls } = await mount(() => <AsusWindow start="lighting" />, {
    ...desk(),
    lighting: { slash: true, keyboard: { levels: 3 }, aura: true, auraSettings: null },
  });
  try {
    expect(root.nodeId("aura-effect")).toBeDefined();
    expect(root.nodeId("aura-primary-2")).toBeDefined();
    await press("kbd-level:3");
    expect(calls.filter((x) => x[4] === "SetAura")).toHaveLength(0);
    await press("aura-apply");
    expect(calls.filter((x) => x[4] === "SetAura")).toHaveLength(1);
    expect(root.lastTree()).toContain("last applied effect");
  } finally {
    root.unmount();
  }
});
