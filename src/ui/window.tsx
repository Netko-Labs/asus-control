/**
 * ASUS Control's window: one chrome row, the window's controls and the tabs
 * as one segmented control in its middle (Overview, Profiles, Fans, Lighting,
 * Advanced); the window's name gives its room to them, and stays its name
 * for the Dock, the switcher and screen readers. Each tab is cards on the
 * window's ground. A link inside a tab names a place, and tabs.ts says which
 * tab shows it. The Curve Optimizer's countdown is a sheet over it.
 */

import { AppWindow, Note, Segmented, useTitleBarInset } from "@dashi/ui";
import { ScrollView, View } from "@mirinjs/metal";
import { useState } from "react";
import { TABS, type TabId, tabFor } from "../tabs.ts";
import { AdvancedTab } from "./advanced.tsx";
import { useLive } from "./controls.tsx";
import { FansPane } from "./fans.tsx";
import { LightingPane } from "./lighting.tsx";
import { segmentWidth, WINDOW } from "./measures.ts";
import { KEEP_SECONDS, KeepSheet, type Trial } from "./optimizer.tsx";
import { OverviewTab } from "./overview.tsx";
import { ProfilesPane } from "./profiles.tsx";

export const WINDOW_SIZE = { width: WINDOW.width, height: WINDOW.height } as const;

/** `start`: a tab, or a place an old pane or a link names ("battery" opens Advanced). */
export function AsusWindow({ start = "overview" }: { start?: string }) {
  const { live, state } = useLive();
  const inset = useTitleBarInset();
  const [tab, setTab] = useState<TabId>(tabFor(start));
  const [ask, setAsk] = useState<Trial | null>(null);
  const [revision, bump] = useState(0);
  const [place, setPlace] = useState(start);
  const finish = (keep: boolean) => {
    if (!ask) return;
    const { token, previous } = ask;
    setAsk(null);
    const response = keep ? live.hardware.confirmTuning(token) : live.hardware.setCurveOptimizer(previous.allCore, previous.perCoreValues, 0);
    void response.catch((error) => live.reportFailure(error)).finally(() => bump((value) => value + 1));
  };
  const overlay = ask ? <KeepSheet seconds={KEEP_SECONDS} onKeep={() => finish(true)} onRevert={() => finish(false)} /> : undefined;
  const tabs = (
    <View style={{ flex: 1, flexDirection: "row", justifyContent: "center" }}>
      <Segmented
        testID="tabs"
        options={TABS.map((each) => ({ value: each.id, label: each.label }))}
        value={tab}
        segmentWidth={segmentWidth(WINDOW.tabs, TABS.length)}
        onChange={setTab}
      />
    </View>
  );
  // As wide as the controls' corner, so the tabs sit in the window's middle.
  const balance = <View style={{ width: inset.leading }} />;
  return (
    <AppWindow title="ASUS Control" hideTitle titleSlot={tabs} toolbar={balance} overlay={overlay}>
      <ScrollView testID={`body:${tab}`} style={{ flex: 1, flexDirection: "column", gap: WINDOW.gap, padding: WINDOW.pad }}>
        {state.failure && <Note>{state.failure}</Note>}
        {tab === "overview" && (
          <OverviewTab
            onGo={(place) => {
              setPlace(place);
              setTab(tabFor(place));
            }}
          />
        )}
        {tab === "profiles" && <ProfilesPane />}
        {tab === "fans" && <FansPane />}
        {tab === "lighting" && <LightingPane />}
        {tab === "advanced" && <AdvancedTab initial={place} revision={revision} onAsk={setAsk} />}
      </ScrollView>
    </AppWindow>
  );
}
