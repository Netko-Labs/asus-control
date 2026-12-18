/**
 * The live store's hook, and a kit slider with its value beside it (a
 * setting's limit, a lid's brightness): the slider is @dashi/ui's, and it
 * writes once, when the drag settles.
 */

import { FigureText, Slider, SPACE, TYPE, useColors } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import type { Live, LiveState } from "../live.ts";
import { SLIDER_VALUE } from "./measures.ts";

export const LiveContext = createContext<Live | null>(null);

export function useLive(): { live: Live; state: LiveState } {
  const live = useContext(LiveContext);
  if (!live) throw new Error("ASUS Control's store is not provided");
  return { live, state: useSyncExternalStore(live.subscribe, live.getSnapshot) };
}

/** A kit slider over [min, max] in `step`s, its value at its right; `onCommit` once the drag settles, so a drag is one write. */
export function SliderValue({
  value,
  min,
  max,
  step = 1,
  width = SLIDER_VALUE.width,
  unit,
  testID,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  width?: number;
  unit?: string;
  testID: string;
  onCommit: (value: number) => void;
}) {
  const colors = useColors();
  const [shown, setShown] = useState(value);
  const within = (next: number) => Math.min(max, Math.max(min, min + Math.round((next - min) / step) * step));
  useEffect(() => setShown(value), [value]);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.gap }}>
      <Slider
        testID={testID}
        value={shown}
        range={{ min, max, step }}
        width={width}
        onChange={(next) => setShown(within(next))}
        onCommit={(next) => {
          const settled = within(next);
          setShown(settled);
          // Always written: the prop may lag a write still on its way, and the same value again is harmless.
          onCommit(settled);
        }}
      />
      <View style={{ width: SLIDER_VALUE.value, alignItems: "flex-end" }}>
        <FigureText style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>{`${shown}${unit ? ` ${unit}` : ""}`}</FigureText>
      </View>
    </View>
  );
}
