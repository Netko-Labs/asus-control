/** Graphics and panel switches live outside portable profiles. They always
 * go through the shell's current display and card checks. */
import type { GraphicsInfo, PanelInfo } from "@dashi/applet";
import { Button, Note, Row, Segmented, SPACE, Switch } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { useState } from "react";
import { Card, CardRows } from "./cards.tsx";
import { useLive } from "./controls.tsx";

const gpuModes = [
  { value: "automatic", label: "Automatic" },
  { value: "integrated", label: "Integrated" },
  { value: "smart", label: "Smart" },
  { value: "hybrid", label: "Hybrid" },
] as const;

export function graphicsOptions(gpu: GraphicsInfo) {
  return gpuModes.filter(({ value }) => value !== "integrated" || gpu.choice === value || (!gpu.display && !gpu.inUse));
}

export function cardStatus(gpu: GraphicsInfo): string {
  if (gpu.status === "lost") return "The dedicated GPU is unavailable until restart.";
  const current = gpuModes.find((option) => option.value === gpu.current)?.label ?? "Current mode unknown";
  const status = gpu.status === "unknown" ? "" : ` · Dedicated GPU ${gpu.status}`;
  const blocker = gpu.display
    ? "Disconnect the external display before choosing Integrated."
    : gpu.inUse
      ? "Quit apps using the dedicated GPU before choosing Integrated."
      : "Automatic uses Hybrid on AC and Integrated on battery when possible.";
  return `${current + status}. ${blocker}`;
}

function Gpu({ gpu }: { gpu: GraphicsInfo }) {
  const { live } = useLive();
  return (
    <Row label="Graphics mode" stack detail={cardStatus(gpu)}>
      <Segmented
        testID="graphics-mode"
        value={gpu.choice}
        options={graphicsOptions(gpu)}
        disabled={!gpu.switchable}
        onChange={(graphics) => live.request({ type: "laptop", graphics })}
      />
    </Row>
  );
}

/** A discrete-only MUX would conflict with the firmware's disable flag.
 * The deferred switch is always an explicit two-step action. */
function Mux() {
  const { live, state } = useLive();
  const [target, setTarget] = useState<0 | 1 | null>(null);
  const knobs = state.machine?.knobs;
  const mux = knobs?.["gpu-mux"];
  if (!mux || typeof mux.value !== "number" || mux.min !== 0 || mux.max !== 1) return null;
  const locked = knobs?.["dgpu-disable"]?.value === true || state.power?.graphics?.status === "lost";
  const next = mux.value === 0 ? 1 : 0;
  const label = next === 0 ? "Dedicated only" : "Hybrid";
  const detail = mux.value === 0 ? "Dedicated only increases power use and requires the dedicated GPU." : "Hybrid lets both GPUs drive the laptop panel.";
  const apply = () => {
    if (target === next && !locked) void live.setKnob("gpu-mux", target);
    setTarget(null);
  };
  return (
    <>
      <Row
        label={mux.pendingReboot ? "GPU switch pending restart" : "GPU switch at boot"}
        detail={locked ? "Restore the dedicated GPU before changing this setting." : detail}
      >
        <Button label={`Switch to ${label}`} testID="mux-request" disabled={locked || target !== null} onPress={() => setTarget(next)} />
      </Row>
      {target !== null && (
        <Row
          label={`Use ${label} after restart?`}
          detail="This changes the firmware setting. Display routing and battery life may change. Dashi will stay open."
        >
          <View style={{ flexDirection: "row", gap: SPACE.m }}>
            <Button label="Cancel" testID="mux-cancel" onPress={() => setTarget(null)} />
            <Button label="Set for restart" testID="mux-apply" disabled={locked || target !== next} onPress={apply} />
          </View>
        </Row>
      )}
    </>
  );
}

const hz = (n: number) => `${Math.round(n / 1000)} Hz`;
function Refresh({ panel }: { panel: PanelInfo }) {
  const { live } = useLive();
  const options = [
    { value: "automatic", label: "Automatic" },
    { value: "battery", label: hz(panel.battery) },
    { value: "fast", label: hz(panel.fast) },
  ] as const;
  const choice = panel.automatic ? "automatic" : panel.current === panel.fast ? "fast" : panel.current === panel.battery ? "battery" : "";
  return (
    <Row label="Built-in refresh rate" detail={`${hz(panel.current)} now. Automatic follows the power source.`}>
      <Segmented<"automatic" | "fast" | "battery" | "">
        testID="panel-rate"
        value={choice}
        options={[...options]}
        onChange={(refresh) => {
          if (refresh) live.request({ type: "laptop", refresh });
        }}
      />
    </Row>
  );
}

export function GraphicsCard() {
  const { live, state } = useLive();
  const gpu = state.power?.graphics;
  const panel = state.power?.panel;
  const overdrive = state.machine?.knobs["panel-overdrive"];
  return (
    <>
      <Card
        title="Graphics"
        testID="card:graphics"
        trailing={
          live.linked ? (
            <Button testID="open-graphics" label="Graphics settings" onPress={() => live.request({ type: "laptop", pane: "graphics" })} />
          ) : undefined
        }
      >
        <CardRows>
          {gpu ? <Gpu gpu={gpu} /> : <Note>Dashi does not report a switchable graphics card.</Note>}
          <Mux />
        </CardRows>
      </Card>
      <Card
        title="Laptop display"
        testID="card:panel"
        trailing={
          live.linked ? <Button label="Displays" testID="open-displays" onPress={() => live.request({ type: "laptop", pane: "displays" })} /> : undefined
        }
      >
        <CardRows>
          {panel && <Refresh panel={panel} />}
          {overdrive && (
            <Row label="Panel overdrive" detail="Faster response for motion on the built-in display.">
              <Switch testID="overdrive" on={overdrive.value === true} onChange={(on) => void live.setKnob("panel-overdrive", on)} />
            </Row>
          )}
          {!panel && !overdrive && <Note>No adjustable panel controls detected.</Note>}
        </CardRows>
      </Card>
    </>
  );
}
