# ASUS Control

A Dashi applet for ASUS ROG and TUF laptops: everything ROG Control Center
does, on top of Dashi's power modes instead of beside them. Named for what it
controls; it draws no ASUS or ROG marks.

Drawn with Dashi's own kit (`@dashi/ui`) and its tokens only, as the 0.11
board draws it (`Asus.dc.html`): no colour or size of its own
(`bun run check` refuses a hex colour or a literal measure in `src/`;
`src/ui/measures.ts` holds the few measures the board names). Temperature
is teal everywhere (its line, the fan's place on its curve).

- **In the menu bar**: a fan with the processor's temperature. A click opens
  the popover, a right-click the modes and "Open ASUS Control…".
- **The popover** (304 wide): a header (the name, and the live line of
  temperature · fan · watts in tabular figures); the last 30 minutes of
  temperature on a well; the mode as one segmented control (Auto, Quiet,
  Balanced, Turbo; Auto where Dashi offers it); rows for Keyboard light (a
  slider over its levels), Lid lights (a switch, with a Slash bar) and
  "Stop charging at 80%" (a switch); a separator, then "Open ASUS
  Control…".
- **The window** (760 × 620): one chrome row, the tabs as a segmented
  control in its middle: Overview, Fans, Lighting, Advanced. Every tab is
  cards.
  - **Overview**: Now (the processor's and the graphics card's temperatures
    and the watts drawn, each fan's speed, the last 30 minutes), Power mode
    (the modes as four tiles, what Automatic chose, the recipe in effect,
    "Change limits…"), Fans (the curve you drag, with Restore and Apply),
    Lighting and battery (the keyboard's level, the lid lights, the charge
    limit); every sensor with its last hour in a card under them.
  - **Fans**: 8 points per fan you drag, with the live temperature on the
    curve; Apply and Restore.
  - **Lighting**: the keyboard's level; the lid's Slash bar previewed as it
    will play, its animation, brightness and speed, and when it shows (at
    startup, at shutdown, asleep, on battery, with the lid closed, when the
    battery is low).
  - **Advanced**: each mode's recipe plugged in and on battery (with Restore
    Defaults), the power limits now, the Curve Optimizer with a countdown
    that puts it back unless kept, boost and the energy preference, the
    graphics card's limits, panel overdrive, the charge limit to the
    percent, and what the laptop's keys do.
- **Its icon** (`assets/icon.svg`, what the store shows): the fan in teal's
  night tone on Dashi's espresso tile. The store shows one icon in both
  modes; `assets/icon-day.svg` is the day version (milk, teal's light tone)
  for when it shows one per mode.

- **In Control Center** (Dashi 0.5's protocol 5, the `controls` permission):
  three tiles you add from Control Center's Add list. **Lid light** turns
  the Slash bar on and off and says its animation ("Not on this lid"
  without one); **Fans** picks Quiet, Auto (the firmware's curves) or Max
  (a round tile steps through them, a wide one's name lists them; the
  choice is kept in `fans.json`); **CPU** reads the processor's
  temperature and the fan ("71 °C · 3,400 rpm"; the fan alone when the
  sensors don't say), and a press opens the popover. Dashi draws them; the
  applet says their state (`src/controls.ts`). The keyboard light has no
  tile here: Dashi's own Keyboard tile is the same light.

The old panes moved: Power to Overview (the mode) and Advanced (the
recipes), Battery and Keys to Advanced, Sensors to Overview (`src/tabs.ts`
maps each old name to its tab).

## How it reaches the hardware

Only through Dashi: dashi-hardware (`dev.dashi.Hardware1`, dashiOS
`docs/hardware.md`) for every knob, fan curve, the Curve Optimizer and the
lid's Slash bar (`Slash`, `SetSlash`), on the system bus through Dashi's
sandbox proxy, with `busctl`. It reads the sensors from `/sys/class/hwmon`
and `/sys/class/power_supply`, read-only. It writes no file outside its own
home. A machine without a Slash bar has no lid row.

`applet.json` asks for exactly that: `hardware.power`, `hardware.lighting`
(the keyboard and lid lights), `hardware.fans`, `hardware.tuning` (the last
two ask for the password once, dashi-hardware's `tune` action),
`power.mode` (Dashi's power mode, Automatic included, on the applets
channel; below), and `controls` (its tiles in Control Center, which grants
nothing else). No network, no files, no notifications.

## Recipes

Each mode's recipe starts as the model's (dashi-hardware's Describe). Edits
are kept in this applet's home (`recipes.json`) and applied with one
`SetMany` when they change and whenever the mode or the cable does. When
Dashi's mode store takes edited recipes itself, this hands them over instead.

## Why the id is `dev.netko.asus`

Up to 0.3.0 this applet was `dev.netko.asus-control`, signed with an author key
whose passphrase is lost. The catalog never lets an applet change its key: an update
must be signed by the key in its `author.pub`, and a new key means a new applet.
So from 0.3.1, ASUS Control is `dev.netko.asus`, signed with a new key
(`author.pub`, key id 0E5D6F3B9960587F). The name is still ASUS Control.
Someone with the old applet keeps it until they remove it and install this one.
Dashi asks for this one's permissions again, because they are granted per id.
Edited recipes don't carry over either: they live in the applet's home
(`recipes.json`, below), which is per id too. Each mode starts again from the
model's recipe. What the firmware keeps (the charge limit, the lights) stays as it was.

## Developing

```sh
bun install                 # @dashi/applet, @dashi/ui and @mirinjs/metal from the Dashi and mirin checkouts beside this one
bun run check               # the design check (no hex, no literal measures), the types, the tests
bun test                    # the logic, and the popover and window on a stand-in G14
bun run dev                 # in the menu bar with a "dev" badge (in Dashi's VM: bun run dev -- --vm)
bun preview/main.tsx popover|overview|fans|lighting|advanced [--dark]
                            # the popover or a tab on a made-up G14 (no hardware) and a Dashi on Balanced, for screenshots
bun run pack                # dist/dev.netko.asus-<version>.dashi-applet
bun run publish             # the pull request to Netko-Labs/dashi-applets, prepared locally
```

The dependencies are by path, to sibling checkouts (`file:../dashiOS/packages/applet`,
`../dashiOS/packages/dashi-ui`, `../mirin/packages/mirin-metal`, and the SDK's own
`@dashi/shape` through `overrides`) until @dashi/applet is published; the catalog's CI points them at its own checkouts when it rebuilds a
version. With `DASHI_HARDWARE_BUS=session`, dashi-hardware is looked for on the session
bus: a fake G14 (`dashi-hardware --sysfs-root data/fixtures/ga403wr serve` in dashiOS).

## Automatic

The modes are Dashi's own: the same store Control Center and Settings use,
Automatic included. Dashi 0.5 tells an applet with `power.mode` its power
mode on the applets channel (protocol 4; dashiOS `docs/applets.md`,
"Version 4"): the choice, the mode in effect, and what Automatic chose and
why. ASUS Control asks Dashi for a pick there, so a tile pressed here is a
pick in Control Center, and Dashi decides and applies the mode:

- the Automatic tile can be pressed, and is the one filled while Automatic
  is on (the tooltip and the window say which mode it runs now, and why, in
  Dashi's words);
- the window's mode control has four choices, Automatic first;
- the right-click menu lists Automatic above the modes.

`automaticReachable` in `src/modes.ts` is the detection: Dashi's state
arrived (`AppletsClient.powerMode` isn't null). On an older Dashi it never
does, and ASUS Control works as 0.1 did: it sets the platform profile
through dashi-hardware, which Dashi's mode store takes as a key press (a
mode picked here while Dashi is on Automatic holds until the cable
changes, as Fn F5 does), the Automatic tile is shown and can't be pressed,
and the window's mode control lists the three modes.

This version needs Dashi 0.5 (`"dashi": ">=0.5"`): Dashi 0.4 doesn't know
the `power.mode` permission, so it offers 0.1.1 there instead. The fallback
covers the moments the shell is restarting.

## To check on the machine

- The Slash animations (dashi-hardware's ids, ported from asusctl's rog-slash
  `SlashMode`): check each against the lid, and the preview's likeness of it.
- The live numbers are in tabular figures where the Metal host draws them
  (`@dashi/ui`'s `FigureText`); an older host draws its own figures.
- The package's watts come from amdgpu's `power1_average` (the APU's
  package power); on an Intel machine the line shows the battery's draw.
- The keyboard light's "off after, on battery" waits for Dashi's power
  recipes to carry it (it isn't a dashi-hardware knob).

MIT licensed.
