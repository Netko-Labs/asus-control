/**
 * Advanced (dashiOS spec, CPU tuning A–E): each mode's recipe; the Curve
 * Optimizer, applied with a countdown that puts it back unless kept
 * (dashi-hardware's SetCurveOptimizer and ConfirmTuning, its boot guard
 * behind them); the three power limits now; boost and the preference; the
 * graphics card's limits; the panel's overdrive; the battery's charge limit
 * to the percent; and what the laptop's own keys do. Every range is the
 * firmware's.
 */

import { Button, FigureText, Note, Row, Segmented, Sheet, SPACE, Switch, TYPE, useColors, WEIGHT } from "@dashi/ui";
import { Text, View } from "@mirinjs/metal";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { CurveOptimizer } from "../hardware.ts";
import { Card, CardNote, CardRows } from "./cards.tsx";
import { SliderValue, useLive } from "./controls.tsx";
import { BatterySection, choicesShown, RecipesSection } from "./power.tsx";
import { KeysCard } from "./sensors.tsx";

/** How long a new undervolt waits to be kept before it goes back (as Displays does). */
export const KEEP_SECONDS = 20;

const REASONS: Readonly<Record<string, string>> = {
  lockdown: "Turn off Secure Boot to undervolt: it stops the writes the processor needs.",
  "unsupported-cpu": "This processor can't be undervolted this way.",
  rejected: "The processor didn't take a test value, so undervolting is off.",
  "not-in-database": "Dashi doesn't know this model's safe range yet.",
};

/** The countdown sheet: Revert or Keep, and it reverts by itself at 0. */
export function KeepSheet({ seconds, onKeep, onRevert }: { seconds: number; onKeep: () => void; onRevert: () => void }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const timer = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (left <= 0) onRevert();
  }, [left, onRevert]);
  const colors = useColors();
  return (
    <Sheet testID="keep-sheet" onCancel={onRevert}>
      <View style={{ flexDirection: "column", gap: SPACE.m }}>
        <Text style={{ fontSize: TYPE.body.size, fontWeight: WEIGHT.bold, color: colors.text }}>Keep these settings?</Text>
        <FigureText style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>{`They go back in ${Math.max(left, 0)} seconds unless you keep them.`}</FigureText>
        <Text style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>If the computer freezes, the next start uses the defaults.</Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE.m, marginTop: SPACE.m }}>
          <Button label="Revert" testID="revert" onPress={onRevert} />
          <Button label="Keep" testID="keep" primary onPress={onKeep} />
        </View>
      </View>
    </Sheet>
  );
}

function Undervolt({ onAsk }: { onAsk: (ask: { token: string; previous: number }) => void }) {
  const { live } = useLive();
  const [co, setCo] = useState<CurveOptimizer | null>(null);
  const [value, setValue] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    void live.hardware
      .curveOptimizer()
      .then((answer) => {
        setCo(answer);
        if (answer) setValue(answer.allCore);
      })
      .catch((error) => setMessage(String(error)));
  }, [live]);
  if (!co) return <Note>{message ?? "Asking dashi-hardware…"}</Note>;
  if (!co.available) return <Note>{REASONS[co.reason ?? ""] ?? "Undervolting isn't available on this machine."}</Note>;
  const tryIt = (): void => {
    void live.hardware
      .setCurveOptimizer(value, [], KEEP_SECONDS)
      .then((token) => onAsk({ token, previous: co.allCore }))
      .catch((error) => setMessage(String(error)));
  };
  return (
    <CardRows testID="undervolt">
      <Row label="All cores" detail="Lower runs cooler at the same speed. Too low and the computer can freeze; Dashi undoes it if it does.">
        <SliderValue testID="co-all" value={value} min={co.range[0]} max={co.range[1]} onCommit={setValue} />
      </Row>
      <Row label={`Now ${co.allCore}`}>
        <Button label={`Try for ${KEEP_SECONDS} Seconds`} testID="co-try" primary disabled={value === co.allCore} onPress={tryIt} />
      </Row>
      {message && <Note>{message}</Note>}
    </CardRows>
  );
}

const LIMITS = [
  { knob: "ppt-spl", label: "Sustained", unit: "W" },
  { knob: "ppt-sppt", label: "Short bursts", unit: "W" },
  { knob: "ppt-fppt", label: "Peak", unit: "W" },
] as const;

const GRAPHICS = [
  { knob: "nv-tgp", label: "Power", unit: "W" },
  { knob: "nv-dynamic-boost", label: "Dynamic boost", unit: "W" },
  { knob: "nv-temp-target", label: "Temperature limit", unit: "°C" },
] as const;

function KnobSliders({ list }: { list: ReadonlyArray<{ knob: string; label: string; unit: string }> }) {
  const { live, state } = useLive();
  const knobs = state.machine?.knobs ?? {};
  const present = list.filter(({ knob }) => knob in knobs);
  if (present.length === 0) return <Note>This machine doesn't have these.</Note>;
  return (
    <CardRows>
      {present.map(({ knob, label, unit }) => {
        const range = knobs[knob];
        return (
          <Row key={knob} label={label}>
            <SliderValue testID={`knob:${knob}`} value={Number(range?.value)} min={range?.min ?? 0} max={range?.max ?? 100} unit={unit} onCommit={(value) => void live.setKnob(knob, value)} />
          </Row>
        );
      })}
    </CardRows>
  );
}

/** Boost and the energy preference, when the machine has them. */
function ProcessorCard() {
  const { live, state } = useLive();
  const knobs = state.machine?.knobs ?? {};
  const boost = knobs.boost;
  const epp = knobs.epp;
  if (!boost && !epp?.choices) return null;
  return (
    <Card title="Processor" testID="card:processor">
      <CardRows>
        {boost && (
          <Row label="Boost clock" detail="Faster bursts, more heat.">
            <Switch testID="boost" on={boost.value === true} onChange={(on) => void live.setKnob("boost", on)} />
          </Row>
        )}
        {epp?.choices && (
          <Row label="Energy" stack>
            <Segmented testID="epp" options={choicesShown("epp", epp.choices, String(epp.value))} value={String(epp.value)} onChange={(value) => void live.setKnob("epp", value)} />
          </Row>
        )}
      </CardRows>
    </Card>
  );
}

function GraphicsCard() {
  const { live, state } = useLive();
  const overdrive = state.machine?.knobs["panel-overdrive"];
  return (
    <Card title="Graphics card" testID="card:graphics">
      <KnobSliders list={GRAPHICS} />
      {overdrive && (
        <CardRows>
          <Row label="Panel overdrive" detail="Sharper motion on the screen.">
            <Switch testID="overdrive" on={overdrive.value === true} onChange={(on) => void live.setKnob("panel-overdrive", on)} />
          </Row>
        </CardRows>
      )}
    </Card>
  );
}

function Titled({ title, note, testID, children }: { title: string; note: string; testID: string; children: ReactNode }) {
  return (
    <Card title={title} testID={testID}>
      <CardNote>{note}</CardNote>
      {children}
    </Card>
  );
}

export function AdvancedTab({ onAsk }: { onAsk: (ask: { token: string; previous: number }) => void }) {
  return (
    <>
      <RecipesSection />
      <Titled title="Power limits now" testID="card:limits" note="Lower runs cooler and quieter, and slower in long tasks. The mode's recipe sets them again when the mode changes.">
        <KnobSliders list={LIMITS} />
      </Titled>
      <Titled title="Undervolt" testID="card:undervolt" note="The Curve Optimizer: an offset to every core's voltage curve.">
        <Undervolt onAsk={onAsk} />
      </Titled>
      <ProcessorCard />
      <GraphicsCard />
      <BatterySection />
      <KeysCard />
    </>
  );
}
