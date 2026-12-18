/**
 * Advanced's Recipes: each mode's recipe (plugged in and on battery) as
 * sliders inside each knob's real range, with Restore Defaults. Battery:
 * the charge limit to the percent. (The mode itself is on Overview.) Both
 * in the card language.
 */

import { Button, Note, Row, Segmented, SPACE, Switch, TYPE, useColors } from "@dashi/ui";
import { Text, View } from "@mirinjs/metal";
import { useState } from "react";
import type { Knob, Recipe } from "../hardware.ts";
import { modeInEffect } from "../modes.ts";
import { LIMITS } from "../profiles.ts";
import { type Column, defaultsFor, edit, effective, MODES, RECIPE_KNOBS, restoreDefaults } from "../recipes.ts";
import { Card, CardNote, CardRows } from "./cards.tsx";
import { SliderValue, useLive } from "./controls.tsx";

export function RecipesSection() {
  const colors = useColors();
  const { live, state } = useLive();
  const machine = state.machine;
  const current = machine?.knobs["platform-profile"];
  const currentMode = modeInEffect(current, state.power) ?? "balanced";
  const currentColumn = state.power?.column ?? (state.plugged ? "plugged" : "battery");
  const [pick, setPick] = useState<{ mode: string; column: Column } | null>(null);
  const { mode: editing, column } = pick ?? { mode: currentMode, column: currentColumn };
  const active = editing === currentMode && column === currentColumn;
  if (!machine || !current)
    return (
      <Card title="Recipes" testID="card:recipes">
        <Note>{state.problem ?? "dashi-hardware doesn't report a power mode on this machine."}</Note>
      </Card>
    );
  const defaults = defaultsFor(machine, state.power);
  const recipe = effective(editing, column, defaults, state.edits, machine.knobs);

  const change = (knob: string, value: number | string | boolean): void => live.saveEdits(edit(state.edits, editing, column, knob, value, defaults));
  return (
    <Card title="Recipes" testID="card:recipes">
      <CardNote>
        {active
          ? "Changes apply now and whenever this mode returns. Raise Peak first to allow higher sustained limits."
          : "Changes are saved for this mode and power source. Your active mode stays the same."}
      </CardNote>
      <View style={{ flexDirection: "row", gap: SPACE.gap, alignItems: "center" }}>
        <Segmented
          testID="recipe-mode"
          options={MODES.map((each) => ({ value: each.id, label: each.label }))}
          value={editing}
          onChange={(mode) => setPick({ mode, column })}
        />
        <Segmented
          testID="recipe-column"
          options={[
            { value: "plugged", label: "Plugged in" },
            { value: "battery", label: "On battery" },
          ]}
          value={column}
          onChange={(column) => setPick({ mode: editing, column })}
        />
      </View>
      <RecipeRows knobs={machine.knobs} recipe={recipe} change={change} />
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>{state.edits[editing] ? "Custom limits" : "Preset limits"}</Text>
        {pick && <Button testID="recipe-current" label="Follow current mode" onPress={() => setPick(null)} />}
        <Button
          label="Reset both sources"
          testID="restore"
          onPress={() => live.saveEdits(restoreDefaults(state.edits, editing))}
          disabled={!state.edits[editing]}
        />
      </View>
    </Card>
  );
}

/** The energy preferences worth a choice, in plain words; the rest (default, dynamic) only while one is set. */
const EPP_WORDS: Record<string, string> = {
  performance: "Fastest",
  balance_performance: "Fast",
  balance_power: "Efficient",
  power: "Most efficient",
};

export function choicesShown(knob: string, choices: readonly string[], current: string): { value: string; label: string }[] {
  if (knob !== "epp") return choices.map((choice) => ({ value: choice, label: choice.replaceAll("_", " ") }));
  return choices
    .filter((choice) => choice in EPP_WORDS || choice === current)
    .map((choice) => ({ value: choice, label: EPP_WORDS[choice] ?? choice.replaceAll("_", " ") }));
}

export function limitsFor(name: string, knob: Knob, recipe: Recipe): [number, number] {
  let min = knob.min ?? 0;
  let max = knob.max ?? 100;
  const order: readonly string[] = LIMITS;
  const idx = order.indexOf(name);
  if (idx < 0) return [min, max];
  for (const [i, key] of LIMITS.entries()) {
    const value = recipe[key];
    if (typeof value !== "number") continue;
    if (i < idx) min = Math.max(min, value);
    if (i > idx) max = Math.min(max, value);
  }
  return [min, max];
}

function Frequency({ knob, value, save }: { knob: Knob; value: number; save: (khz: number) => void }) {
  const low = Math.ceil((knob.min ?? 0) / 100_000) * 100;
  const high = Math.floor((knob.max ?? 0) / 100_000) * 100;
  if (low >= high) return null;
  return (
    <Row label="CPU speed limit" detail={value === 0 ? "No frequency cap." : "Applies to all cores."}>
      <View style={{ flexDirection: "row", gap: SPACE.m, alignItems: "center" }}>
        {value > 0 && (
          <SliderValue
            testID="recipe:cpu-max-freq"
            min={low}
            max={high}
            value={Math.round(value / 1000)}
            unit="MHz"
            step={100}
            onCommit={(mhz) => save(mhz * 1000)}
          />
        )}
        <Switch testID="cap-cpu" on={value > 0} onChange={(on) => save(on ? high * 1000 : 0)} />
      </View>
    </Row>
  );
}

function RecipeRows({
  knobs,
  recipe,
  change,
}: {
  knobs: Record<string, Knob>;
  recipe: Recipe;
  change: (name: string, value: number | string | boolean) => void;
}) {
  const editable = RECIPE_KNOBS.filter(({ knob }) => knob in knobs);
  return (
    <CardRows testID="recipe">
      {editable.map(({ knob, label, unit }) => {
        const range = knobs[knob];
        const value = recipe[knob] ?? range?.value;
        if (!range) return null;
        if (knob === "cpu-max-freq") return <Frequency key={knob} knob={range} value={Number(value)} save={(next) => change(knob, next)} />;
        if (typeof range.value === "boolean")
          return (
            <Row key={knob} label={label}>
              <Switch testID={`recipe:${knob}`} on={value === true} onChange={(on) => change(knob, on)} />
            </Row>
          );
        if (range.choices)
          return (
            <Row key={knob} label={label}>
              <Segmented
                testID={`recipe:${knob}`}
                options={choicesShown(knob, range.choices, String(value))}
                value={String(value)}
                onChange={(next) => change(knob, next)}
              />
            </Row>
          );
        const [min, max] = limitsFor(knob, range, recipe);
        return (
          <Row key={knob} label={label}>
            {max > min ? (
              <SliderValue
                testID={`recipe:${knob}`}
                value={Number(value)}
                min={min}
                max={max}
                unit={unit ?? range.unit}
                onCommit={(next) => change(knob, next)}
              />
            ) : (
              <Note>{`${String(value)} ${unit ?? ""} · Adjust the adjacent limits first`}</Note>
            )}
          </Row>
        );
      })}
    </CardRows>
  );
}
