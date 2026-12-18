/** The menu, window and Control Center share one hardware reader and one queue of writes. */
import type { LaptopAsk, PowerPlan, PowerState } from "@dashi/applet";
import { type Aura, sameEffect } from "./aura.ts";
import { type DashiPower, waitForPlan } from "./dashi.ts";
import type { Hardware, KnobValue, Machine, Point, Recipes } from "./hardware.ts";

export type { DashiPower } from "./dashi.ts";

import { Library } from "./library.ts";
import { automaticReachable, type ModeChoice } from "./modes.ts";
import { type FanEdits, type Profile, parseProfile, slot, snapshot, type Target } from "./profiles.ts";
import { pluggedIn } from "./recipes.ts";
import { History, type Reading, readSensors } from "./sensors.ts";
import type { Slash, SlashState } from "./slash.ts";
import { changed, ready, type Selection, selection, Tuner } from "./tuning.ts";

export interface LiveState {
  machine: Machine | null;
  problem: string | null;
  readings: Reading[];
  slash: SlashState | null;
  plugged: boolean;
  edits: Recipes;
  fans: FanEdits;
  name: string | null;
  failure: string | null;
  power: PowerState | null;
  working: boolean;
}

const POLL_MS = 2000;
const SLASH_EVERY = 5;
const why = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class Live {
  private state: LiveState = {
    machine: null,
    problem: null,
    readings: [],
    slash: null,
    plugged: true,
    edits: {},
    fans: {},
    name: null,
    failure: null,
    power: null,
    working: false,
  };
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticks = 0;
  private dashi: DashiPower | null = null;
  private readonly tuner: Tuner;
  private queue = Promise.resolve();
  private reading = false;
  readonly history = new History();

  constructor(
    readonly hardware: Hardware,
    readonly slash: Slash,
    private readonly sensors: () => Reading[] = () => readSensors(),
    private readonly plugged: () => boolean = () => pluggedIn(),
    readonly library = new Library(),
  ) {
    this.tuner = new Tuner(hardware, library);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): LiveState => this.state;

  private set(change: Partial<LiveState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }
  private publish(): void {
    const { name, edits, fans } = this.tuner.active;
    this.set({ name, edits, fans });
  }

  target(): Target {
    const { machine, power, slash } = this.state;
    if (!machine) throw new Error("Waiting for laptop settings.");
    return { machine, power, slash };
  }

  get files() {
    return this.dashi?.profileFiles;
  }
  get linked() {
    return Boolean(this.dashi?.requestLaptop && this.state.power?.plan);
  }
  request(ask: LaptopAsk): void {
    if (!this.dashi?.requestLaptop?.(ask)) this.reportFailure("Open Dashi Settings to change this.");
  }

  start(): void {
    if (this.timer) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), POLL_MS);
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private serial(work: () => Promise<void>): Promise<void> {
    const run = this.queue.then(work);
    this.queue = run.catch((error) => this.reportFailure(error));
    return run;
  }

  async tick(): Promise<void> {
    if (this.reading || this.state.working) return;
    this.reading = true;
    try {
      await this.serial(async () => {
        const readings = this.sensors();
        this.history.add(readings);
        const plugged = this.plugged();
        try {
          const machine = await this.hardware.describe();
          const slash = !machine?.lighting.slash ? null : this.ticks++ % SLASH_EVERY === 0 || !this.state.slash ? await this.slash.read() : this.state.slash;
          this.set({
            machine,
            problem: machine ? null : "The laptop did not respond.",
            readings,
            slash,
            plugged: this.state.power?.column ? this.state.power.column === "plugged" : plugged,
          });
        } catch (error) {
          this.set({ problem: why(error), readings, plugged });
          return;
        }
        if (!this.state.machine || (this.dashi && !this.state.power)) return;
        if (await this.tuner.follow(this.target(), this.state.plugged)) {
          const current = await this.hardware.describe();
          if (current) this.set({ machine: current });
        }
        if (this.state.edits !== this.tuner.active.edits || this.state.fans !== this.tuner.active.fans) this.publish();
      });
    } catch (error) {
      this.reportFailure(error);
    } finally {
      this.reading = false;
    }
  }

  async setKnob(knob: string, value: KnobValue): Promise<void> {
    if (knob === "charge-limit" && typeof value === "number" && this.state.power?.plan) {
      this.setPlan({ chargeLimit: value, fullChargeOnce: false });
      return;
    }
    try {
      await this.serial(async () => {
        await this.hardware.set(knob, value);
      });
      await this.tick();
    } catch (error) {
      this.reportFailure(error);
    }
  }

  followPower(dashi: DashiPower): () => void {
    this.dashi = dashi;
    const follow = (power: PowerState | null) => {
      this.set({ power, ...(power?.column ? { plugged: power.column === "plugged" } : {}) });
      if (this.timer && power) void this.tick();
    };
    follow(dashi.powerMode);
    const stop = dashi.onPowerMode(follow);
    return () => {
      stop();
      if (this.dashi === dashi) {
        this.dashi = null;
        this.set({ power: null });
      }
    };
  }

  async setMode(choice: ModeChoice): Promise<void> {
    if (this.dashi && automaticReachable(this.state.power)) {
      if (!this.dashi.choosePowerMode(choice)) this.reportFailure("Dashi did not accept that power mode.");
    } else if (choice !== "automatic") await this.setKnob("platform-profile", choice);
  }

  setPlan(plan: PowerPlan, choice = this.state.power?.choice ?? "automatic"): void {
    if (!this.state.power?.plan || !this.dashi?.choosePowerMode(choice, plan)) this.reportFailure("Dashi could not change those defaults.");
  }

  saveEdits(edits: Recipes): void {
    void this.serial(async () => {
      const target = this.target();
      const where = selection(target, this.state.plugged);
      if (!where) throw new Error("Choose a power mode first.");
      await this.tuner.change(target, where, { edits, fans: this.state.fans });
      this.publish();
      const machine = await this.hardware.describe();
      if (machine) this.set({ machine });
    });
  }

  async setFans(values: Record<string, Point[]> | null, editing?: Selection): Promise<void> {
    await this.serial(async () => {
      const target = this.target();
      const where = selection(target, this.state.plugged);
      if (!where) throw new Error("Choose a power mode first.");
      const key = slot(editing?.mode ?? where.mode, editing?.column ?? where.column);
      const fans = { ...this.state.fans };
      if (values) fans[key] = { ...fans[key], ...values };
      else delete fans[key];
      await this.tuner.change(target, where, { edits: this.state.edits, fans }, null, !values && key === slot(where.mode, where.column));
      this.publish();
    });
  }

  capture(name: string): Profile {
    const target = this.target();
    if (!ready(target)) throw new Error("Wait for Dashi to finish switching modes.");
    return snapshot(name, target, this.tuner.active);
  }

  async applyProfile(profile: Profile): Promise<void> {
    await this.serial(async () => {
      const checked = parseProfile(profile, this.target());
      const before = this.capture("Before applying");
      if (checked.aura && !before.aura) throw new Error("Choose an effect in Lighting first so it can be restored.");
      this.library.backup(before);
      this.set({ working: true, failure: null });
      try {
        await this.install(checked, checked.name);
      } catch (error) {
        try {
          await this.install(before, this.state.name);
        } catch (restore) {
          throw new Error(`${why(error)} Restore the previous settings from Profiles. ${why(restore)}`);
        }
        throw new Error(`${why(error)} The previous settings were restored.`);
      } finally {
        this.set({ working: false });
      }
    });
    await this.tick();
  }

  private async install(profile: Profile, name: string | null): Promise<void> {
    if (this.dashi && this.state.power) {
      if (!this.dashi.choosePowerMode(profile.choice, profile.plan)) throw new Error("Dashi refused this plan.");
      await waitForPlan(this.dashi, profile);
    } else if (profile.choice !== "automatic") await this.hardware.set("platform-profile", profile.choice);
    const machine = await this.hardware.describe();
    if (!machine) throw new Error("The laptop did not respond.");
    this.set({ machine, slash: machine.lighting.slash ? await this.slash.read() : null });
    const target = this.target();
    const where = selection(target, this.state.plugged);
    if (!where) throw new Error("The power source is unknown.");
    const devices = changed(target, profile.devices);
    if (Object.keys(devices).length) await this.hardware.setMany(devices);
    if (profile.slash) {
      const current = this.state.slash;
      const original = { ...current, ...current?.show };
      const delta = Object.fromEntries(Object.entries(profile.slash).filter(([key, value]) => Reflect.get(original, key) !== value));
      if (Object.keys(delta).length) {
        await this.slash.set(delta);
        this.set({ slash: await this.slash.read() });
      }
    }
    if (profile.aura && !sameEffect(profile.aura, machine.lighting.auraSettings)) await this.hardware.setAura(profile.aura);
    await this.tuner.change(target, where, profile, name);
    this.publish();
  }

  async setAura(value: Aura): Promise<void> {
    await this.serial(async () => {
      const machine = this.target().machine;
      if (!machine.lighting.aura) throw new Error("Keyboard effects are unavailable.");
      const auraSettings = await this.hardware.setAura(value);
      this.set({ machine: { ...machine, lighting: { ...machine.lighting, auraSettings } } });
    });
  }
  async withSlash(change: (slash: Slash) => Promise<void>): Promise<void> {
    await this.serial(async () => {
      await change(this.slash);
      this.set({ slash: await this.slash.read() });
    }).catch(() => {});
  }
  reportFailure(error: unknown): void {
    this.set({ failure: why(error) });
  }
  dismissFailure(): void {
    this.set({ failure: null });
  }
}
