import { expect, test } from "bun:test";
import { PROFILE_PROTOCOL, parseAppletMessage } from "@dashi/applet";
import { Library, portable, suggestedFile } from "../src/library.ts";
import { powerPreview } from "../src/power-preview.ts";
import { rig } from "./profile-kit.ts";

test("every valid profile name yields an exportable file for either G-Helper source", async () => {
  const { live } = await rig();
  for (const name of ["z".repeat(40), "𐐀".repeat(20), "___   ", "🎮".repeat(20), "A  ·   B"]) {
    const profile = live.capture(name);
    const text = portable(profile);
    for (const prefix of ["", "G-Helper AC ", "G-Helper Battery "]) {
      const file = suggestedFile(prefix + name);
      const result = parseAppletMessage(JSON.stringify({ type: "profile-file", action: "save", name: file, text }), undefined, PROFILE_PROTOCOL);
      expect(result).toEqual({ type: "profile-file", action: "save", name: file, text });
      expect(file).not.toContain("  ");
    }
    expect(JSON.parse(text).name).toEqual(name.trim());
  }
});

test("numbering a duplicate never splits a non-BMP character", async () => {
  const { live } = await rig();
  const profile = live.capture(`${"a".repeat(37)}🎮z`);
  const records = new Library().add([profile, profile], live.target());
  expect(records[1]?.name).toEqual(`${"a".repeat(37)} 2`);
});

test("a preview shows plug, battery, game and edits without applying the profile", async () => {
  const { live, calls, writes } = await rig();
  const before = calls.length;
  const saved = live.capture("Everyday");
  const rows = powerPreview(saved, live.target());
  expect(rows).toEqual(["AC · Balanced 35 / 40 / 50 W", "Battery · Quiet 20 / 25 / 35 W", "Gaming on AC · Turbo 50 / 55 / 65 W"]);
  saved.edits.balanced = { plugged: { "ppt-spl": 32 }, battery: {} };
  expect(powerPreview(saved, live.target())[0]).toContain("32 / 40 / 50 W");
  expect(powerPreview({ ...saved, choice: "balanced" }, live.target())).toEqual(["AC · Balanced 32 / 40 / 50 W", "Battery · Balanced 25 / 30 / 40 W"]);
  expect(powerPreview({ ...saved, plan: { boostGames: false } }, live.target())).toHaveLength(2);
  expect(powerPreview({ ...saved, plan: { automaticPlugged: "performance" } }, live.target())).toHaveLength(2);
  expect(powerPreview({ ...saved, plan: { recipeSet: null } }, live.target())).toEqual([]);
  expect(calls).toHaveLength(before);
  expect(writes).toEqual([]);
});
