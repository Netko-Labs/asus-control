/**
 * Advanced (dashiOS spec, CPU tuning A–E): each mode's recipe; the Curve
 * Optimizer, applied with a countdown that puts it back unless kept
 * (dashi-hardware's SetCurveOptimizer and ConfirmTuning, its boot guard
 * behind them); the three power limits now; boost and the preference; the
 * graphics card's limits; the panel's overdrive; the battery's charge limit
 * to the percent; and what the laptop's own keys do. Every range is the
 * firmware's.
 */

import { Note, Row, Segmented, Switch } from "@dashi/ui";
import type { ReactNode } from "react";
import { useState } from "react";
import { BatterySection } from "./battery.tsx";
import { Card, CardNote, CardRows } from "./cards.tsx";
import { SliderValue, useLive } from "./controls.tsx";
import { DeviceLinks } from "./device-links.tsx";
import { GamingSection } from "./gaming.tsx";
import { GraphicsCard } from "./graphics.tsx";
import { type Trial, Undervolt } from "./optimizer.tsx";
import { choicesShown, limitsFor, RecipesSection } from "./power.tsx";
import { KeysCard } from "./sensors.tsx";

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
  const current = Object.fromEntries(Object.entries(knobs).map(([k, v]) => [k, v.value]));
  const present = list.filter(({ knob }) => knob in knobs);
  if (present.length === 0) return <Note>This machine doesn't have these.</Note>;
  return (
    <CardRows>
      {present.map(({ knob, label, unit }) => {
        const range = knobs[knob];
        if (!range) return null;
        const [min, max] = limitsFor(knob, range, current);
        if (max <= min) return <Row key={knob} label={label} detail={`${range.value} ${unit} · Adjust the adjacent limits first`} />;
        return (
          <Row key={knob} label={label}>
            <SliderValue
              testID={`knob:${knob}`}
              value={Number(range?.value)}
              min={min}
              max={max}
              unit={unit}
              onCommit={(value) => void live.setKnob(knob, value)}
            />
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
            <Segmented
              testID="epp"
              options={choicesShown("epp", epp.choices, String(epp.value))}
              value={String(epp.value)}
              onChange={(value) => void live.setKnob("epp", value)}
            />
          </Row>
        )}
      </CardRows>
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

const SECTIONS = [
  { value: "power", label: "Power" },
  { value: "graphics", label: "Graphics" },
  { value: "battery", label: "Battery" },
  { value: "gaming", label: "Gaming" },
  { value: "keys", label: "Keys & devices" },
] as const;
export function AdvancedTab({ onAsk, initial, revision }: { onAsk: (ask: Trial) => void; initial: string; revision: number }) {
  const [section, setSection] = useState(() => SECTIONS.find((s) => s.value === initial)?.value ?? "power");
  return (
    <>
      <Segmented testID="advanced-section" options={[...SECTIONS]} value={section} onChange={setSection} />
      {section === "power" && (
        <>
          <RecipesSection />
          <Titled
            title="Power limits now"
            testID="card:limits"
            note="Temporary changes last until the next mode switch. Save persistent limits in Recipes above."
          >
            <KnobSliders list={LIMITS} />
          </Titled>
          <ProcessorCard />
          <Titled title="Curve Optimizer" testID="card:undervolt" note="Offsets require confirmation and stay out of profiles.">
            <Undervolt key={revision} onAsk={onAsk} />
          </Titled>
        </>
      )}
      {section === "graphics" && (
        <>
          <GraphicsCard />
          <Titled title="GPU limits now" testID="card:gpu-limits" note="Use Power › Recipes to save limits for each mode.">
            <KnobSliders list={GRAPHICS} />
          </Titled>
        </>
      )}
      {section === "battery" && <BatterySection />}
      {section === "gaming" && <GamingSection />}
      {section === "keys" && (
        <>
          <KeysCard />
          <DeviceLinks />
        </>
      )}
    </>
  );
}
