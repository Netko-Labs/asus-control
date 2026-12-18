/**
 * The popover's pieces (the board's "ASUS Control" popover): the header's
 * live line, the 30-minute graph on its well, the mode as one segmented
 * control, and the rows for the keyboard light, the lid lights and the
 * charge limit. Every control is @dashi/ui's; the measures are measures.ts'.
 */

import { FigureText, Segmented, Slider, SPACE, Switch, TYPE, toneOf, useColors, useDark, useSurface, withAlpha } from "@dashi/ui";
import { Svg, Text, View } from "@mirinjs/metal";
import type { ReactNode } from "react";
import type { LiveState } from "../live.ts";
import { chosenMode, type ModeChoice, modeOptions, shortModeLabel } from "../modes.ts";
import { downsample, formatWhole, liveNumbers, recent, sparkline } from "../sensors.ts";
import { useLive } from "./controls.tsx";
import { GRAPH, GRAPH_WIDTH, POPOVER, POPOVER_INNER, segmentWidth } from "./measures.ts";

/** Temperature's colour across ASUS Control: teal's ink (its night tone by night, its light ink by day). */
export function useTemperatureColour(): string {
  return toneOf("teal", useDark()).ink;
}

/** "52° · 2,400 rpm · 18 W": what is known only, in tabular figures so it holds still as it changes. */
export function liveFigures(celsius: number | null, rpm: number | null, watts: number | null): string {
  return [celsius === null ? null : `${celsius}°`, rpm === null ? null : `${formatWhole(rpm)} rpm`, watts === null ? null : `${formatWhole(watts)} W`]
    .filter(Boolean)
    .join(" · ");
}

export function LiveFigures() {
  const colors = useColors();
  const { state } = useLive();
  const { celsius, rpm, watts } = liveNumbers(state.readings);
  return (
    <View testID="live-numbers">
      <FigureText numberOfLines={1} style={{ fontSize: TYPE.panel.detail.size, color: colors.textMuted }}>
        {liveFigures(celsius, rpm, watts)}
      </FigureText>
    </View>
  );
}

/** The processor's temperature over the last 30 minutes, on a well: the line, a wash under it, and "30 min ago … Now". */
export function TemperatureGraph({ width = GRAPH_WIDTH }: { width?: number }) {
  const colors = useColors();
  const surface = useSurface();
  const teal = useTemperatureColour();
  const { live } = useLive();
  const { height, line } = GRAPH;
  // A point every 4 points or so: the samples are whole degrees, and averaging them draws the trend, not the rounding.
  const path = sparkline(downsample(recent(live.history.of("cpu"), GRAPH.minutes), Math.max(2, Math.round(width / 4))), width, height, {
    minSpan: 8,
    inset: line,
  });
  const svg = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${body}</svg>`;
  const at = { position: "absolute" as const, left: 0, top: 0 };
  const micro = { fontSize: TYPE.panel.micro.size, color: colors.textMuted };
  return (
    <View
      testID="temperature-line"
      accessibilityLabel={`CPU temperature, last ${GRAPH.minutes} minutes`}
      style={{
        flexShrink: 0,
        borderRadius: GRAPH.radius,
        backgroundColor: surface.field,
        paddingTop: GRAPH.pad,
        paddingHorizontal: GRAPH.pad,
        paddingBottom: GRAPH.foot,
      }}
    >
      <View style={{ width, height, position: "relative" }}>
        {path && (
          <>
            <View style={at}>
              <Svg markup={svg(`<path d="${path}V${height}H0Z" fill="currentColor"/>`)} width={width} height={height} color={withAlpha(teal, GRAPH.wash)} />
            </View>
            <View style={at}>
              <Svg
                markup={svg(`<path d="${path}" fill="none" stroke="currentColor" stroke-width="${line}" stroke-linejoin="round" stroke-linecap="round"/>`)}
                width={width}
                height={height}
                color={teal}
              />
            </View>
          </>
        )}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: SPACE.xxs }}>
        <Text style={micro}>{`${GRAPH.minutes} min ago`}</Text>
        <Text style={micro}>Now</Text>
      </View>
    </View>
  );
}

/**
 * The mode as one segmented control: Auto, Quiet, Balanced, Turbo. On a Dashi that tells applets its power mode, the
 * choice is Dashi's, Auto included (modes.ts); on an older one, the three modes it can set.
 */
export function ModeControl({ width = POPOVER_INNER }: { width?: number }) {
  const { live, state } = useLive();
  const profile = state.machine?.knobs["platform-profile"];
  if (!profile && !state.power) return null;
  const chosen = chosenMode(profile, state.power);
  const options = modeOptions(profile, state.power).filter((option) => option.enabled);
  return (
    <Segmented
      testID="mode"
      options={options.map((option) => ({ value: option.id, label: shortModeLabel(option.id) }))}
      value={chosen ?? ("" as ModeChoice)}
      segmentWidth={segmentWidth(width, options.length)}
      onChange={(mode) => void live.setMode(mode)}
    />
  );
}

function QuickRow({ label, children }: { label: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ height: POPOVER.row, flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: TYPE.panel.body.size, color: colors.text }}>
          {label}
        </Text>
      </View>
      {children}
    </View>
  );
}

/** The charge limit the switch stops at when turned on. */
export const CHARGE_STOP = 80;

/** The quick rows' count on this machine: the keyboard, the lid (with a Slash bar), the charge limit. */
export function quickRowCount(state: LiveState): number {
  const knobs = state.machine?.knobs ?? {};
  return [knobs["kbd-backlight"] !== undefined, state.slash !== null, knobs["charge-limit"] !== undefined].filter(Boolean).length;
}

/** Keyboard light (a slider over its levels), Lid lights (a switch; only with a Slash bar), "Stop charging at 80%" (a switch). */
export function QuickRows() {
  const { live, state } = useLive();
  const knobs = state.machine?.knobs ?? {};
  const keyboard = knobs["kbd-backlight"];
  const charge = knobs["charge-limit"];
  const levels = state.machine?.lighting.keyboardLevels ?? keyboard?.max ?? null;
  const limit = Number(state.power?.plan?.chargeLimit ?? charge?.value ?? 100);
  const stopping = limit < 100;
  return (
    <View style={{ flexDirection: "column", flexShrink: 0 }}>
      {keyboard && levels !== null && (
        <QuickRow label="Keyboard light">
          <Slider
            testID="keyboard"
            value={Number(keyboard.value)}
            range={{ min: 0, max: levels, step: 1 }}
            width={POPOVER.slider}
            onCommit={(level) => void live.setKnob("kbd-backlight", level)}
          />
        </QuickRow>
      )}
      {state.slash && (
        <QuickRow label="Lid lights">
          <Switch testID="lid" on={state.slash.enabled} label="Lid lights" onChange={(on) => void live.withSlash((slash) => slash.setEnabled(on))} />
        </QuickRow>
      )}
      {charge && (
        <QuickRow label={`Stop charging at ${stopping ? limit : CHARGE_STOP}%`}>
          <Switch testID="charge" on={stopping} label="Stop charging" onChange={(on) => void live.setKnob("charge-limit", on ? CHARGE_STOP : 100)} />
        </QuickRow>
      )}
    </View>
  );
}
