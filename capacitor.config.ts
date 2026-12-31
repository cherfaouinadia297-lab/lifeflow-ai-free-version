import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.lovable.lifeflow.standalone",
  appName: "LifeFlow AI",
  // TanStack Start/Nitro writes the prerendered client assets to .output/public.
  webDir: ".output/public",
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
  },
  plugins: {
    LocalNotifications: {
      // Per-notification sound is selected at schedule time from the user's ringtone library.
      smallIcon: "ic_stat_lifeflow",
      iconColor: "#2E8B8B",
    },
  },
};

export default config;
