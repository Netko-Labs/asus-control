/**
 * Fans: each fan's curve in the card language, large: the fan picked at the
 * card's right, its live temperature and speed, the curve you drag, each
 * point in words under it, then Restore and Apply.
 */

import { FigureText, Note, Segmented, TYPE, useColors } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { useState } from "react";
import { percent } from "../curve.ts";
import { formatWhole } from "../sensors.ts";
import { Card } from "./cards.tsx";
import { useLive } from "./controls.tsx";
import { CurveActions, CurvePlot, useFanCurve } from "./fan-curve.tsx";
import { CURVE_PLOT } from "./measures.ts";

export function FansPane() {
  const colors = useColors();
  const { state } = useLive();
  const fans = (state.machine?.fans ?? []).filter((fan) => fan.curve);
  const [fan, setFan] = useState<string | null>(null);
  const chosen = fan ?? fans[0]?.id ?? null;
  const curve = useFanCurve(chosen);
  if (fans.length === 0 || !chosen) return <Note>{state.problem ?? "This machine's fans don't take a custom curve."}</Note>;
  const celsius = state.readings.find((reading) => reading.id === (chosen.includes("gpu") ? "gpu" : "cpu"))?.value ?? null;
  const rpm = state.machine?.fans.find((each) => each.id === chosen)?.rpm;
  const now = [celsius === null ? null : `${celsius}°`, rpm ? `${formatWhole(rpm)} rpm` : null].filter(Boolean).join(" · ");
  const picker = fans.length > 1 ? <Segmented testID="fan" options={fans.map((each) => ({ value: each.id, label: each.label }))} value={chosen} onChange={setFan} /> : undefined;
  return (
    <Card title="Fan curve" testID="card:fan-curve" {...(now ? { detail: now } : {})} {...(picker ? { trailing: picker } : {})}>
      <CurvePlot curve={curve} height={CURVE_PLOT.large} now={celsius} />
      {curve.points && (
        <FigureText style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>{curve.points.map(([t, p]) => `${t}° ${percent(p)}%`).join("   ")}</FigureText>
      )}
      <CurveActions curve={curve} />
    </Card>
  );
}
