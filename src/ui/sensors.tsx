/**
 * Sensors: each temperature, fan, and the battery's draw now, with the last
 * hour drawn beside it in temperature's teal (while ASUS Control runs).
 * Keys: what the laptop's own keys do in Dashi. Both in the card language.
 */

import { Button, FigureText, Note, Row, SPACE, TYPE, useColors } from "@dashi/ui";
import { Svg, View } from "@mirinjs/metal";
import { downsample, formatWhole, sparkline } from "../sensors.ts";
import { Card, CardNote, CardRows } from "./cards.tsx";
import { useLive } from "./controls.tsx";
import { SPARK } from "./measures.ts";
import { useTemperatureColour } from "./parts.tsx";

export function SensorsCard() {
  const colors = useColors();
  const teal = useTemperatureColour();
  const { live, state } = useLive();
  return (
    <Card title="Sensors" detail="Each one now, with the last hour beside it" testID="card:sensors">
      {state.readings.length === 0 ? (
        <Note>No sensors can be read here.</Note>
      ) : (
        <CardRows testID="sensors">
          {state.readings.map((reading) => {
            const path = sparkline(downsample(live.history.of(reading.id), SPARK.width / 2), SPARK.width, SPARK.height, { inset: 1 });
            return (
              <Row key={reading.id} label={reading.label}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.inset }}>
                  {path && (
                    <Svg
                      markup={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SPARK.width} ${SPARK.height}"><path d="${path}" fill="none" stroke="currentColor" stroke-width="${SPARK.line}" stroke-linejoin="round"/></svg>`}
                      width={SPARK.width}
                      height={SPARK.height}
                      color={teal}
                    />
                  )}
                  <View style={{ width: SPARK.value, alignItems: "flex-end" }}>
                    <FigureText style={{ fontSize: TYPE.body.size, color: colors.text }}>
                      {`${reading.unit === "rpm" ? formatWhole(reading.value) : reading.value} ${reading.unit}`}
                    </FigureText>
                  </View>
                </View>
              </Row>
            );
          })}
        </CardRows>
      )}
    </Card>
  );
}

/** What each key Dashi knows is for (dashi-hardware's Describe names the keys; the shell's keymap acts on them). */
const KEY_WORDS: Readonly<Record<string, { key: string; does: string }>> = {
  mode: { key: "Fn F5", does: "Cycle Quiet, Balanced and Turbo in firmware" },
  lighting: { key: "Fn F4", does: "Steps the keyboard light" },
  rog: { key: "The ROG key", does: "Open Battery settings" },
  micMute: { key: "Fn F9", does: "Turns the microphone off and on" },
};

export function KeysCard() {
  const { live, state } = useLive();
  const g14 = state.machine?.model === "GA403WR";
  const keys = Object.keys(state.machine?.hotkeys ?? {}).filter((name) => name in KEY_WORDS);
  return (
    <Card
      title="Key defaults"
      testID="card:keys"
      trailing={
        live.linked ? <Button testID="open-keyboard" label="Customise keys…" onPress={() => live.request({ type: "laptop", pane: "keyboard" })} /> : undefined
      }
    >
      {keys.length > 0 && (
        <CardNote>Change these in Keyboard settings. To bind another action, select it in the launcher, choose Set shortcut and press the key.</CardNote>
      )}
      {keys.length === 0 ? (
        <Note>dashi-hardware knows no special keys on this machine.</Note>
      ) : (
        <CardRows testID="keys">
          {g14 && <Row label="M1 and M2" detail="Volume down and up" />}
          {keys.map((name) => (
            <Row
              key={name}
              label={g14 && name === "rog" ? "M4 · ROG" : g14 && name === "micMute" ? "M3 · Microphone" : (KEY_WORDS[name]?.key ?? name)}
              detail={KEY_WORDS[name]?.does}
            />
          ))}
        </CardRows>
      )}
    </Card>
  );
}
