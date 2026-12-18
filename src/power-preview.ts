/** Resolve a profile against the same model data as Apply and Windows export.
 * Show the limits for each route the profile can take without changing anything. */
import type { PowerMode } from "@dashi/applet";
import { modeLabel } from "./modes.ts";
import { LIMITS, type Profile, profileRecipes, type Target } from "./profiles.ts";
import { type Column, effective } from "./recipes.ts";

export function powerPreview(profile: Profile, target: Pick<Target, "machine" | "power">): string[] {
  const { machine, power } = target;
  const plan = { ...power?.plan, ...profile.plan };
  const automatic = profile.choice === "automatic";
  const recipes = profileRecipes(target, profile.plan);
  const rows: string[] = [];
  function add(label: string, mode: PowerMode | undefined, column: Column) {
    if (!mode) return;
    const recipe = effective(mode, column, recipes, profile.edits, machine.knobs);
    const watts = LIMITS.map((key) => recipe[key]);
    if (watts.every((value) => typeof value === "number")) rows.push(`${label} · ${modeLabel(mode)} ${watts.join(" / ")} W`);
  }
  const ac = profile.choice === "automatic" ? plan.automaticPlugged : profile.choice;
  const battery = profile.choice === "automatic" ? plan.automaticBattery : profile.choice;
  add("AC", ac, "plugged");
  add("Battery", battery, "battery");
  if (automatic && plan.boostGames && ac !== "performance" && power?.available.includes("performance")) add("Gaming on AC", "performance", "plugged");
  return rows;
}
