/** Apply custom settings after Dashi finishes the selected mode. Only
 * overrides belong to the applet. Never replay a platform profile here. */
import type { PowerMode } from "@dashi/applet";
import type { Hardware, Point, Recipe } from "./hardware.ts";
import { type Active, emptyActive, type Library } from "./library.ts";
import { modeInEffect } from "./modes.ts";
import { checkedEdits, checkedFans, slot, type Target, type Tuning } from "./profiles.ts";
import { type Column, defaultsFor } from "./recipes.ts";

export type Selection = { mode: PowerMode; column: Column };
export function selection(target: Target, plugged: boolean): Selection | null {
  const mode = modeInEffect(target.machine.knobs["platform-profile"], target.power);
  const column = target.power?.column ?? (plugged ? "plugged" : "battery");
  return mode ? { mode, column } : null;
}

export function ready(target: Target): boolean {
  return !target.power?.failed && target.power?.recipeRevision !== null && (!target.power?.plan || target.power.mode !== null);
}

export const changed = (target: Target, values: Recipe): Recipe =>
  Object.fromEntries(Object.entries(values).filter(([key, value]) => target.machine.knobs[key]?.value !== value));

export function inUse(active: Tuning, where: Selection): { overrides: Recipe; curves: Record<string, Point[]> } {
  const { mode, column } = where;
  return { overrides: active.edits[mode]?.[column] ?? {}, curves: active.fans[slot(mode, column)] ?? {} };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export class Tuner {
  active: Active = emptyActive();
  private loaded = false;
  private last: string | null = null;
  private previous: Selection | null = null;
  private curves: Record<string, Point[]> = {};

  constructor(
    private hardware: Hardware,
    private library: Library,
  ) {}

  /** Read saved settings once per launch and once per new Dashi write,
   * including a wake. A rejected polkit request never loops with the poll. */
  async follow(target: Target, plugged: boolean): Promise<boolean> {
    if (!ready(target)) return false;
    const where = selection(target, plugged);
    if (!where) return false;
    const key = JSON.stringify([where, target.power?.plan?.recipeSet, target.power?.recipeRevision]);
    if (this.last === key) return false;
    this.last = key;
    if (!this.loaded) {
      this.active = this.library.active(target);
      this.previous = this.active.applied ?? null;
      this.curves = this.previous ? inUse(this.active, this.previous).curves : {};
      this.loaded = true;
    }
    checkedEdits(this.active.edits, target.machine, defaultsFor(target.machine, target.power));
    return this.apply(target, where, this.active, true);
  }

  async change(target: Target, where: Selection, tuning: Tuning, name: string | null = null, forceReset = false): Promise<void> {
    if (!ready(target)) throw new Error("Wait for Dashi to finish switching modes.");
    const next: Active = {
      name,
      baseline: { ...this.active.baseline },
      edits: checkedEdits(tuning.edits, target.machine, defaultsFor(target.machine, target.power)),
      fans: checkedFans(tuning.fans, target.machine),
    };
    await this.apply(target, where, next, false, forceReset);
    this.loaded = true;
    this.last = JSON.stringify([where, target.power?.plan?.recipeSet, target.power?.recipeRevision]);
  }

  private async apply(target: Target, where: Selection, next: Active, transition: boolean, forceReset = false): Promise<boolean> {
    const nextSlot = inUse(next, where);
    const previousSlot = inUse(this.active, this.previous ?? where);
    const originals = { ...next.baseline };
    const base = defaultsFor(target.machine, target.power)?.[where.mode]?.[where.column] ?? {};
    const write: Recipe = {};
    for (const key of Object.keys(previousSlot.overrides)) {
      if (Object.hasOwn(nextSlot.overrides, key)) continue;
      const restore = base[key] ?? originals[key];
      if (restore !== undefined) write[key] = restore;
    }
    for (const [key, value] of Object.entries(nextSlot.overrides)) {
      const current = target.machine.knobs[key]?.value;
      if (current !== undefined && originals[key] === undefined) originals[key] = current;
      write[key] = value;
    }
    const stored = { ...next, baseline: originals };
    if (Object.keys(nextSlot.overrides).length || Object.keys(nextSlot.curves).length) stored.applied = where;
    else delete stored.applied;
    for (const key of Object.keys(originals)) {
      const stillUsed = Object.values(next.edits).some((pair) => key in pair.plugged || key in pair.battery);
      if (!stillUsed) delete originals[key];
    }
    const delta = changed(target, write);
    const curves = nextSlot.curves;
    const reset = forceReset || Object.keys(this.curves).some((id) => !curves[id]);
    const previous = this.active;
    const save = !same(stored, previous);
    const fanChanges = reset || !same(this.curves, curves) || (transition && Object.keys(curves).length > 0);
    const rollback: Recipe = {};
    for (const key of Object.keys(delta)) {
      const value = target.machine.knobs[key]?.value;
      if (value !== undefined) rollback[key] = value;
    }
    let fanWrote = false;
    try {
      if (Object.keys(delta).length) await this.hardware.setMany(delta);
      if (fanChanges)
        await this.writeFans(curves, reset, () => {
          fanWrote = true;
        });
      if (save) this.library.keep(stored, target);
    } catch (error) {
      // SetMany and multi-fan updates can fail part-way through. A rejected
      // authorization alone is never grounds to issue another write.
      const failures: unknown[] = [];
      if (fanWrote) await this.writeFans(this.curves, true).catch((reason) => failures.push(reason));
      if (Object.keys(rollback).length) {
        await this.restoreKnobs(target, rollback).catch((reason) => failures.push(reason));
      }
      if (failures.length) throw new Error(`${String(error)} Some settings could not be restored. ${failures.join(" ")}`);
      throw error;
    }
    this.active = stored;
    this.previous = where;
    this.curves = curves;
    return Object.keys(delta).length > 0;
  }

  private async restoreKnobs(target: Target, rollback: Recipe): Promise<void> {
    const machine = await this.hardware.describe();
    if (!machine) throw new Error("The laptop did not respond.");
    const delta = changed({ ...target, machine }, rollback);
    if (Object.keys(delta).length) await this.hardware.setMany(delta);
  }
  private async writeFans(curves: Record<string, Point[]>, reset: boolean, wrote?: () => void): Promise<void> {
    if (reset) {
      await this.hardware.resetFanCurves();
      wrote?.();
    }
    for (const [fan, points] of Object.entries(curves)) {
      await this.hardware.setFanCurve(fan, points);
      wrote?.();
    }
  }
}
