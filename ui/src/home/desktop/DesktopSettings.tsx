/** Settings › Appearance › Home on the desktop: the switch, "Start with the computer" and what stands in the way. */
import { useState } from 'react';
import { SettingRow, SettingsCard, Switch } from '../../components/settings/settingsUi';
import { DesktopQuestion } from './DesktopQuestion';
import { useDesktopView } from './useDesktop';
import { WORDS, type DesktopView } from './view';
import './desktop.css';

interface Props {
  /** Stands in for what the app says, for a page of design states. */
  view?: DesktopView;
}

/** The card, or nothing where Home cannot go behind the desktop. */
export function DesktopSettings({ view: forced }: Props) {
  const told = useDesktopView();
  const view = forced ?? told;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // where the system cannot do it there is nothing, not even a greyed row
  if (!view?.supported) return null;
  const set = async (change: Partial<DesktopView>) => {
    setBusy(true);
    try {
      await window.electronAPI?.homeDesktop?.set(change);
    } finally {
      setBusy(false);
    }
  };
  // the first time the question stands before it
  const turnOn = () => {
    if (view.introduced) void set({ on: true });
    else setAsking(true);
  };
  const turnOff = () => void set({ on: false });
  return (
    <SettingsCard title={WORDS.name} setting="home-desktop">
      <SettingRow title={WORDS.name} hint={WORDS.help}>
        <Switch on={view.on} label={WORDS.name} disabled={busy} onChange={(on) => (on ? turnOn() : turnOff())} />
      </SettingRow>
      {view.otherWallpaper && (
        <p role="alert" className="home-note home-note-bad">
          {WORDS.otherWallpaper}
        </p>
      )}
      {view.on && view.clickNote && <output className="home-note">{WORDS.clickNote}</output>}
      {view.on && (
        <SettingRow title={WORDS.startName} hint={WORDS.startHelp}>
          <Switch
            on={view.startWithComputer}
            label={WORDS.startName}
            disabled={busy}
            onChange={(startWithComputer) => void set({ startWithComputer })}
          />
        </SettingRow>
      )}
      {asking && (
        <DesktopQuestion
          saved
          onYes={() => {
            setAsking(false);
            void set({ on: true });
          }}
          onNo={() => setAsking(false)}
        />
      )}
    </SettingsCard>
  );
}
