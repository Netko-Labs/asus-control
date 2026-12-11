/**
 * bun scripts/check-design.ts: Dashi's design rules H21a and H21b, as they
 * apply to an applet (dashiOS docs/conventions.md, "Hard rules"): no hex
 * colour in the source (colours are @dashi/ui's), and no literal for a font
 * size, line height, spacing, radius, opacity, weight or shadow in a style
 * (a token, or a named constant in src/ui/measures.ts). 0 is no literal.
 * Exits 1 and names each offence.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const HEX = /["'`(\s:=]#[0-9a-fA-F]{3,8}\b/;
const MEASURE = /\b(fontSize|lineHeight|padding\w*|margin\w*|gap|rowGap|columnGap|borderRadius|opacity|fontWeight|shadow)\s*:\s*(-?[1-9][\d.]*|"[a-z]+")/;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const offences: string[] = [];
for (const file of files("src")) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, at) => {
      if (line.trimStart().startsWith("*") || line.trimStart().startsWith("//")) return;
      if (HEX.test(line)) offences.push(`${file}:${at + 1}: a hex colour (use @dashi/ui's palette)`);
      if (MEASURE.test(line)) offences.push(`${file}:${at + 1}: a literal measure (use a token or measures.ts)`);
    });
}
for (const offence of offences) console.error(offence);
console.log(offences.length === 0 ? "design: no hex colours, no literal measures" : `design: ${offences.length} offences`);
process.exit(offences.length === 0 ? 0 : 1);
