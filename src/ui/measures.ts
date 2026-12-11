/**
 * ASUS Control's own measures, each made of @dashi/ui's tokens where one
 * fits (design.html TK-1: a measure is a token or a named constant beside
 * its component). The approved board, `Asus.dc.html` (0.11), gives the
 * rest: the popover 304 wide, the graph 48 tall, the window 760 × 620.
 */

import { RADIUS, SEGMENTED_WINDOW, SPACE, TYPE } from "@dashi/ui";

/** The popover: 14 in, 12 between its parts, the panel-list radius, rows 32 tall, the keyboard's slider 120 wide. */
export const POPOVER = {
  width: 304,
  pad: SPACE.button,
  gap: SPACE.inset,
  radius: RADIUS.panelList,
  row: 32,
  slider: 120,
} as const;

/** The popover's inner width: its words, the well and the mode control span it. */
export const POPOVER_INNER = POPOVER.width - 2 * POPOVER.pad;

/** The 30-minute graph on its well: 48 tall, its line 2, the ground under it a tenth of the line's colour. */
export const GRAPH = {
  height: 48,
  line: 2,
  wash: 0.1,
  minutes: 30,
  /** The well's room: 10 round the line, 6 under the "30 min ago … Now" line. */
  pad: SPACE.gap,
  foot: SPACE.s,
  radius: RADIUS.card,
} as const;

/** The graph's own width in the popover. */
export const GRAPH_WIDTH = POPOVER_INNER - 2 * GRAPH.pad;

/** The well's height: the graph, its labels' line, the room round them. */
export const WELL_HEIGHT = GRAPH.pad + GRAPH.height + SPACE.xxs + TYPE.panel.micro.line + GRAPH.foot;

/** A segmented control as wide as `room`, its `count` segments equal (the track's inset at both ends). */
export const segmentWidth = (room: number, count: number): number => Math.floor((room - 2 * SEGMENTED_WINDOW.inset) / Math.max(count, 1));

/** The window: 760 × 620; the tabs 360 wide in the chrome row; the content 20 in, cards 16 apart. */
export const WINDOW = {
  width: 760,
  height: 620,
  tabs: 360,
  pad: SPACE.sheet,
  gap: SPACE.page,
} as const;

/** A card: the window's ground under it, 16 in, 12 between its parts. */
export const CARD = {
  radius: RADIUS.sheet,
  pad: SPACE.page,
  gap: SPACE.inset,
  /** A row of words and a switch inside a card. */
  row: 32,
  /** Its hairline edge. */
  edge: 1,
} as const;

/** A card's inner width in the Overview's two columns, at the window's size (a control that spans it is this wide). */
export const HALF_CARD_INNER = (WINDOW.width - 2 * WINDOW.pad - WINDOW.gap) / 2 - 2 * CARD.pad - 2 * CARD.edge;

/** A small tile inside a card (a fan's speed, a power mode): 10 × 12 in, a group's radius. */
export const TILE = {
  radius: RADIUS.card,
  padV: SPACE.gap,
  padH: SPACE.inset,
  gap: SPACE.xxs,
} as const;

/** The fan curve: 120 tall on the Overview, 260 on Fans; its points 10 in from the plot's edge. */
export const CURVE_PLOT = { small: 120, large: 260, pad: SPACE.gap, guess: 320 } as const;

/** A sensor's hour, beside its value. */
export const SPARK = { width: 160, height: 24, line: 1.5, value: 72 } as const;

/** A slider's value beside it, right-aligned in its own column. */
export const SLIDER_VALUE = { width: 220, value: 64 } as const;

/** The lid's Slash bar, drawn as it will light: slanted segments on a dark well; a dark segment `dim`, a lit one at least `floor` of full at the lowest brightness. */
export const SLASH = { height: 96, segment: 14, tall: 30, rise: 5, gap: SPACE.s, radius: RADIUS.check, dim: 0.08, floor: 0.25 } as const;
