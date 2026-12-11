/** The keyboard light's levels by name: the popover's slider steps through them, the window names them. */

export const LEVEL_NAMES = ["Off", "Low", "Medium", "High"] as const;

export const levelName = (level: number): string => LEVEL_NAMES[level] ?? `Level ${level}`;
