/** A plain-language preview. The import step only adds names to the library. */
import { Button, PopUpButton, Segmented, SPACE } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { useState } from "react";
import { hex } from "../aura.ts";
import { modeLabel } from "../modes.ts";
import { powerPreview } from "../power-preview.ts";
import { COLUMNS, type Profile, type Review, slot } from "../profiles.ts";
import { type Column, MODES, RECIPE_KNOBS } from "../recipes.ts";
import { Card, CardNote } from "./cards.tsx";
import { useLive } from "./controls.tsx";

export const actions = { flexDirection: "row", gap: SPACE.s, alignItems: "center" } as const;
const words = (value: unknown) => (value === true ? "on" : value === false ? "off" : String(value).replaceAll("_", " "));

function limits(profile: Profile): string[] {
  const rows: string[] = [];
  for (const { id, label } of MODES) {
    for (const column of COLUMNS) {
      const edit = profile.edits[id]?.[column];
      const fans = Object.keys(profile.fans[slot(id, column)] ?? {});
      const settings = RECIPE_KNOBS.flatMap(({ knob, label, unit }) => {
        const value = edit?.[knob];
        return value === undefined ? [] : [`${label} ${words(value)}${unit ? ` ${unit}` : ""}`];
      });
      if (fans.length) settings.push(`${fans.join(" + ").toUpperCase()} fan curves`);
      if (settings.length) rows.push(`${label + (column === "battery" ? " on battery" : " on AC")} · ${settings.join(", ")}`);
    }
  }
  return rows;
}

export function summary(profile: Profile): string[] {
  const { choice, plan, devices, slash } = profile;
  const source = [modeLabel(choice)];
  if (plan?.automaticPlugged) source.push(`${modeLabel(plan.automaticPlugged)} on AC`);
  if (plan?.automaticBattery) source.push(`${modeLabel(plan.automaticBattery)} on battery`);
  if (plan?.boostGames !== undefined) source.push(`Game boost ${words(plan.boostGames)}`);
  if (plan?.gameOverlay !== undefined) source.push(`Game overlay ${plan.gameOverlay}`);
  if (plan?.gameOverlayPosition && plan.gameOverlay !== "off") source.push(plan.gameOverlayPosition);
  if (plan?.gameFpsLimit !== undefined && plan.gameOverlay !== "off") source.push(plan.gameFpsLimit ? `${plan.gameFpsLimit} FPS` : "Unlimited FPS");
  if (plan?.recipeSet !== undefined) source.push(`Limits ${plan.recipeSet ?? "factory"}`);
  const equipment = [];
  const charge = plan?.chargeLimit ?? devices["charge-limit"];
  if (charge !== undefined) equipment.push(`Charge to ${charge}%`);
  if (plan?.fullChargeOnce) equipment.push("Full charge once");
  if (plan?.fullBy) equipment.push(`Full by ${plan.fullBy} ${plan.fullByDays ?? "weekdays"}`);
  if (devices["kbd-backlight"] !== undefined) equipment.push(`Keyboard ${devices["kbd-backlight"]}`);
  if (plan?.keyboardIdlePlugged !== undefined) equipment.push(`Keyboard idle ${plan.keyboardIdlePlugged}s AC / ${plan.keyboardIdleBattery ?? 0}s battery`);
  if (devices["panel-overdrive"] !== undefined) equipment.push(`Overdrive ${words(devices["panel-overdrive"])}`);
  if (profile.aura) equipment.push(`Keyboard effect ${words(profile.aura.mode)} ${hex(profile.aura.primary)}`);
  if (slash) equipment.push(`Lid ${slash.enabled ? words(slash.mode ?? "on") : "off"}`);
  const custom = limits(profile);
  if (!custom.length) custom.push("Model power limits and automatic fans");
  return [source.join(" · "), equipment.join(" · "), ...custom].filter(Boolean);
}

export function Preview({ profile }: { profile: Profile }) {
  const {
    state: { machine, power },
  } = useLive();
  const watts = machine ? powerPreview(profile, { machine, power }) : [];
  return (
    <>
      {summary(profile).map((line) => (
        <CardNote key={line}>{line}</CardNote>
      ))}
      {watts.length > 0 && <CardNote>CPU limits in watts (sustained / short burst / peak)</CardNote>}
      {watts.map((line) => (
        <CardNote key={line}>{line}</CardNote>
      ))}
    </>
  );
}

export interface PendingFile extends Review {
  text: string;
  sources: readonly Column[];
}

export function ImportReview({
  file,
  update,
  add,
  close,
}: {
  file: PendingFile;
  update: (sources: readonly Column[]) => void;
  add: () => void;
  close: () => void;
}) {
  const [index, pick] = useState(0);
  const { profiles, notes, sources } = file;
  const profile = profiles[index] ?? profiles[0];
  if (!profile) return null;
  return (
    <Card title="Review import" detail={profile.model} testID="import-review">
      {notes.map((note) => (
        <CardNote key={note}>{note}</CardNote>
      ))}
      {!!notes.length && (
        <Segmented
          testID="import-source"
          options={[
            { value: "plugged", label: "AC only" },
            { value: "battery", label: "Battery only" },
            { value: "both", label: "Both" },
          ]}
          value={sources.length === 2 ? "both" : (sources[0] ?? "plugged")}
          onChange={(value) => update(value === "both" ? COLUMNS : [value])}
        />
      )}
      <PopUpButton testID="import-select" value={index} options={profiles.map(({ name }, value) => ({ value, label: name }))} onChange={pick} />
      <Preview profile={profile} />
      <CardNote>Import saves a copy of each profile. Matching names get a number. Your current settings stay in place until you choose Apply.</CardNote>
      <View style={actions}>
        <Button primary label={profiles.length > 1 ? `Import ${profiles.length} profiles` : "Import profile"} testID="import-confirm" onPress={add} />
        <Button label="Cancel" testID="import-cancel" onPress={close} />
      </View>
    </Card>
  );
}
