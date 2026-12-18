/** Dashi owns the mode switch. A profile waits for the resulting, settled
 * power state before applying device-specific overrides. */
import type { LaptopAsk, PowerChoice, PowerPlan, PowerState, ProfileFiles } from "@dashi/applet";
import type { Profile } from "./profiles.ts";

export interface DashiPower {
  readonly powerMode: PowerState | null;
  readonly profileFiles?: Pick<ProfileFiles, "open" | "save" | "available">;
  onPowerMode(listener: (state: PowerState | null) => void): () => void;
  choosePowerMode(choice: PowerChoice, plan?: PowerPlan): boolean;
  requestLaptop?(ask: LaptopAsk): boolean;
}

export function waitForPlan(dashi: DashiPower, profile: Profile): Promise<void> {
  return new Promise((resolve, reject) => {
    let settling: ReturnType<typeof setTimeout> | undefined;
    const done = (message?: string) => {
      clearTimeout(settling);
      clearTimeout(timer);
      stop();
      if (message) reject(new Error(message));
      else resolve();
    };
    const confirm = (power: PowerState | null) => {
      clearTimeout(settling);
      if (!power) return done("Dashi disconnected.");
      if (power.choice !== profile.choice) return;
      if (profile.plan && (!power.plan || Object.entries(profile.plan).some(([key, value]) => Reflect.get(power.plan ?? {}, key) !== value))) return;
      if (power.failed) return done("Dashi could not apply the mode.");
      // The applet can receive the preference and the start of the
      // hardware change in consecutive messages on the same socket.
      if (power.mode && power.recipeRevision !== null) settling = setTimeout(() => done(), 40);
    };
    const timer = setTimeout(() => done("Dashi did not confirm the power plan."), 8000);
    const stop = dashi.onPowerMode(confirm);
    confirm(dashi.powerMode);
  });
}
