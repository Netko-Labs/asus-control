/**
 * Lighting, in the card language: the keyboard's level; the lid's Slash bar
 * drawn as it will play, with its switch, animation, brightness and speed;
 * and when it shows. Both through dashi-hardware (kbd-backlight, Slash).
 * With no Slash bar, there are no lid cards.
 */

import { Choices, Note, ON_COLOUR, Row, Segmented, Switch, TRUE_BLACK, useColors } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { useEffect, useState } from "react";
import { levelName } from "../levels.ts";
import { frameMs, modeName, SEGMENTS, SHOW_FLAGS, slashFrame } from "../slash.ts";
import { AuraCard, KeyboardIdle } from "./aura.tsx";
import { Card, CardRows } from "./cards.tsx";
import { SliderValue, useLive } from "./controls.tsx";
import { CARD, SLASH } from "./measures.ts";

/**
 * The bar as it will light: slanted segments, each as bright as the animation's frame says, scaled by the
 * brightness. A picture of the lid, so it is the lid's own colours by day and by night: white light on black.
 */
export function SlashPreview({ mode, interval, brightness, on }: { mode: string; interval: number; brightness: number; on: boolean }) {
  const colors = useColors();
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setFrame((n) => n + 1), frameMs(interval));
    return () => clearInterval(timer);
  }, [interval, on]);
  const lights = on ? slashFrame(mode, frame) : Array.from({ length: SEGMENTS }, () => 0);
  return (
    <View
      testID="slash-preview"
      style={{
        height: SLASH.height,
        borderRadius: CARD.radius,
        backgroundColor: TRUE_BLACK.lift,
        borderWidth: CARD.edge,
        borderColor: colors.separator,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ flexDirection: "row", gap: SLASH.gap, alignItems: "flex-end" }}>
        {lights.map((light, at) => (
          <View
            key={at}
            style={{
              width: SLASH.segment,
              height: SLASH.tall,
              marginBottom: at * SLASH.rise,
              borderRadius: SLASH.radius,
              backgroundColor: ON_COLOUR,
              opacity: SLASH.dim + (1 - SLASH.dim) * light * (SLASH.floor + ((1 - SLASH.floor) * brightness) / 255),
            }}
          />
        ))}
      </View>
    </View>
  );
}

function LidCards() {
  const { live, state } = useLive();
  const slash = state.slash;
  if (!slash) return null;
  return (
    <>
      <Card title="Lid" detail="The Slash bar on the lid, as it will play" testID="card:lid">
        <SlashPreview mode={slash.mode} interval={slash.interval} brightness={slash.brightness} on={slash.enabled} />
        <CardRows>
          <Row label="Lid lights">
            <Switch testID="slash-on" on={slash.enabled} onChange={(on) => void live.withSlash((each) => each.setEnabled(on))} />
          </Row>
          <Row label="Animation" stack>
            <Choices
              testID="slash-mode"
              options={slash.modes.map((mode) => ({ value: mode, label: modeName(mode) }))}
              value={slash.mode}
              onChange={(mode) => void live.withSlash((each) => each.setMode(mode))}
            />
          </Row>
          <Row label="Brightness">
            <SliderValue
              testID="slash-brightness"
              value={slash.brightness}
              min={0}
              max={255}
              onCommit={(value) => void live.withSlash((each) => each.setBrightness(value))}
            />
          </Row>
          <Row label="Speed" detail="Slower to the right.">
            <SliderValue
              testID="slash-interval"
              value={slash.interval}
              min={0}
              max={5}
              onCommit={(value) => void live.withSlash((each) => each.setInterval(value))}
            />
          </Row>
        </CardRows>
      </Card>
      <Card title="Shows" testID="card:shows">
        <CardRows>
          {SHOW_FLAGS.map((flag) => (
            <Row key={flag.property} label={flag.label}>
              <Switch
                testID={`slash:${flag.property}`}
                on={slash.show[flag.property]}
                onChange={(on) => void live.withSlash((each) => each.setShow(flag.property, on))}
              />
            </Row>
          ))}
        </CardRows>
      </Card>
    </>
  );
}

export function LightingPane() {
  const { live, state } = useLive();
  const keyboard = state.machine?.knobs["kbd-backlight"];
  const levels = state.machine?.lighting.keyboardLevels ?? keyboard?.max ?? null;
  return (
    <>
      <Card title="Keyboard" testID="card:keyboard">
        {keyboard && levels !== null ? (
          <CardRows>
            <Row label="Brightness" detail="Fn F4 changes it too.">
              <Segmented
                testID="kbd-level"
                options={Array.from({ length: levels + 1 }, (_, level) => ({ value: level, label: levelName(level) }))}
                value={Number(keyboard.value)}
                onChange={(value) => void live.setKnob("kbd-backlight", value)}
              />
            </Row>
          </CardRows>
        ) : (
          <Note>This keyboard has no light Dashi can set.</Note>
        )}
      </Card>
      {keyboard && <KeyboardIdle />}
      <AuraCard />
      <LidCards />
    </>
  );
}
