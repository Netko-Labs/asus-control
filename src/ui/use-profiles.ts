import { useEffect, useState } from "react";
import { toGhelper } from "../ghelper.ts";
import { portable, review, suggestedFile } from "../library.ts";
import type { Live } from "../live.ts";
import { type Profile, profileName } from "../profiles.ts";
import type { Column } from "../recipes.ts";
import { useLive } from "./controls.tsx";
import type { PendingFile } from "./profile-review.tsx";

type Ask = "apply" | "update" | "delete" | "restore" | "undo-import";
const failure = (error: unknown) => (error instanceof Error ? error.message : String(error));
const empty = { items: [] as Profile[], previous: null as Profile | null, undo: false };
const firstName = (items: Profile[]) => items[0]?.name ?? "";

export type ProfilesUI = ReturnType<typeof useProfiles>;

export function useProfiles() {
  const { live, state } = useLive();
  const store = live.library;
  const [records, setRecords] = useState(empty);
  const [selected, select] = useState("");
  const [name, editName] = useState("");
  const [message, say] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<PendingFile | null>(null);
  const [ask, confirm] = useState<Ask | null>(null);
  const model = state.machine?.model ?? state.machine?.product;
  const ready = Boolean(model) && (!state.power?.plan || state.power.recipeRevision !== null);
  const refresh = () => {
    const target = live.target();
    setRecords({ items: store.list(target), previous: store.previous(target), undo: store.hasImportBackup() });
  };
  useEffect(() => {
    if (!model || !ready) return;
    try {
      const target = live.target();
      setRecords({ items: store.list(target), previous: store.previous(target), undo: store.hasImportBackup() });
    } catch (error) {
      say(failure(error));
    }
  }, [live, store, model, ready]);
  const item = records.items.find((p) => p.name === selected);
  const pick = (value: string) => {
    select(value);
    editName(value);
    confirm(null);
    say("");
  };

  const run = async (work: () => string | Promise<string>) => {
    if (busy || state.working) return;
    setBusy(true);
    try {
      say(await work());
    } catch (error) {
      say(failure(error));
    } finally {
      confirm(null);
      setBusy(false);
      try {
        refresh();
      } catch (error) {
        say(failure(error));
      }
    }
  };
  const common = { live, store, pick, records, item, name, ask, file, run, setFile };
  return {
    ...savedActions(common),
    ...fileActions(common),
    records,
    item,
    pick,
    ask,
    confirm,
    name,
    editName,
    message,
    file,
    close: () => setFile(null),
    busy: busy || state.working,
    files: !!live.files?.available,
  };
}

interface Actions {
  live: Live;
  store: Live["library"];
  pick: (name: string) => void;
  records: typeof empty;
  item: Profile | undefined;
  name: string;
  ask: Ask | null;
  file: PendingFile | null;
  run: (work: () => Promise<string> | string) => Promise<void>;
  setFile: (file: PendingFile | null) => void;
}
function savedActions({ live, store, pick, records, item, name, ask, run }: Actions) {
  const save = (rename = false) =>
    void run(() => {
      const label = profileName(name);
      if (rename && item) {
        store.edit(item.name, { ...item, name: label }, live.target());
        pick(label);
        return "Renamed.";
      }
      const copy = item ? { ...item, name: label } : live.capture(label);
      const saved = firstName(store.add([copy], live.target()));
      pick(saved);
      return `Saved “${saved}”.`;
    });
  const perform = () =>
    void run(async () => {
      if (ask === "undo-import") {
        store.undoImport(live.target());
        pick("");
        return "Restored the previous library. Choose Restore library again to switch back.";
      }
      if ((ask === "restore" && records.previous) || (ask === "apply" && item)) {
        const next = ask === "restore" ? records.previous : item;
        if (!next) throw new Error("Choose a profile.");
        if (next.aura && !live.target().machine.lighting.auraSettings) {
          const { aura: _unknown, ...other } = next;
          await live.applyProfile(other);
          if (ask === "restore") pick("");
          return `Applied “${next.name}” without the keyboard effect.`;
        }
        await live.applyProfile(next);
        if (ask === "restore") pick("");
        return ask === "restore" ? "Restored previous settings." : `Applied “${next.name}”.`;
      }
      if (!item) throw new Error("Choose a profile.");
      if (ask === "delete") {
        store.edit(item.name, null, live.target());
        pick("");
        return `Deleted “${item.name}”. Current settings are unchanged.`;
      }
      if (ask === "update") {
        store.edit(item.name, live.capture(item.name), live.target());
        return `Saved current settings to “${item.name}”.`;
      }
      return "";
    });
  return { save, perform };
}
function fileActions({ live, store, pick, records, item, name, file, run, setFile }: Actions) {
  const reviewFile = (text: string, sources: readonly Column[]) => {
    setFile({ ...review(text, live.target(), sources), text, sources });
    return "";
  };
  const open = () =>
    void run(async () => {
      const text = await live.files?.open();
      return text ? reviewFile(text, ["plugged"]) : "";
    });
  const revise = (sources: readonly Column[]) => void run(() => (file ? reviewFile(file.text, sources) : ""));
  const add = () =>
    void run(() => {
      if (!file) return "";
      const items = store.add(file.profiles, live.target(), live.capture("Before importing"));
      setFile(null);
      pick(firstName(items));
      return `Saved ${items.length}${items.length === 1 ? " profile." : " profiles."} Select Apply to use one.`;
    });
  const send = (all: boolean) =>
    void run(async () => {
      const value = all ? records.items : (item ?? live.capture(name.trim() || "Current settings"));
      const filename = suggestedFile(Array.isArray(value) ? "ASUS Control profiles" : value.name);
      return (await live.files?.save(filename, portable(value))) ? "Exported a JSON copy." : "";
    });
  const windows = (source: Column) =>
    void run(async () => {
      const profile = item ?? live.capture(name.trim() || "Current settings");
      const label = source === "plugged" ? "AC" : "Battery";
      const text = toGhelper(profile, live.target(), source);
      const saved = await live.files?.save(suggestedFile(`G-Helper ${label} ${profile.name}`), text);
      return saved ? `Exported the ${label} settings for G-Helper.` : "";
    });
  return { open, revise, add, send, windows };
}
