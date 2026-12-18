/**
 * A fan's curve you drag: 8 points (temperature across, duty up), the live
 * temperature on it in temperature's teal, and Restore and Apply under it
 * (Apply writes it through dashi-hardware, which asks for the password
 * once; Restore puts the firmware's back). The Overview's Fans card and the
 * Fans tab draw the same editor, small and large.
 */

import { Button, Note, SPACE, TYPE, useColors, useSurface } from "@dashi/ui";
import { type Bounds, Svg, Text, View } from "@mirinjs/metal";
import { useEffect, useRef, useState } from "react";
import { fanSelection } from "../controls.ts";
import { curveLayers, fromPlot, isValidCurve, movePoint, nearest, type Plot } from "../curve.ts";
import type { Point } from "../hardware.ts";
import { slot } from "../profiles.ts";
import type { Selection } from "../tuning.ts";
import { useLive } from "./controls.tsx";
import { CURVE_PLOT } from "./measures.ts";
import { useTemperatureColour } from "./parts.tsx";

export interface FanCurve {
  points: Point[] | null;
  setPoints: (points: Point[]) => void;
  message: string | null;
  restore: () => void;
  apply: () => void;
}

/** A fan's curve as dashi-hardware has it, edited here until applied. */
export function useFanCurve(fan: string | null, editing?: Selection): FanCurve {
  const { live, state } = useLive();
  const source = editing ?? fanSelection(state);
  const key = source ? slot(source.mode, source.column) : "";
  const saved = fan ? state.fans[key]?.[fan] : null;
  const revision = state.power?.recipeRevision;
  const [points, setPoints] = useState<Point[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!fan || !key || revision === null) return;
    setMessage(null);
    if (saved) {
      setPoints(saved);
      return;
    }
    let current = true;
    setPoints(null);
    live.hardware
      .fanCurve(fan)
      .then((curve) => current && setPoints(curve))
      .catch((error) => current && setMessage(String(error)));
    return () => {
      current = false;
    };
  }, [fan, live, key, saved, revision]);
  const fail = (error: unknown): void => setMessage(String(error));
  return {
    points,
    setPoints,
    message,
    restore: () => {
      if (!fan) return;
      void live
        .setFans(null, editing)
        .then(() => live.hardware.fanCurve(fan))
        .then(setPoints)
        .catch(fail);
    },
    apply: () => {
      if (!fan || !points) return;
      void live
        .setFans({ [fan]: points }, editing)
        .then(() => setMessage("Saved."))
        .catch(fail);
    },
  };
}

/** The plot: drag a point; the grid, the curve, its points, and the live temperature with the fan's place on the curve. */
export function CurvePlot({ curve, height, now, testID = "curve" }: { curve: FanCurve; height: number; now: number | null; testID?: string }) {
  const colors = useColors();
  const surface = useSurface();
  const teal = useTemperatureColour();
  const laid = useRef<Bounds | null>(null);
  const [width, setWidth] = useState<number>(CURVE_PLOT.guess);
  const [held, setHeld] = useState<number | null>(null);
  const { points } = curve;
  if (!points) return <View style={{ height }} />;
  const plot: Plot = { width, height, pad: CURVE_PLOT.pad };
  const layers = curveLayers(points, plot, held, now);
  const at = { position: "absolute" as const, left: 0, top: 0 };
  const draw = (markup: string, color: string) => (
    <View style={at}>
      <Svg markup={markup} width={width} height={height} color={color} />
    </View>
  );
  return (
    <View
      testID={testID}
      accessibilityLabel="Fan curve"
      onLayout={(bounds) => {
        laid.current = bounds;
        if (Math.abs(bounds.width - width) >= 1) setWidth(Math.floor(bounds.width));
      }}
      onPointer={(event) => {
        const box = event.bounds ?? laid.current;
        if (!box) return;
        const x = ((event.x - box.x) / box.width) * plot.width;
        const y = ((event.y - box.y) / box.height) * plot.height;
        const index = event.phase === "down" ? nearest(points, x, y, plot) : held;
        if (event.phase === "up") setHeld(null);
        if (index === null) return;
        if (event.phase === "down") setHeld(index);
        const [t, p] = fromPlot(x, y, plot);
        curve.setPoints(movePoint(points, index, t, p));
      }}
      style={{ height, position: "relative" }}
    >
      {draw(layers.grid, colors.separator)}
      {layers.now && draw(layers.now, teal)}
      {draw(layers.curve, colors.accentInk)}
      {draw(layers.centres, surface.card)}
    </View>
  );
}

/** Under the plot: the hint (its range) at the left, Restore and Apply at the right; what happened under them. */
export function CurveActions({ curve, testPrefix = "fan" }: { curve: FanCurve; testPrefix?: string }) {
  const colors = useColors();
  const first = curve.points?.[0]?.[0];
  const last = curve.points?.at(-1)?.[0];
  const hint = first === undefined || last === undefined ? "Drag a point" : `Drag a point · ${Math.round(first)}° to ${Math.round(last)}°`;
  return (
    <View style={{ flexDirection: "column", gap: SPACE.m }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE.inset }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>
            {hint}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: SPACE.m, flexShrink: 0 }}>
          <Button label="Restore" size="small" testID={`${testPrefix}-restore`} onPress={curve.restore} />
          <Button
            label="Apply"
            size="small"
            testID={`${testPrefix}-apply`}
            primary
            disabled={!curve.points || !isValidCurve(curve.points)}
            onPress={curve.apply}
          />
        </View>
      </View>
      {curve.message && <Note>{curve.message}</Note>}
    </View>
  );
}
