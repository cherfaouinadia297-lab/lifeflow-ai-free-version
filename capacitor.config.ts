import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.lovable.lifeflow",
  appName: "LifeFlow AI",
  // Vite writes this project's prerendered static client to dist/client.
  // Keep this aligned with the actual Vite build output for Capacitor sync.
  webDir: "dist/client",
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
  },
  plugins: {
    LocalNotifications: {
      // Reliable Alarmy-style alarm channel: high importance, uses default
      // system alarm sound as fallback, respects Do Not Disturb bypass on
      // supported devices. Per-notification sound is overridden at schedule
      // time from the user's chosen ringtone.
      smallIcon: "ic_stat_lifeflow",
      iconColor: "#2E8B8B",
    },
  },
};

export default config;
