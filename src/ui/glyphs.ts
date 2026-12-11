/**
 * The menu bar item's glyph: a three-bladed fan, as the 0.11 board draws it
 * (the applet's icon wears the same fan). Drawn in `currentColor`: Dashi
 * paints it in the bar's ink. No ASUS or ROG marks.
 */

const BLADE = "M16 12.6c-1-4.2 1.4-8.3 5.3-8.1 2.6.1 3 3.2.6 4.6-1.8 1.1-3.7 1.6-5.9 3.5z";

/** The fan on its 32-unit grid: a hub and three blades, 120° apart. */
export const FAN_BODY = `<g fill="currentColor"><circle cx="16" cy="16" r="3.4"/><path d="${BLADE}"/><path d="${BLADE}" transform="rotate(120 16 16)"/><path d="${BLADE}" transform="rotate(240 16 16)"/></g>`;

/** The menu bar item: the fan. */
export const FAN = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${FAN_BODY}</svg>`;
