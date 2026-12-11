/**
 * The popover under the menu bar item, as the 0.11 board draws it: a header
 * (the name, and the live line of temperature · fan · watts), the last 30
 * minutes of temperature on a well, the mode as one segmented control, a
 * row each for the keyboard light, the lid lights (only with a Slash bar)
 * and the charge limit, a separator, then "Open ASUS Control…".
 */

import { MENU, MenuRow, SEGMENTED_WINDOW, TYPE, useColors, WEIGHT } from "@dashi/ui";
import { Text, View } from "@mirinjs/metal";
import { useState } from "react";
import { liveLine } from "../sensors.ts";
import { useLive } from "./controls.tsx";
import { POPOVER, WELL_HEIGHT } from "./measures.ts";
import { LiveFigures, ModeControl, QuickRows, TemperatureGraph } from "./parts.tsx";

/** The popover's hairline edge, inside its size; the separator is one too. */
const EDGE = 1;

/** The popover's size: `rows` quick rows (three with a Slash bar, two without). */
export function popoverSize(rows: number): { width: number; height: number } {
  const { pad, gap, row } = POPOVER;
  // pad, the header, the well, the mode, the rows, the separator, "Open ASUS Control…", pad; a gap between each.
  const height = pad + TYPE.panel.name.line + gap + WELL_HEIGHT + gap + SEGMENTED_WINDOW.height + gap + rows * row + gap + EDGE + gap + row + pad + 2 * EDGE;
  return { width: POPOVER.width, height };
}

export const POPOVER_SIZE = popoverSize(3);

function Header() {
  const colors = useColors();
  const { state } = useLive();
  const line = liveLine(state.readings);
  const quiet = state.problem ?? (line ? null : state.machine ? "No temperature or fan readings here" : "Reading the sensors…");
  return (
    <View
      testID="live-line"
      accessibilityRole="status"
      accessibilityLabel={quiet ?? line}
      style={{ height: TYPE.panel.name.line, flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: POPOVER.gap }}
    >
      <Text numberOfLines={1} style={{ fontSize: TYPE.panel.name.size, fontWeight: WEIGHT.semibold, color: colors.text }}>
        ASUS Control
      </Text>
      <View style={{ flexShrink: 1, minWidth: 0, alignItems: "flex-end" }}>
        {quiet ? (
          <Text numberOfLines={1} style={{ fontSize: TYPE.panel.detail.size, color: colors.textMuted }}>
            {quiet}
          </Text>
        ) : (
          <LiveFigures />
        )}
      </View>
    </View>
  );
}

function OpenRow({ onPress }: { onPress: () => void }) {
  const [lit, setLit] = useState(false);
  // Its words in line with the rows' above it: the row's own inset hangs out into the popover's padding.
  return (
    <View style={{ marginLeft: -MENU.inset, marginRight: -MENU.inset }}>
      <MenuRow testID="open-window" label="Open ASUS Control…" ticks={false} lit={lit} height={POPOVER.row} focusable onHoverChange={setLit} onPress={onPress} />
    </View>
  );
}

export function AsusPopover({ onOpenWindow }: { onOpenWindow: () => void }) {
  const colors = useColors();
  return (
    <View
      testID="asus-popover"
      style={{
        flex: 1,
        flexDirection: "column",
        gap: POPOVER.gap,
        padding: POPOVER.pad,
        borderRadius: POPOVER.radius,
        backgroundColor: colors.menu,
        borderWidth: EDGE,
        borderColor: colors.menuEdge,
      }}
    >
      <Header />
      <TemperatureGraph />
      <ModeControl />
      <QuickRows />
      <View style={{ height: EDGE, flexShrink: 0, backgroundColor: colors.separator }} />
      <OpenRow onPress={onOpenWindow} />
    </View>
  );
}
