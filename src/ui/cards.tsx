/**
 * The window's card language (the 0.11 board): a card on the window's
 * ground with a 15-point heading and, at its right, a quiet word or a
 * control; rows inside a card are @dashi/ui's `Row`s with a hairline
 * between them; a small tile holds a figure and its name. Every tab draws
 * with these.
 */

import { FigureText, ROW_INSET, TYPE, useColors, useSurface, WEIGHT } from "@dashi/ui";
import { Text, View } from "@mirinjs/metal";
import { Children, Fragment, type ReactNode } from "react";
import { CARD, TILE } from "./measures.ts";

/** A card: its heading, a quiet word or a control at the heading's right, then its parts. */
export function Card({ title, detail, trailing, testID, children }: { title: string; detail?: string; trailing?: ReactNode; testID?: string; children: ReactNode }) {
  const colors = useColors();
  const surface = useSurface();
  return (
    <View
      testID={testID}
      style={{
        flexShrink: 0,
        flexDirection: "column",
        gap: CARD.gap,
        padding: CARD.pad,
        borderRadius: CARD.radius,
        backgroundColor: surface.card,
        borderWidth: 1,
        borderColor: colors.separator,
        minWidth: 0,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: CARD.gap }}>
        <Text numberOfLines={1} style={{ fontSize: TYPE.heading.size, fontWeight: WEIGHT.semibold, color: colors.text }}>
          {title}
        </Text>
        <View style={{ flex: 1 }} />
        {detail !== undefined && (
          <View style={{ flexShrink: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>
              {detail}
            </Text>
          </View>
        )}
        {trailing}
      </View>
      {children}
    </View>
  );
}

/** A sentence under a card's heading: what the card is for. */
export function CardNote({ children }: { children: string }) {
  const colors = useColors();
  return <Text style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>{children}</Text>;
}

/** Kit rows in a card, a hairline between them; the rows' own inset lines their words up with the card's heading. */
export function CardRows({ children, testID }: { children: ReactNode; testID?: string }) {
  const colors = useColors();
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View testID={testID} style={{ flexDirection: "column", marginLeft: -ROW_INSET, marginRight: -ROW_INSET }}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 && <View style={{ height: 1, marginLeft: ROW_INSET, backgroundColor: colors.separator }} />}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

/** A small tile: its name, then its figure (a fan's speed). */
export function FigureTile({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const colors = useColors();
  return (
    <View
      testID={testID}
      style={{
        flex: 1,
        flexDirection: "column",
        gap: TILE.gap,
        paddingVertical: TILE.padV,
        paddingHorizontal: TILE.padH,
        borderRadius: TILE.radius,
        backgroundColor: colors.tile,
        borderWidth: 1,
        borderColor: colors.separator,
        minWidth: 0,
      }}
    >
      <Text numberOfLines={1} style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>
        {label}
      </Text>
      <FigureText numberOfLines={1} style={{ fontSize: TYPE.body.size, fontWeight: WEIGHT.semibold, color: colors.text }}>
        {value}
      </FigureText>
    </View>
  );
}

/** A big figure over its name (Now's temperature, the graphics card's, the watts drawn); `quiet` in the muted ink. */
export function BigFigure({ value, label, quiet, testID }: { value: string; label: string; quiet?: boolean; testID?: string }) {
  const colors = useColors();
  return (
    <View testID={testID} style={{ flexDirection: "column", flexShrink: 0 }}>
      <FigureText numberOfLines={1} style={{ fontSize: TYPE.figure.size, lineHeight: TYPE.figure.line, fontWeight: WEIGHT.semibold, color: quiet ? colors.textMuted : colors.text }}>
        {value}
      </FigureText>
      <Text style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>{label}</Text>
    </View>
  );
}

/** Two columns of equal width, `gap` apart. */
export function Pair({ children, gap }: { children: ReactNode; gap: number }) {
  return <View style={{ display: "grid", gridTemplateColumns: ["1fr", "1fr"], gap }}>{children}</View>;
}
