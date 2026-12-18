import { existsSync, readFileSync } from "node:fs";
import { Button, Row, Switch } from "@dashi/ui";
import { Card, CardRows } from "./cards.tsx";
import { useLive } from "./controls.tsx";

const pages = [
  ["trackpad", "Trackpad"],
  ["mouse", "Mouse"],
  ["bluetooth", "Bluetooth accessories"],
  ["about", "System information"],
] as const;
function biosVersion(): string | null {
  try {
    const value = readFileSync("/sys/devices/virtual/dmi/id/bios_version", "utf8").trim();
    return /^[a-zA-Z0-9 ._+-]{1,64}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}
const bios = biosVersion();
const fwupd = existsSync("/usr/bin/fwupdmgr");
export function DeviceLinks() {
  const { live, state } = useLive();
  const sound = state.machine?.knobs["boot-sound"];
  if (!sound && !live.linked) return null;
  return (
    <Card title="Devices" testID="card:devices">
      <CardRows>
        {live.linked && (
          <Row
            label={bios ? `BIOS ${bios}` : "Drivers and firmware"}
            detail={fwupd ? "Use Device firmware in Packages › Updates to check supported devices." : "Check for Fedora driver updates in Packages."}
          >
            <Button testID="open-updates" label="Open Updates…" onPress={() => live.request({ type: "laptop", pane: "updates" })} />
          </Row>
        )}
        {sound && (
          <Row label="Startup sound" detail="Play the ASUS sound during startup.">
            <Switch testID="boot-sound" on={sound.value === true} onChange={(value) => void live.setKnob("boot-sound", value)} />
          </Row>
        )}
        {live.linked &&
          pages.map(([pane, title]) => (
            <Row label={title} key={pane}>
              <Button testID={`open-${pane}`} label="Open settings" onPress={() => live.request({ type: "laptop", pane })} />
            </Row>
          ))}
      </CardRows>
    </Card>
  );
}
