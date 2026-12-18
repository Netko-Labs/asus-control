/** Keyboard effects are drafts until the user presses Apply. Switching
 * colors or speed never writes a stream of reports while dragging. */
import { Button, PopUpButton, RADIUS, Row, Segmented, SPACE } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { useState } from "react";
import { type Aura, DIRECTIONS, EFFECTS, hex, INITIAL_EFFECT, type Rgb, SPEEDS, sameEffect } from "../aura.ts";
import { Card, CardNote, CardRows } from "./cards.tsx";
import { SliderValue, useLive } from "./controls.tsx";

const CHANNELS = ["Red", "Green", "Blue"] as const;
function Colour({ label, slot, rgb, change }: { label: string; slot: string; rgb: Rgb; change: (rgb: Rgb) => void }) {
  const update = (at: number, next: number) => {
    const copy: Rgb = [...rgb];
    copy[at] = next;
    change(copy);
  };
  return (
    <>
      <Row label={label} detail={hex(rgb)}>
        <View style={{ width: SPACE.xl * 4, height: SPACE.xl, borderRadius: RADIUS.card, backgroundColor: hex(rgb) }} />
      </Row>
      {CHANNELS.map((name, at) => (
        <Row key={name} label={name}>
          <SliderValue testID={`aura-${slot}-${at}`} value={rgb[at] ?? 0} min={0} max={255} onCommit={(value) => update(at, value)} />
        </Row>
      ))}
    </>
  );
}

export function AuraCard() {
  const { live, state } = useLive();
  const light = state.machine?.lighting;
  const [draft, setDraft] = useState<Aura | null>(null);
  const [saving, setSaving] = useState(false);
  if (!light?.aura) return null;
  const current = light.auraSettings;
  const value = draft ?? current ?? INITIAL_EFFECT;
  const color = value.mode === "static" || value.mode === "breathe" || value.mode === "pulse";
  const change = (next: Partial<Aura>) => setDraft((prev) => ({ ...(prev ?? current ?? INITIAL_EFFECT), ...next }));
  const apply = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await live.setAura(value);
      setDraft((x) => (x === draft ? null : x));
    } catch (error) {
      live.reportFailure(error);
    } finally {
      setSaving(false);
    }
  };
  const controls = (
    <View style={{ flexDirection: "row", gap: SPACE.m }}>
      {draft && <Button testID="aura-cancel" label="Discard" disabled={saving} onPress={() => setDraft(null)} />}
      <Button
        testID="aura-apply"
        label={saving ? "Applying…" : "Apply lighting"}
        disabled={state.working || saving || sameEffect(value, current)}
        primary
        onPress={() => void apply()}
      />
    </View>
  );
  return (
    <Card testID="card:aura" title="Keyboard colour" trailing={controls}>
      <CardNote>
        {current
          ? "The last applied effect is saved with your profiles."
          : "The keyboard cannot report its current colour. Apply an effect once to include it in profiles."}
      </CardNote>
      <CardRows>
        <Row label="Effect">
          <PopUpButton testID="aura-effect" value={value.mode} options={EFFECTS} onChange={(mode) => change({ mode })} />
        </Row>
        {value.mode !== "static" && (
          <Row label="Speed">
            <Segmented testID="aura-speed" value={value.speed} options={[...SPEEDS]} onChange={(speed) => change({ speed })} />
          </Row>
        )}
        {value.mode === "rainbow-wave" && (
          <Row label="Direction">
            <Segmented testID="aura-direction" value={value.direction} options={[...DIRECTIONS]} onChange={(direction) => change({ direction })} />
          </Row>
        )}
        {color && <Colour label="Primary colour" slot="primary" rgb={value.primary} change={(primary) => change({ primary })} />}
        {value.mode === "breathe" && <Colour label="Second colour" slot="secondary" rgb={value.secondary} change={(secondary) => change({ secondary })} />}
      </CardRows>
    </Card>
  );
}

export function KeyboardIdle() {
  const { live, state } = useLive();
  const plan = state.power?.plan;
  if (plan?.keyboardIdleBattery === undefined || plan.keyboardIdlePlugged === undefined) return null;
  return (
    <Card title="Keyboard timeout" detail="Restore brightness on the next input." testID="card:keyboard-idle">
      <CardRows>
        {(["keyboardIdlePlugged", "keyboardIdleBattery"] as const).map((key) => {
          const value = plan[key] ?? 0;
          const items = [...new Set([0, 10, 30, 60, 120, 300, 600, value])]
            .sort((a, b) => a - b)
            .map((seconds) => ({ value: seconds, label: seconds === 0 ? "Never" : seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} sec` }));
          return (
            <Row key={key} label={key === "keyboardIdlePlugged" ? "Plugged in" : "On battery"}>
              <PopUpButton testID={key} value={value} options={items} onChange={(next) => live.setPlan({ [key]: next })} />
            </Row>
          );
        })}
      </CardRows>
    </Card>
  );
}
