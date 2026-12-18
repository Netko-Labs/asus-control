/** The single-zone layout exposed by dashi-hardware. Both RGB values must
 * be complete. Only data is sent, never a path or a USB report. */
export const EFFECTS = [
  { value: "static", label: "Static" },
  { value: "breathe", label: "Breathe" },
  { value: "rainbow-cycle", label: "Colour cycle" },
  { value: "rainbow-wave", label: "Rainbow wave" },
  { value: "pulse", label: "Pulse" },
] as const;
export const SPEEDS = [
  { value: "slow", label: "Slow" },
  { value: "medium", label: "Medium" },
  { value: "fast", label: "Fast" },
] as const;
export const DIRECTIONS = [
  { value: "right", label: "Right" },
  { value: "left", label: "Left" },
  { value: "up", label: "Up" },
  { value: "down", label: "Down" },
] as const;
export type Rgb = [number, number, number];
export interface Aura {
  mode: (typeof EFFECTS)[number]["value"];
  speed: (typeof SPEEDS)[number]["value"];
  direction: (typeof DIRECTIONS)[number]["value"];
  primary: Rgb;
  secondary: Rgb;
}

/** Starting point for a draft only. The first write always needs a button press. */
export const INITIAL_EFFECT: Aura = { mode: "static", primary: [255, 255, 255], secondary: [0, 0, 0], speed: "medium", direction: "right" };

const rgb = (color: unknown): color is Rgb => Array.isArray(color) && color.length === 3 && color.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
export function parseAura(value: unknown): Aura | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length !== 5) return null;
  const { mode, speed, direction, primary, secondary } = Object.fromEntries(entries);
  const effect = EFFECTS.find((x) => x.value === mode);
  const rate = SPEEDS.find((x) => x.value === speed);
  const heading = DIRECTIONS.find((x) => x.value === direction);
  if (!effect || !rate || !heading || !rgb(primary) || !rgb(secondary)) return null;
  return { mode: effect.value, speed: rate.value, direction: heading.value, primary: [...primary], secondary: [...secondary] };
}
export function checkedAura(input: unknown): Aura {
  const setting = parseAura(input);
  if (!setting) throw new Error("Unsupported keyboard effect or RGB value.");
  return setting;
}
export const hex = (color: Rgb) =>
  `#${color
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
export const sameEffect = (a?: Aura | null, b?: Aura | null) => JSON.stringify(parseAura(a)) === JSON.stringify(parseAura(b));
