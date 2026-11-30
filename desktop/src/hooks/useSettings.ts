import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_LYRA_SETTINGS,
  type LyraSettings,
  type MonitorInfo,
} from '../types/settings';

export function useSettings() {
  const [settings, setSettings] = useState<LyraSettings>(DEFAULT_LYRA_SETTINGS);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);

  useEffect(() => {
    const api = window.lyraAPI;
    if (!api) return;

    let mounted = true;

    api.getInitialState().then((initial) => {
      if (!mounted) return;
      if (initial.settings) setSettings(initial.settings);
      if (initial.monitors) setMonitors(initial.monitors);
    });

    const unsubSettings = api.onSettingsUpdate((next) => {
      setSettings(next);
    });

    const unsubMonitors = api.onMonitorsUpdate((nextMonitors) => {
      setMonitors(nextMonitors);
    });

    return () => {
      mounted = false;
      unsubSettings();
      unsubMonitors();
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<LyraSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      shortcuts: {
        ...prev.shortcuts,
        ...(patch.shortcuts ?? {}),
      },
    }));
    void window.lyraAPI?.updateSettings(patch);
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_LYRA_SETTINGS);
    void window.lyraAPI?.resetSettings();
  }, []);

  const openSettings = useCallback(() => {
    void window.lyraAPI?.openSettings();
  }, []);

  return {
    settings,
    monitors,
    updateSettings,
    resetSettings,
    openSettings,
  };
}
