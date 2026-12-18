import { Button, Note, PopUpButton, TextField } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { useState } from "react";
import { AutomaticCard } from "./automatic.tsx";
import { Card, CardNote } from "./cards.tsx";
import { useLive } from "./controls.tsx";
import { actions, ImportReview, Preview } from "./profile-review.tsx";
import { type ProfilesUI, useProfiles } from "./use-profiles.ts";

function Confirm({ ui }: { ui: ProfilesUI }) {
  const { item, records, ask, busy } = ui;
  const { state } = useLive();
  if (!ask) return null;
  const text = {
    delete: "Delete the saved copy? The current settings will stay in place.",
    update: "Replace this profile with your current laptop settings?",
    apply: "Apply these settings? Dashi may ask for authorization. A copy of your current settings will be kept.",
    restore: "Apply the previous settings? Your current settings will be kept in their place.",
    "undo-import": "Restore the library from before the last import? Your current collection will be backed up.",
  }[ask];
  const label = { delete: "Delete", update: "Replace", apply: "Apply now", restore: "Restore settings", "undo-import": "Restore library" }[ask];
  const preview = ask === "restore" ? records.previous : ask === "apply" ? item : null;
  return (
    <>
      <CardNote>{text}</CardNote>
      {preview && <Preview profile={preview} />}
      {preview?.aura && !state.machine?.lighting.auraSettings && (
        <CardNote>The keyboard effect will be skipped because there is no saved effect to restore. To include it, apply a colour in Lighting first.</CardNote>
      )}
      <View style={actions}>
        <Button testID="confirm-profile" label={label} onPress={ui.perform} disabled={busy} primary={ask !== "delete"} danger={ask === "delete"} />
        <Button testID="cancel-profile" label="Cancel" onPress={() => ui.confirm(null)} disabled={busy} />
      </View>
    </>
  );
}

function GhelperExport({ ui }: { ui: ProfilesUI }) {
  const [show, setShow] = useState(false);
  if (!show)
    return (
      <View style={actions}>
        <Button label="Export for G-Helper…" testID="export-windows" disabled={ui.busy} onPress={() => setShow(true)} />
      </View>
    );
  const save = (source: "plugged" | "battery") => {
    setShow(false);
    ui.windows(source);
  };
  return (
    <>
      <CardNote>
        G-Helper shares limits and fans across power sources. Choose one column. The copy contains compatible power, boost, fan and charge settings. Review them
        before merging into config.json. Use a native export for a complete backup.
      </CardNote>
      <View style={actions}>
        <Button label="Export plugged in…" testID="windows-ac" disabled={ui.busy} onPress={() => save("plugged")} />
        <Button label="Export battery…" testID="windows-battery" disabled={ui.busy} onPress={() => save("battery")} />
        <Button label="Cancel" testID="windows-cancel" onPress={() => setShow(false)} />
      </View>
    </>
  );
}
function Saved({ ui }: { ui: ProfilesUI }) {
  const { item, records, busy, name, confirm } = ui;
  return (
    <>
      {item ? (
        <Preview profile={item} />
      ) : (
        <CardNote>
          Save the current mode, automatic preferences, limits, fan curves, charging and lighting. Clock offsets and graphics switching stay out.
        </CardNote>
      )}
      <View style={actions}>
        <View style={{ flex: 1 }}>
          <TextField
            testID="profile-name"
            label="Profile name"
            placeholder="Profile name"
            value={name}
            onChangeText={ui.editName}
            onSubmit={() => ui.save()}
            disabled={busy}
          />
        </View>
        {item && <Button testID="profile-rename" label="Rename" disabled={busy || !name.trim() || name.trim() === item.name} onPress={() => ui.save(true)} />}
        <Button testID="profile-save" label={item ? "Save a copy" : "Save profile"} primary={!item} disabled={busy || !name.trim()} onPress={() => ui.save()} />
      </View>
      <View style={actions}>
        {item && (
          <>
            <Button testID="profile-apply" label="Apply…" primary onPress={() => confirm("apply")} disabled={busy} />
            <Button testID="profile-update" label="Replace with current…" onPress={() => confirm("update")} disabled={busy} />
            <Button testID="profile-remove" label="Delete…" onPress={() => confirm("delete")} disabled={busy} />
          </>
        )}
        {records.previous && <Button testID="profile-restore" label="Undo last apply…" onPress={() => confirm("restore")} disabled={busy} />}
      </View>
      {ui.files ? (
        <View style={actions}>
          <Button testID="profile-import" label="Import…" onPress={ui.open} disabled={busy} />
          <Button testID="profile-export" label={item ? "Export profile…" : "Export current…"} onPress={() => ui.send(false)} disabled={busy} />
          {!!records.items.length && <Button testID="profiles-export" label="Export all…" onPress={() => ui.send(true)} disabled={busy} />}
          {records.undo && <Button testID="profile-undo-import" label="Restore library…" onPress={() => confirm("undo-import")} disabled={busy} />}
        </View>
      ) : (
        <CardNote>Update Dashi to open and save profile files.</CardNote>
      )}
      {ui.files && <GhelperExport ui={ui} />}
    </>
  );
}

export function ProfilesPane() {
  const { state } = useLive();
  const ui = useProfiles();
  if (!state.machine) return <Note>{state.problem ?? "Reading laptop settings…"}</Note>;
  const choices = [{ label: "Current settings", value: "" }, ...ui.records.items.map(({ name }) => ({ value: name, label: name }))];
  const selector = <PopUpButton testID="profile-choice" options={choices} value={ui.item?.name ?? ""} onChange={ui.pick} disabled={ui.busy || !!ui.ask} />;
  return (
    <>
      {ui.file ? (
        <ImportReview file={ui.file} update={ui.revise} add={ui.add} close={ui.close} />
      ) : (
        <Card title="Profiles" testID="card:profiles" trailing={selector}>
          {ui.ask ? <Confirm ui={ui} /> : <Saved ui={ui} />}
          {ui.busy ? <CardNote>Working…</CardNote> : ui.message ? <CardNote>{ui.message}</CardNote> : null}
        </Card>
      )}
      {ui.file && ui.message && <Note>{ui.message}</Note>}
      {!ui.file && !ui.ask && <AutomaticCard />}
    </>
  );
}
