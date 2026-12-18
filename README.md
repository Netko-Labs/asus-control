# ASUS Control

An applet for ASUS ROG and TUF laptops running [Dashi](https://github.com/Netko-Labs/dashiOS).
The menu bar shows CPU temperature when a sensor is available. Click the fan
for the recent graph, modes, lights and 80% charge switch. Right-click to
change modes or open the window. Control Center can also show **Lid light**,
**Fans** and **CPU** tiles.

Version 0.4.2 uses Dashi 0.10 or newer. Use a build with the
[version 8 applet protocol](https://github.com/Netko-Labs/dashiOS/blob/fix/g14-desktop/docs/applets.md)
for file dialogs, laptop settings and automatic switching. Controls follow
what the running shell, firmware and drivers report.

## Set up a G14

1. Open **Profiles**. Choose **Current settings** and **Export current…**
   to keep a copy. Save a second copy in the library if desired.
2. Under **Automatic switching**, choose **Use preset** on a GA403WR.
   This selects Automatic and the opt-in Everyday power limits.
3. Pick **Automatic** again after a manual Quiet, Balanced or Turbo pick.
   A firmware mode key pressed during Automatic holds the new mode until
   the power source changes. Custom limits in **Advanced → Power** take
   precedence over the selected defaults. Select **Factory** for the
   original model limits.

| Everyday in Automatic | Mode | Sustained / slow / fast CPU limits | CPU boost |
| --- | --- | --- | --- |
| On AC | Balanced | 35 / 40 / 50 W | On |
| On battery, including games | Quiet | 15 / 25 / 35 W | Off |
| On AC with a detected game | Turbo | 50 / 65 / 80 W | On |

Dashi watches Steam game windows with a `steam_app_<id>` app ID and
[GameMode](https://github.com/FeralInteractive/gamemode) clients. When the
last game exits, Automatic goes back to the daily mode. Switching the
power preset leaves graphics routing, voltage, clock offsets, charge
level and lighting alone.

On some GA403WR kernels the [ASUS Armoury driver](https://github.com/torvalds/linux/blob/master/drivers/platform/x86/asus-armoury.c)
requires an active fan curve before accepting CPU power limits. When the
driver refuses that write and no curve is active, Dashi asks the firmware
for the current mode's CPU fan curve, validates all eight points, enables
it and retries the limit once. The driver can then mark the curve active
even though every point came from ASUS. Restoring the firmware curve keeps
the selected power limits wherever supported.

The figures are starting points for the GA403WR. G14 owners reported
[35 / 40 / 50 W on AC](https://www.reddit.com/r/ZephyrusG14/comments/1r9vt3d/boost_settings_ghelper/),
[15 W sustained for Silent](https://www.reddit.com/r/ZephyrusG14/comments/1r6zoqx/ghelper_presets_help/)
and [diminishing gaming returns around 50 W on the HX 370](https://www.reddit.com/r/ZephyrusG14/comments/1kyos7z/).
The battery and gaming burst limits are Dashi choices within the model's
ranges. Actual power, temperatures, fan noise and frame rates depend on
the game, cooling and firmware.

## Profiles and files

- Save the current settings under a name, select a saved profile, rename
  it, save a copy or replace it with the current settings. **Apply…**
  asks for confirmation. **Undo last apply…** restores the previous
  snapshot. Deleting a saved entry leaves the current settings in effect.
- **Export current…**, **Export profile…** and **Export all…** create
  native JSON files. The library holds up to 32 profiles. If a collection
  is too large for a single export, export profiles individually.
- **Import…** shows the laptop model, settings and included curves.
  For supported power plans, the preview shows the sustained, short and peak
  CPU limits on AC, on battery and when a game starts. Review the entries,
  then confirm to add copies. Duplicates get a number.
  Use **Restore library…** to recover the library from before the import.
  Hardware changes only when you apply a profile.
- Native files use `dev.netko.asus.profile` or `dev.netko.asus.profiles`,
  version 1. They carry the mode, automatic preferences, each power source's
  edits and fan curves, charging and supported lights, panel overdrive and
  game overlay settings. The applet checks the model, available controls,
  value ranges, power limit order and all eight points of each fan curve.
  Voltage offsets, GPU routing, firmware updates and key bindings stay local.
- Dashi's file picker reads a regular JSON file up to 256 KiB, with a
  30 KiB limit after compacting. Export picks a fresh name and writes a
  private file. The applet receives the contents without access to the folder.

### Moving to or from G-Helper

Choose a copy of [G-Helper](https://g-helper.com/)'s `config.json` in
**Import…**. Choose AC, battery or both because G-Helper shares each mode's
limits between power sources. The importer recognises Balanced, Turbo,
Silent and supported numbered custom modes. It carries over enabled power
limits, CPU boost as on or off, CPU and GPU curves, GPU power and temperature
settings, remembered cable modes and the charge limit. It skips commands,
clock and voltage offsets, GPU switches and Windows-specific settings.

**Export for G-Helper…** writes the compatible settings for one power
source. Review that file and merge the desired keys into a backed-up
Windows configuration. G-Helper stores fan speeds as whole percentages,
so an exported curve can differ slightly. Keep a native export for recovery.

## Where to find the controls

| Area | What it controls |
| --- | --- |
| Overview | Live temperatures, watts, fan speeds, sensor history and the same mode as Dashi's battery menu. |
| Fans | Edit eight points per supported fan and keep curves per mode and power source. Restore loads the firmware's curve. |
| Lighting | Keyboard brightness, idle timers for each power source, supported Aura effects and colours, and Slash animation, brightness, speed and when it runs. |
| Advanced → Power | CPU power limits, boost, frequency cap and energy preference. Curve Optimizer requires a supported, unlocked interface and explicit confirmation. |
| Advanced → Graphics | Integrated, Hybrid, Smart and Automatic through Dashi, supported NVIDIA power and temperature controls, MUX at next boot, panel refresh rate and overdrive. A display or active client can keep the GPU in use. |
| Advanced → Battery | Health, charge limit, one full charge or a full-by time on weekdays or every day. |
| Advanced → Gaming | Automatic Turbo, overlay visibility, corner and FPS limit. |
| Advanced → Keys & devices | ROG, lighting, microphone and volume keys in Keyboard settings, startup sound, device settings, BIOS information and Packages → Updates. Firmware availability depends on [fwupd](https://github.com/fwupd/fwupd) and the vendor. |

For the opt-in [MangoHud](https://github.com/flightlessmango/MangoHud)
overlay, select a visible or hidden overlay in Gaming and put
`dashi-game %command%` in a game's Steam launch options. Right Shift + F12
toggles it in supported games. Use `dashi-game gamemoderun %command%` if
the game also needs to register with GameMode. Off is the default and
disables the overlay's FPS limit.

### More controls in Dashi

Open **Advanced → Power → Curve Optimizer**. Choose **All cores** for a
single offset or **Per core** to adjust each core separately. Values are
Curve Optimizer steps. Zero means stock. The range depends on the model
and gives no guarantee of stability. Save your work first. A freeze can
prevent recovery.

**Try for 20 Seconds** requests a temporary change. **Revert** asks for
the previous saved settings. If the trial expires, the hardware service
requests zero even if the applet has closed. **Keep** saves the offsets
with the current tuning limits for Dashi to restore after a clean boot
and on resume. Profile import and export leave CPU offsets out.

Open **Advanced → Graphics → Displays**. Supported laptop panels have a
**Software brightness** slider. It dims that panel independently of the
hardware brightness, external screens and Night Shift. **Reset** returns
it to 100%. This uses the graphics driver's gamma ramp. It makes no
guarantee about flicker or panel power draw.

Open **Advanced → Graphics → Graphics settings → Check clocks** to read
an awake NVIDIA card's supported core and memory offsets. On a compatible
[driver](https://docs.nvidia.com/deploy/nvml-api/620/api/group__nvmlDeviceQueries.html)
you can review a change to one P0 offset. **Zero** selects the stock
offset. Save your work before trying a change. An unstable clock can
crash applications or the computer. Each trial requires administrator
approval. Unless you press **Keep** within 30 seconds, the helper requests
the old value back. A crash or driver failure can prevent recovery.
Kept offsets last until the driver resets them. Profiles never set clocks.

### Linux and model limits

The GA403WR has a Slash bar. This release does not implement AniMe
Matrix media, XG Mobile dock activation, vendor-specific external ROG
peripheral configuration, NVIDIA voltage curves, AMD CPU temperature
targets, ASUS's proprietary Visual Modes or Windows driver installation.
Dashi honours kernel lockdown and leaves unavailable controls disabled
or hidden. No profile can bypass those limits.

## Access and storage

The applet uses Dashi's hardware helper on the system bus and reads sensors
from `/sys/class/hwmon` and `/sys/class/power_supply`. Its permissions are
`hardware.power`, `hardware.lighting`, `hardware.fans`, `hardware.tuning`,
`power.mode` and `controls`. Custom tuning can require authentication.
The applet has no general file access or network permission.

Dashi owns power selection, the game and charging plan, graphics routing
and keyboard shortcuts. In the applet's private home, `profiles.json`
keeps the library, `active.json` keeps applied edits, and
`before-import.json` and `before-apply.json` keep the two recovery points.
The applet reads earlier `recipes.json` edits when migrating.

## Author key

Through 0.3.0 this applet used `dev.netko.asus-control`. That key's
passphrase was lost. The catalog pins the author key to the applet ID.
From 0.3.1 the ID is `dev.netko.asus` and the key in `author.pub` has ID
`0E5D6F3B9960587F`. Moving from the older ID requires a separate install
and consent. Firmware settings such as the charge limit can persist.

To upgrade an existing signed install locally, place its matching
`.minisig` alongside the package and use a Dashi build supporting
`dashi-applet install --signed FILE`. It verifies the pinned author, ID,
newer version and digest, keeps existing permission decisions for shared
permissions, and retains the catalog for future updates.

## Developing

Use sibling checkouts of dashiOS and mirin for the local SDK, Dashi UI,
shape and mirin Metal packages. Use the Dashi development VM for UI and
hardware checks. A fixture can run on a session bus with
`DASHI_HARDWARE_BUS=session` and the GA403WR data in dashiOS.

```sh
bun install
bun run check
bun run dev -- --vm
bun run pack
```

The check covers design tokens, types, tests and rendering with a simulated
G14. In the VM, `bun preview/main.tsx profiles --dark` previews one tab.
Other choices are `popover`, `overview`, `fans`, `lighting` and `advanced`.
The package is written to `dist/`. Publishing is a separate operation.

MIT licensed.
