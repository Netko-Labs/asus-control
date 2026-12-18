/** Steam only runs the optional overlay for titles whose owner chose
 * dashi-game. No scanning libraries, rewriting launch options or injection. */
import { existsSync } from "node:fs";
import { PopUpButton, Row, Segmented, Switch, TextField } from "@dashi/ui";
import { Card, CardNote, CardRows } from "./cards.tsx";
import { useLive } from "./controls.tsx";

const available = existsSync("/usr/bin/mangohud");
const runner = existsSync("/usr/bin/dashi-game");
const positions = [
  { value: "top-left", label: "Top left" },
  { value: "top-right", label: "Top right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "bottom-right", label: "Bottom right" },
] as const;
const overlays = [
  { value: "off", label: "Off" },
  { value: "shown", label: "Show" },
  { value: "hidden", label: "Start hidden" },
] as const;

function GameLaunch() {
  return (
    <Card title="Steam launch options" testID="card:game-launch">
      <CardNote>
        In Steam, open a game’s Properties › General. Select the line below, copy it with Ctrl C and paste it in Launch Options for that game. Clear it to undo.
      </CardNote>
      <TextField testID="game-launch" label="Launch options for Steam" value="dashi-game %command%" onChangeText={() => {}} />
      <CardNote>
        Right Shift + F12 toggles the overlay in supported games. Steam games that Dashi can’t detect can also request GameMode with dashi-game gamemoderun
        %command%.
      </CardNote>
    </Card>
  );
}

export function GamingSection() {
  const { state, live } = useLive();
  const plan = state.power?.plan;
  const cap = plan?.gameFpsLimit ?? 0;
  const rates = [...new Set([0, 30, 40, 45, 60, 72, 75, 80, 90, 100, 120, 144, 165, 180, 240, cap])]
    .sort((a, b) => a - b)
    .map((value) => ({ value, label: value ? `${value} FPS` : "Unlimited" }));
  const supported = plan?.gameOverlay !== undefined;
  const canGame = plan && state.power?.available.includes("performance");
  const active = plan?.gameOverlay !== "off";
  return (
    <>
      <Card title="Game sessions" testID="card:game-sessions">
        <CardRows>
          {canGame && (
            <Row
              label="Turbo for games"
              detail={
                state.power?.choice === "automatic"
                  ? "On AC, return to the daily mode when the last game closes."
                  : "Choose Automatic to switch on AC for Steam games and GameMode clients."
              }
            >
              <Switch testID="game-auto-boost" on={plan.boostGames === true} onChange={(boostGames) => live.setPlan({ boostGames })} />
            </Row>
          )}
          {supported && (
            <Row label="Overlay at launch" detail="FPS, temperatures, power and GPU fan speed where the drivers report them.">
              <Segmented
                testID="game-overlay"
                value={plan.gameOverlay ?? "off"}
                options={[...overlays]}
                onChange={(gameOverlay) => live.setPlan({ gameOverlay })}
              />
            </Row>
          )}
          {supported && active && (
            <Row label="Position">
              <PopUpButton
                testID="overlay-position"
                value={plan.gameOverlayPosition ?? "top-left"}
                options={[...positions]}
                onChange={(gameOverlayPosition) => live.setPlan({ gameOverlayPosition })}
              />
            </Row>
          )}
          {supported && active && (
            <Row label="Frame limit" detail="Applies even when the overlay starts hidden.">
              <PopUpButton testID="game-fps-limit" value={cap} options={rates} onChange={(gameFpsLimit) => live.setPlan({ gameFpsLimit })} />
            </Row>
          )}
        </CardRows>
        {!supported || !runner ? (
          <CardNote>Update Dashi and allow power settings to use the game overlay.</CardNote>
        ) : !available ? (
          <CardNote>Install MangoHud from Packages to use the overlay. Until then the game launches normally.</CardNote>
        ) : (
          <CardNote>Changes take effect the next time you launch the game. Save a profile to include these settings.</CardNote>
        )}
      </Card>
      {supported && runner && <GameLaunch />}
    </>
  );
}
