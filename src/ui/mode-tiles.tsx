/**
 * The Overview's Power mode: the modes as tiles, two by two, each its name
 * and what it is for; the chosen one filled with the accent, its words
 * white. One Tab stop, the arrows between the tiles. @dashi/ui has no tile
 * that picks one of several with a line under its name, so this composes
 * one from its tokens and its tile's measures; the modes are Dashi's own
 * (modes.ts).
 */

import { OPACITY, TYPE, useColors, WEIGHT } from "@dashi/ui";
import { Text, View } from "@mirinjs/metal";
import { chosenMode, type ModeChoice, modeOptions, shortModeLabel } from "../modes.ts";
import { Pair } from "./cards.tsx";
import { useLive } from "./controls.tsx";
import { TILE } from "./measures.ts";

/** What each mode is for, in a few words. */
export const MODE_WORDS: Readonly<Record<ModeChoice, string>> = {
  automatic: "Follows what’s running",
  "low-power": "Fans slow, runs cool",
  balanced: "Everyday",
  performance: "Plugged in only",
};

function ModeTile({ id, chosen, onPress }: { id: ModeChoice; chosen: boolean; onPress: () => void }) {
  const colors = useColors();
  const name = shortModeLabel(id);
  return (
    <View
      testID={`tile:${id}`}
      focusable
      accessibilityRole="radio"
      accessibilityLabel={name}
      accessibilityState={{ checked: chosen }}
      onPress={onPress}
      style={{
        flexDirection: "column",
        gap: TILE.gap,
        paddingVertical: TILE.padV,
        paddingHorizontal: TILE.padH,
        borderRadius: TILE.radius,
        backgroundColor: chosen ? colors.selection : colors.tile,
        hoverBackgroundColor: chosen ? colors.selectionHover : colors.tileHover,
        borderWidth: 1,
        borderColor: chosen ? colors.selection : colors.separator,
        focusRingColor: colors.focusRing,
        minWidth: 0,
      }}
    >
      <Text numberOfLines={1} style={{ fontSize: TYPE.body.size, fontWeight: WEIGHT.semibold, color: chosen ? colors.onAccent : colors.text }}>
        {name}
      </Text>
      <View style={chosen ? { opacity: OPACITY.soft } : {}}>
        <Text numberOfLines={1} style={{ fontSize: TYPE.secondary.size, color: chosen ? colors.onAccent : colors.textMuted }}>
          {MODE_WORDS[id]}
        </Text>
      </View>
    </View>
  );
}

/** The modes this Dashi lets the applet pick (Auto only where Dashi offers it), as tiles; null with no power mode here. */
export function ModeTiles({ gap }: { gap: number }) {
  const { live, state } = useLive();
  const profile = state.machine?.knobs["platform-profile"];
  if (!profile && !state.power) return null;
  const chosen = chosenMode(profile, state.power);
  const options = modeOptions(profile, state.power).filter((option) => option.enabled);
  return (
    <View testID="power-mode" focusGroup accessibilityRole="radiogroup" accessibilityLabel="Power mode">
      <Pair gap={gap}>
        {options.map((option) => (
          <ModeTile key={option.id} id={option.id} chosen={option.id === chosen} onPress={() => void live.setMode(option.id)} />
        ))}
      </Pair>
    </View>
  );
}
