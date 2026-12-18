/**
 * Overview, as the 0.11 board draws it: four cards two by two. Now (the
 * processor's and the graphics card's temperatures and the watts drawn, big,
 * each fan's speed in a tile, the last 30 minutes of temperature), Power mode (the modes as four tiles,
 * what Automatic chose, the recipe in effect and "Change limits…"), Fans
 * (the curve you drag, with Restore and Apply), Lighting and battery (the
 * keyboard's level, the lid lights, the charge limit). Every sensor with its
 * last hour follows in a card of its own.
 */

import { FigureText, Segmented, Slider, SPACE, Switch, TextLink, TYPE, useColors, WEIGHT } from "@dashi/ui";
import { Text, View } from "@mirinjs/metal";
import { levelName } from "../levels.ts";
import { modeInEffect } from "../modes.ts";
import { defaultsFor, effective, recipeLine } from "../recipes.ts";
import { formatWhole, liveNumbers } from "../sensors.ts";
import type { TabId } from "../tabs.ts";
import { BigFigure, Card, CardNote, FigureTile, Pair } from "./cards.tsx";
import { useLive } from "./controls.tsx";
import { CurveActions, CurvePlot, useFanCurve } from "./fan-curve.tsx";
import { CARD, CURVE_PLOT, GRAPH, HALF_CARD_INNER, segmentWidth, WINDOW } from "./measures.ts";
import { ModeTiles } from "./mode-tiles.tsx";
import { TemperatureGraph } from "./parts.tsx";
import { SensorsCard } from "./sensors.tsx";

function NowCard() {
  const { state } = useLive();
  const { celsius, watts } = liveNumbers(state.readings);
  const gpu = state.readings.find((reading) => reading.id === "gpu")?.value ?? null;
  const fans = state.readings.filter((reading) => reading.unit === "rpm");
  return (
    <Card title="Now" testID="box:now">
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: SPACE.xl }}>
        <BigFigure value={celsius === null ? "—" : `${celsius}°`} label="CPU" />
        {gpu !== null && <BigFigure value={`${gpu}°`} label="GPU" quiet />}
        {watts !== null && <BigFigure value={`${formatWhole(watts)} W`} label="Drawing" quiet />}
      </View>
      {fans.length > 0 && (
        <Pair gap={SPACE.m}>
          {fans.map((fan) => (
            <FigureTile key={fan.id} testID={`now:${fan.id}`} label={fan.label} value={`${formatWhole(fan.value)} rpm`} />
          ))}
        </Pair>
      )}
      <TemperatureGraph width={HALF_CARD_INNER - 2 * GRAPH.pad} />
    </Card>
  );
}

function PowerCard({ onGo }: { onGo: (place: string) => void }) {
  const { state } = useLive();
  const machine = state.machine;
  const profile = machine?.knobs["platform-profile"];
  const running = modeInEffect(profile, state.power);
  if (!machine || (!profile && !state.power)) {
    return (
      <Card title="Power mode" testID="box:power">
        <CardNote>{state.problem ?? "dashi-hardware doesn't report a power mode on this machine."}</CardNote>
      </Card>
    );
  }
  const column = state.plugged ? "plugged" : "battery";
  // Automatic says what it chose and why, in Dashi's words (as Settings and Control Center do).
  const why = state.power?.choice === "automatic" ? state.power.why : null;
  return (
    <Card title="Power mode" testID="box:power">
      <ModeTiles gap={SPACE.m} />
      {why && <CardNote>{`${why}.`}</CardNote>}
      {running && <CardNote>{recipeLine(running, column, effective(running, column, defaultsFor(machine, state.power), state.edits, machine.knobs))}</CardNote>}
      <View style={{ flexDirection: "row" }}>
        <TextLink testID="go:limits" label="Change limits…" onPress={() => onGo("limits")} />
      </View>
    </Card>
  );
}

function FansCard() {
  const { state } = useLive();
  const fan = state.machine?.fans.find((each) => each.curve) ?? null;
  const curve = useFanCurve(fan?.id ?? null);
  if (!fan)
    return (
      <Card title="Fans" testID="box:fans">
        <CardNote>This machine's fans don't take a custom curve.</CardNote>
      </Card>
    );
  return (
    <Card title="Fans" detail={`${fan.label} curve`} testID="box:fans">
      <CurvePlot curve={curve} height={CURVE_PLOT.small} now={liveNumbers(state.readings).celsius} testID="fan-thumb" />
      <CurveActions curve={curve} testPrefix="overview-fan" />
    </Card>
  );
}

function LightingCard() {
  const colors = useColors();
  const { live, state } = useLive();
  const knobs = state.machine?.knobs ?? {};
  const keyboard = knobs["kbd-backlight"];
  const charge = knobs["charge-limit"];
  const levels = state.machine?.lighting.keyboardLevels ?? keyboard?.max ?? null;
  const row = { flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, minHeight: CARD.row };
  const words = { fontSize: TYPE.body.size, color: colors.text };
  return (
    <Card title="Lighting and battery" testID="box:lighting">
      {keyboard && levels !== null && (
        <View style={{ flexDirection: "column", gap: SPACE.xs }}>
          <Text style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>Keyboard light</Text>
          <Segmented
            testID="overview-keyboard"
            options={Array.from({ length: levels + 1 }, (_, level) => ({ value: level, label: levelName(level) }))}
            value={Number(keyboard.value)}
            segmentWidth={segmentWidth(HALF_CARD_INNER, levels + 1)}
            onChange={(level) => void live.setKnob("kbd-backlight", level)}
          />
        </View>
      )}
      {state.slash && (
        <View style={row}>
          <Text style={words}>Lid lights</Text>
          <Switch testID="lid" label="Lid lights" on={state.slash.enabled} onChange={(on) => void live.withSlash((slash) => slash.setEnabled(on))} />
        </View>
      )}
      {charge && (
        <View style={{ flexDirection: "column" }}>
          <View style={row}>
            <Text style={words}>Stop charging at</Text>
            <FigureText style={{ ...words, fontWeight: WEIGHT.semibold }}>{`${Number(state.power?.plan?.chargeLimit ?? charge.value)}%`}</FigureText>
          </View>
          <Slider
            testID="overview-charge"
            value={Number(state.power?.plan?.chargeLimit ?? charge.value)}
            range={{ min: charge.min ?? 20, max: charge.max ?? 100, step: 5 }}
            width={HALF_CARD_INNER}
            onCommit={(value) => void live.setKnob("charge-limit", value)}
          />
        </View>
      )}
    </Card>
  );
}

export function OverviewTab({ onGo }: { onGo: (place: TabId | string) => void }) {
  return (
    <View style={{ flexDirection: "column", gap: WINDOW.gap }}>
      <Pair gap={WINDOW.gap}>
        <NowCard />
        <PowerCard onGo={onGo} />
        <FansCard />
        <LightingCard />
      </Pair>
      <SensorsCard />
    </View>
  );
}
