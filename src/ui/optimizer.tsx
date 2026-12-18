/** Curve Optimizer stays outside saved profiles. The helper's timer is authoritative. */
import { Button, FigureText, Note, Row, Segmented, Sheet, SPACE, TYPE, useColors, WEIGHT } from "@dashi/ui";
import { Text, View } from "@mirinjs/metal";
import { useEffect, useState } from "react";
import type { CurveOptimizer } from "../hardware.ts";
import { CardRows } from "./cards.tsx";
import { SliderValue, useLive } from "./controls.tsx";

export type Trial = { token: string; previous: CurveOptimizer };
/** How long a new undervolt waits to be kept before it goes back (as Displays does). */
export const KEEP_SECONDS = 20;

const REASONS: Readonly<Record<string, string>> = {
  lockdown: "Kernel lockdown protects this machine. CPU voltage adjustments are unavailable.",
  "pci-access": "Dashi can’t access the processor’s tuning interface. Check for a hardware service update.",
  "unsupported-cpu": "This processor can't be undervolted this way.",
  rejected: "The processor didn't take a test value, so undervolting is off.",
  "not-in-database": "Dashi doesn't know this model's safe range yet.",
};

/** The countdown sheet: Revert or Keep, and it reverts by itself at 0. */
export function KeepSheet({ seconds, onKeep, onRevert }: { seconds: number; onKeep: () => void; onRevert: () => void }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const timer = setInterval(() => setLeft((n) => n - 1), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (left <= 0) onRevert();
  }, [left, onRevert]);
  const colors = useColors();
  return (
    <Sheet testID="keep-sheet" onCancel={onRevert}>
      <View style={{ flexDirection: "column", gap: SPACE.m }}>
        <Text style={{ fontSize: TYPE.body.size, fontWeight: WEIGHT.bold, color: colors.text }}>Keep these settings?</Text>
        <FigureText
          style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}
        >{`They go back in ${Math.max(left, 0)} seconds unless you keep them.`}</FigureText>
        <Text style={{ fontSize: TYPE.secondary.size, color: colors.textMuted }}>If the computer freezes, the next start uses the defaults.</Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: SPACE.m, marginTop: SPACE.m }}>
          <Button label="Revert" testID="revert" onPress={onRevert} />
          <Button label="Keep" testID="keep" primary onPress={onKeep} />
        </View>
      </View>
    </Sheet>
  );
}

export function Undervolt({ onAsk }: { onAsk: (trial: Trial) => void }) {
  const { live } = useLive();
  const [co, setCo] = useState<CurveOptimizer | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    void live.hardware
      .curveOptimizer()
      .then((answer) => {
        if (!mounted) return;
        setCo(answer);
        if (!answer) setMessage("No processor information available.");
      })
      .catch((error) => {
        if (mounted) setMessage(String(error));
      });
    return () => {
      mounted = false;
    };
  }, [live]);
  if (!co) return <Note>{message ?? "Reading processor capabilities…"}</Note>;
  if (!co.available) return <Note>{REASONS[co.reason ?? ""] ?? "Voltage adjustment is unavailable on this machine."}</Note>;
  return <Offsets current={co} onAsk={onAsk} />;
}

function Offsets({ current, onAsk }: { current: CurveOptimizer; onAsk: (trial: Trial) => void }) {
  const { live } = useLive();
  const perCore = current.perCore && Number.isInteger(current.cores) && current.cores > 0 && current.cores <= 128;
  const [mode, setMode] = useState<"all" | "each">(perCore && current.perCoreValues.length ? "each" : "all");
  const [all, setAll] = useState(current.allCore);
  const [values, setValues] = useState(() => Array.from({ length: perCore ? current.cores : 0 }, (_, i) => current.perCoreValues[i] ?? current.allCore));
  const [message, setMessage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const vector = mode === "each" ? values : [];
  const common = mode === "all" ? all : 0;
  const same = common === current.allCore && JSON.stringify(vector) === JSON.stringify(current.perCoreValues);
  const tryIt = async () => {
    if (same || sending) return;
    setSending(true);
    try {
      const token = await live.hardware.setCurveOptimizer(common, vector, KEEP_SECONDS);
      onAsk({ token, previous: current });
    } catch (error) {
      setMessage(String(error));
    } finally {
      setSending(false);
    }
  };
  return (
    <CardRows testID="undervolt">
      {perCore && (
        <Row label="Offset" detail="An unstable value can freeze the computer. Save your work before trying an offset.">
          <Segmented
            testID="co-mode"
            options={[
              { value: "all", label: "All cores" },
              { value: "each", label: "Per core" },
            ]}
            value={mode}
            onChange={setMode}
          />
        </Row>
      )}
      {mode === "all" ? (
        <Row label="All cores">
          <SliderValue testID="co-all" value={all} min={current.range[0]} max={current.range[1]} onCommit={setAll} />
        </Row>
      ) : (
        values.map((value, i) => (
          <Row key={i} label={`Core ${i + 1}`}>
            <SliderValue
              testID={`co-core:${i}`}
              value={value}
              min={current.range[0]}
              max={current.range[1]}
              onCommit={(next) => setValues((old) => old.map((x, j) => (i === j ? next : x)))}
            />
          </Row>
        ))
      )}
      <Row label={current.perCoreValues.length ? "Saved per-core offsets" : `Saved offset ${current.allCore}`}>
        <Button label={`Try for ${KEEP_SECONDS} Seconds`} testID="co-try" primary disabled={same || sending} onPress={() => void tryIt()} />
      </Row>
      {message && <Note>{message}</Note>}
    </CardRows>
  );
}
