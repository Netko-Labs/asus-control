/** Edit a specific combination without switching the machine to it. */
import { Button, FigureText, Note, Row, Segmented, SPACE, TYPE, useColors } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { useState } from "react";
import { applyFans, FAN_CHOICES, fanChoice, fanSelection } from "../controls.ts";
import { percent } from "../curve.ts";
import { modeLabel } from "../modes.ts";
import { slot } from "../profiles.ts";
import { MODES } from "../recipes.ts";
import { formatWhole } from "../sensors.ts";
import type { Selection } from "../tuning.ts";
import { Card, CardNote } from "./cards.tsx";
import { useLive } from "./controls.tsx";
import { CurveActions, CurvePlot, useFanCurve } from "./fan-curve.tsx";
import { CURVE_PLOT } from "./measures.ts";

function Editing({ where, pick, current }: { where: Selection; pick: (next: Selection | null) => void; current: boolean }) {
  const { state, live } = useLive();
  const policy = fanChoice(state, where);
  return (
    <Card
      title="Fan settings"
      detail={current ? "In use" : "Editing another mode"}
      trailing={!current ? <Button testID="fan-follow" label="Show current" onPress={() => pick(null)} /> : undefined}
    >
      <View style={{ flexDirection: "row", gap: SPACE.gap, alignItems: "center" }}>
        <Segmented
          testID="fan-mode"
          value={where.mode}
          options={MODES.map(({ id, label }) => ({ value: id, label }))}
          onChange={(mode) => pick({ ...where, mode })}
        />
        <Segmented
          testID="fan-source"
          value={where.column}
          options={[
            { value: "plugged", label: "Plugged in" },
            { value: "battery", label: "On battery" },
          ]}
          onChange={(column) => pick({ ...where, column })}
        />
      </View>
      <Row
        label="All fans"
        detail={policy === "Custom" ? "Custom curves are saved. Auto restores firmware control." : "Auto lets the firmware choose the fan speeds."}
      >
        <Segmented
          testID="fan-preset"
          value={policy}
          options={FAN_CHOICES.map((value) => ({ value, label: value }))}
          onChange={(value) => {
            if (value !== "Custom") void applyFans(live, value, where).catch((error) => live.reportFailure(error));
          }}
        />
      </Row>
    </Card>
  );
}

export function FansPane() {
  const colors = useColors();
  const { state } = useLive();
  const fans = (state.machine?.fans ?? []).filter((f) => f.curve);
  const [fan, setFan] = useState<string | null>(null);
  const [editing, pick] = useState<Selection | null>(null);
  const chosen = fans.find((f) => f.id === fan)?.id ?? fans[0]?.id ?? null;
  const active = fanSelection(state);
  const where = editing ?? active;
  const curve = useFanCurve(chosen, where ?? undefined);
  if (!chosen) return <Note>{state.problem ?? "This machine's fans don't take a custom curve."}</Note>;
  if (!where) return <Note>Waiting for the power mode…</Note>;
  const current = where.mode === active?.mode && where.column === active.column;
  const saved = state.fans[slot(where.mode, where.column)]?.[chosen];
  const celsius = state.readings.find((r) => r.id === (chosen.includes("gpu") ? "gpu" : "cpu"))?.value ?? null;
  const rpm = fans.find((f) => f.id === chosen)?.rpm;
  const now = [celsius === null ? null : `${celsius}°`, rpm ? `${formatWhole(rpm)} rpm` : null].filter(Boolean).join(" · ");
  const picker =
    fans.length > 1 ? (
      <Segmented testID="fan" options={fans.map((each) => ({ value: each.id, label: each.label }))} value={chosen} onChange={setFan} />
    ) : undefined;
  return (
    <>
      <Editing where={where} current={current} pick={pick} />
      <Card title="Fan curve" testID="card:fan-curve" detail={now} trailing={picker}>
        <CardNote>
          {modeLabel(where.mode) +
            (where.column === "battery" ? " on battery" : " on AC") +
            (current
              ? " · Apply saves this fan. Restore resets all fans for this mode and power source."
              : saved
                ? " · Changes take effect when this mode and power source are in use."
                : " · The running curve is a starting point. Apply to save it for later.")}
        </CardNote>
        <CurvePlot curve={curve} height={CURVE_PLOT.large} now={current ? celsius : null} />
        {curve.points && (
          <FigureText style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>
            {curve.points.map(([t, p]) => `${t}° ${percent(p)}%`).join("   ")}
          </FigureText>
        )}
        <CurveActions curve={curve} />
      </Card>
    </>
  );
}
