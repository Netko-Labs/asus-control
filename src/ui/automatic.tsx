/** Configure Dashi's existing Automatic mode from the laptop, alongside saved profiles. */
import type { PowerPlan } from "@dashi/applet";
import { Button, PopUpButton, Row, Segmented, Switch } from "@dashi/ui";
import { MODES } from "../recipes.ts";
import { Card, CardNote, CardRows } from "./cards.tsx";
import { useLive } from "./controls.tsx";

export const EVERYDAY: PowerPlan = { automaticPlugged: "balanced", automaticBattery: "low-power", boostGames: true, recipeSet: "everyday" };

export function AutomaticCard() {
  const { live, state } = useLive();
  const power = state.power;
  const plan = power?.plan;
  if (!plan || !power)
    return (
      <Card title="Automatic switching">
        <CardNote>Update Dashi and allow power controls to set a different mode for each power source.</CardNote>
      </Card>
    );
  const canGame = power.available.includes("performance");
  const modes = MODES.filter((m) => power.available.includes(m.id)).map((m) => ({ value: m.id, label: m.label }));
  const sets = Object.keys(state.machine?.recipeSets ?? {});
  const automatic = power.choice === "automatic";
  const everyday =
    automatic && plan.recipeSet === "everyday" && plan.automaticPlugged === "balanced" && plan.automaticBattery === "low-power" && plan.boostGames;
  const trailing = automatic ? undefined : <Button label="Use Automatic" testID="use-auto" onPress={() => void live.setMode("automatic")} />;
  return (
    <Card title="Automatic switching" testID="card:automatic" trailing={trailing}>
      <CardNote>{automatic ? (power.why ?? "Dashi follows the power source.") : "A manual mode is selected. Choose Automatic to use these defaults."}</CardNote>
      <CardRows>
        <Row label="Plugged in">
          <Segmented
            testID="automatic-ac"
            options={modes}
            value={plan.automaticPlugged ?? "performance"}
            onChange={(mode) => live.setPlan({ automaticPlugged: mode })}
          />
        </Row>
        <Row label="On battery">
          <Segmented
            testID="automatic-battery"
            options={modes}
            value={plan.automaticBattery ?? "balanced"}
            onChange={(mode) => live.setPlan({ automaticBattery: mode })}
          />
        </Row>
        {canGame && (
          <Row
            label="Turbo for games"
            detail="While plugged in, switch for Steam games and GameMode clients. Return to the daily mode when the last game closes."
          >
            <Switch testID="automatic-games" on={plan.boostGames === true} onChange={(boostGames) => live.setPlan({ boostGames })} />
          </Row>
        )}
        {!!sets.length && (
          <Row label="Power limits" detail="Each mode has separate limits for AC and battery. Custom edits in Advanced take precedence.">
            <PopUpButton
              testID="recipe-set"
              value={plan.recipeSet ?? ""}
              options={[{ value: "", label: "Factory" }, ...sets.map((value) => ({ value, label: value === "everyday" ? "Everyday" : value }))]}
              onChange={(next) => live.setPlan({ recipeSet: next || null })}
            />
          </Row>
        )}
        {sets.includes("everyday") && modes.length === 3 && (
          <Row label="G14 everyday preset" detail="Balanced at 35 W, Quiet at 15 W on battery, Turbo at 50 W for games.">
            <Button
              testID="use-everyday"
              disabled={!!everyday || state.working}
              label={everyday ? "In use" : "Use preset"}
              onPress={() => live.setPlan(EVERYDAY, "automatic")}
            />
          </Row>
        )}
      </CardRows>
    </Card>
  );
}
