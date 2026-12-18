/** Private applet data. Public files travel through the shell's Open and Save dialogs. */
import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isPowerMode, type PowerMode, profileJson } from "@dashi/applet";
import { fromGhelper } from "./ghelper.ts";
import type { Recipe } from "./hardware.ts";
import {
  checkedEdits,
  checkedFans,
  checkedKnobs,
  FORMAT,
  object,
  type Profile,
  parseProfile,
  profileName,
  type Review,
  type Target,
  type Tuning,
} from "./profiles.ts";
import { type Column, defaultsFor, readEdits, recipesPath } from "./recipes.ts";

const COLLECTION = "dev.netko.asus.profiles";
const MAX_SAVED = 32;
export interface Active extends Tuning {
  baseline: Recipe;
  name: string | null;
  applied?: { mode: PowerMode; column: Column };
}
export const emptyActive = (): Active => ({ edits: {}, fans: {}, baseline: {}, name: null });

const bundle = (profiles: Profile[]) => ({ format: COLLECTION, version: 1, profiles });
function parseBundle(value: unknown, target: Target): Profile[] {
  const fields = object(value, "collection", ["format", "version", "profiles"]);
  if (fields.format !== COLLECTION || fields.version !== 1 || !Array.isArray(fields.profiles) || fields.profiles.length > MAX_SAVED)
    throw new Error("Invalid ASUS Control profile collection.");
  return fields.profiles.map((raw: unknown) => parseProfile(raw, target));
}

export function review(text: string, target: Target, sources?: readonly Column[]): Review {
  const compact = profileJson(text);
  if (!compact) throw new Error("Choose a JSON object up to 30 KiB.");
  const fields = object(JSON.parse(compact), "profile");
  if (fields.format === FORMAT) return { profiles: [parseProfile(fields, target)], notes: [] };
  if (fields.format === undefined) return fromGhelper(fields, target, sources);
  const profiles = parseBundle(fields, target);
  if (!profiles.length) throw new Error("There are no profiles in this file.");
  return { profiles, notes: [] };
}

export function portable(value: Profile | Profile[]): string {
  const output = profileJson(JSON.stringify(Array.isArray(value) ? bundle(value) : value));
  if (!output) throw new Error("The collection is too large. Export the profiles individually.");
  return output;
}

export function suggestedFile(name: string): string {
  const label = name
    .replace(/[^\p{L}\p{N} _-]+/gu, " ")
    .replace(/^[ _-]+/, "")
    .replace(/ +/g, " ")
    .trimEnd();
  // Dashi's file portal permits 48 Unicode characters before the suffix.
  // A G-Helper prefix can take a valid 40-character profile past that.
  const leaf = Array.from(label).slice(0, 48).join("").trimEnd();
  return `${leaf || "ASUS Control"}.json`;
}

function unique(name: string, profiles: Profile[]): string {
  const names = new Set(profiles.map((item) => item.name.toLowerCase()));
  if (!names.has(name.toLowerCase())) return name;
  for (let count = 2; count <= MAX_SAVED + 1; count++) {
    const extra = ` ${count}`;
    const next =
      name
        .slice(0, 40 - extra.length)
        .replace(/\p{Cs}$/u, "")
        .trimEnd() + extra;
    if (!names.has(next.toLowerCase())) return next;
  }
  throw new Error("Make space for another profile.");
}

const COLLECTION_FILE = "profiles.json";
const ACTIVE = "active.json";
const BEFORE = "before-apply.json";
const BEFORE_IMPORT = "before-import.json";

/** Null is a memory-only library for previews and tests. No imported string is used as a path. */
export class Library {
  private memory = new Map<string, string>();
  constructor(private readonly folder: string | null = null) {}
  static installed(): Library {
    return new Library(
      process.env.DASHI_APPLET_ID === "dev.netko.asus" ? homedir() : join(homedir(), ".local", "share", "dashi", "applet-data", "dev.netko.asus"),
    );
  }

  private load(key: string): unknown {
    let text = this.memory.get(key);
    if (this.folder) {
      const path = join(this.folder, key);
      if (!existsSync(path)) return;
      const file = lstatSync(path);
      if (!file.isFile() || file.size > 2 * 1024 * 1024) throw new Error(`Check ${key} in ASUS Control’s private data.`);
      text = readFileSync(path, "utf8");
    }
    if (text === undefined) return;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`${key} is unreadable. Your saved file has been left alone.`);
    }
  }

  private store(key: string, value: unknown): void {
    const text = `${JSON.stringify(value)}\n`;
    if (!this.folder) {
      this.memory.set(key, text);
      return;
    }
    mkdirSync(this.folder, { recursive: true, mode: 0o700 });
    const tmp = join(this.folder, `.${randomUUID()}`);
    try {
      writeFileSync(tmp, text, { mode: 0o600, flag: "wx", flush: true });
      renameSync(tmp, join(this.folder, key));
    } catch (error) {
      if (existsSync(tmp)) unlinkSync(tmp);
      throw error;
    }
  }

  active(target: Target): Active {
    const raw = this.load(ACTIVE);
    const { machine, power } = target;
    const defaults = defaultsFor(machine, power);
    if (raw === undefined) {
      const edits = this.folder ? readEdits(recipesPath(this.folder)) : {};
      return { ...emptyActive(), edits: checkedEdits(edits, machine, defaults) };
    }
    const fields = object(raw, "active", ["model", "version", "name", "edits", "fans", "baseline", "applied"]);
    if (fields.version !== 1 || fields.model !== (machine.model ?? machine.product)) throw new Error("The active settings belong to a different laptop.");
    const applied = fields.applied === undefined ? null : object(fields.applied, "last mode", ["mode", "column"]);
    if (applied && (!isPowerMode(applied.mode) || (applied.column !== "plugged" && applied.column !== "battery"))) throw new Error("Invalid last mode.");
    return {
      ...(applied && isPowerMode(applied.mode) && (applied.column === "plugged" || applied.column === "battery")
        ? { applied: { mode: applied.mode, column: applied.column } }
        : {}),
      name: fields.name === null ? null : profileName(fields.name),
      edits: checkedEdits(fields.edits, machine, defaults),
      fans: checkedFans(fields.fans, machine),
      baseline: checkedKnobs(fields.baseline, machine),
    };
  }

  keep(active: Active, target: Target): void {
    this.store(ACTIVE, { ...active, version: 1, model: target.machine.model ?? target.machine.product });
  }

  list(target: Target): Profile[] {
    const raw = this.load(COLLECTION_FILE);
    return raw === undefined ? [] : parseBundle(raw, target);
  }

  add(items: Profile[], target: Target, backup?: Profile): Profile[] {
    const profiles = this.list(target);
    if (profiles.length + items.length > MAX_SAVED) throw new Error("Keep up to 32 profiles. Remove one or import a smaller collection.");
    const first = profiles.length;
    for (const entry of items) {
      const item = parseProfile(entry, target);
      profiles.push({ ...item, name: unique(item.name, profiles) });
    }
    if (backup) this.store(BEFORE_IMPORT, { ...bundle(profiles.slice(0, first)), current: parseProfile(backup, target) });
    this.store(COLLECTION_FILE, bundle(profiles));
    return profiles.slice(first);
  }

  edit(name: string, next: Profile | null, target: Target): void {
    const profiles = this.list(target);
    const index = profiles.findIndex((item) => item.name === name);
    if (index === -1) throw new Error("Choose a saved profile.");
    profiles.splice(index, 1);
    if (next) {
      const item = parseProfile(next, target);
      if (item.name !== unique(item.name, profiles)) throw new Error("That profile name is in use.");
      profiles.splice(index, 0, item);
    }
    this.store(COLLECTION_FILE, bundle(profiles));
  }

  backup(item: Profile): void {
    this.store(BEFORE, item);
  }
  previous(target: Target): Profile | null {
    const raw = this.load(BEFORE);
    return raw === undefined ? null : parseProfile(raw, target);
  }
  undoImport(target: Target): void {
    const fields = object(this.load(BEFORE_IMPORT), "import backup", ["version", "format", "current", "profiles"]);
    const { current, ...before } = fields;
    parseProfile(current, target);
    const original = parseBundle(before, target);
    const now = this.list(target);
    this.store(BEFORE_IMPORT, { ...bundle(now), current });
    this.store(COLLECTION_FILE, bundle(original));
  }
  hasImportBackup(): boolean {
    return this.load(BEFORE_IMPORT) !== undefined;
  }
}
