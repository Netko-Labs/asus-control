import type { PowerPlan } from "@dashi/applet";
import { Button, Note, Row, Segmented, SPACE, Switch, TextField } from "@dashi/ui";
import { View } from "@mirinjs/metal";
import { useEffect, useState } from "react";
import { packHealth, validTime } from "../battery.ts";
import { Card, CardRows } from "./cards.tsx";
import { SliderValue, useLive } from "./controls.tsx";

function FullCharge({ plan, limit }: { plan: PowerPlan; limit: number }) {
  const { live } = useLive();
  const [time, setTime] = useState(plan.fullBy ?? "08:00");
  useEffect(() => setTime(plan.fullBy ?? "08:00"), [plan.fullBy]);
  const valid = validTime(time);
  const save = () => {
    if (valid) live.setPlan({ chargeLimit: limit, fullBy: time });
  };
  return (
    <>
      <Row label="Charge to full once" detail="Return to the limit when the battery is full or you unplug.">
        <Switch testID="full-once" on={!!plan.fullChargeOnce} onChange={(fullChargeOnce) => live.setPlan({ chargeLimit: limit, fullChargeOnce })} />
      </Row>
      <Row label="Scheduled full charge" detail="Allow charging past the limit for three hours before the time you choose.">
        <Switch testID="scheduled-charge" on={!!plan.fullBy} onChange={(on) => (on ? save() : live.setPlan({ fullBy: null }))} />
      </Row>
      {plan.fullBy && (
        <>
          <Row label="Full by" detail={valid ? "Local time, 24-hour clock." : "Enter a time from 00:00 to 23:59."}>
            <View style={{ flexDirection: "row", gap: SPACE.m, alignItems: "center" }}>
              <View style={{ width: SPACE.xl * 4 }}>
                <TextField testID="charge-time" label="Full by" value={time} onChangeText={setTime} onSubmit={save} />
              </View>
              <Button testID="save-time" label="Save time" disabled={!valid || time === plan.fullBy} onPress={save} />
            </View>
          </Row>
          <Row label="Days">
            <Segmented
              testID="charge-days"
              value={plan.fullByDays ?? "weekdays"}
              options={[
                { value: "weekdays", label: "Weekdays" },
                { value: "daily", label: "Every day" },
              ]}
              onChange={(fullByDays) => live.setPlan({ fullByDays })}
            />
          </Row>
        </>
      )}
    </>
  );
}

export function BatterySection() {
  const { live, state } = useLive();
  const charge = state.machine?.knobs["charge-limit"];
  const plan = state.power?.plan;
  const limit = plan?.chargeLimit ?? Number(charge?.value);
  const [pack] = useState(() => packHealth());
  const health = [pack?.capacity != null ? `${pack.capacity}% of design capacity` : null, pack?.cycles != null ? `${pack.cycles} cycles` : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <Card
      title="Battery"
      detail={health || undefined}
      testID="card:battery"
      trailing={
        live.linked ? <Button label="Battery settings" testID="open-battery" onPress={() => live.request({ type: "laptop", pane: "battery" })} /> : undefined
      }
    >
      {charge ? (
        <CardRows testID="battery">
          <Row
            label="Charge limit"
            detail={limit >= 100 ? "Set a lower limit to schedule a full charge for trips." : "Applies whenever a full charge is not scheduled."}
          >
            <SliderValue
              testID="charge-limit"
              value={limit}
              min={charge.min ?? 20}
              max={charge.max ?? 100}
              unit="%"
              onCommit={(value) => void live.setKnob("charge-limit", value)}
            />
          </Row>
          {plan && (limit < 100 || !!plan.fullBy || plan.fullChargeOnce) && <FullCharge plan={plan} limit={limit} />}
        </CardRows>
      ) : (
        <Note>This machine has no charge limit.</Note>
      )}
    </Card>
  );
}
