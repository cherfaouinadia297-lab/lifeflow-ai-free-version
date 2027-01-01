import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { AppState, Task } from "./types";
import type { Alarm, WakeState } from "./wake-store";
import { makeI18n } from "./i18n";
import { oneTimeWakeAt, fallbackNotifications } from "./native-schedule";

import { BUILT_IN_RINGTONES, type SynthPattern } from "./ringtones-catalog";
import { notificationSound } from "./notification-sound";
import { resolveAdhan } from "./adhan-library";

export interface NativeAlarmItem {
  id: string;
  kind: "task" | "wake" | "prayer" | "timer";
  soundUrl?: string;
  synth?: SynthPattern | ReturnType<typeof notificationSound>;
  fadeInSeconds?: number;
  title: string;
  body: string;
  enabled: boolean;
  epochMillis?: number;
  time?: string;
  days?: number[];
  snoozeMinutes?: number;
  date?: string;
  repeat?: string;
  vibrate?: boolean;
  volume?: number;
  language?: string;
  stopLabel?: string;
  snoozeLabel?: string;
}

export interface NativeAlarmDiagnostics {
  platform?: string;
  alarmAuthorization?: string;
  alarmKit?: boolean;
  limitations?: string;
  sdk?: number;
  manufacturer?: string;
  model?: string;
  notifications: boolean;
  exactAlarm: boolean;
  batteryOptimized: boolean;
  storedAlarms: number;
  pendingAlarms: number;
  bootReceiver: boolean;
  foregroundService: boolean;
  wakeLock: boolean;
  fullScreenIntent: boolean;
  channel: boolean;
  oemGuide: string;
}

interface LifeFlowAlarmsPlugin {
  requestAuthorization(): Promise<{ status: string }>;
  sync(options: { alarms: NativeAlarmItem[]; timer?: { endsAt: number | null; pausedRemaining: number | null; title: string } }): Promise<{ stored: number; pending: number }>;
  diagnostics(): Promise<NativeAlarmDiagnostics>;
  openExactAlarmSettings(): Promise<void>;
  openBatterySettings(): Promise<void>;
  openAppSettings(): Promise<void>;
}

export const LifeFlowAlarms = registerPlugin<LifeFlowAlarmsPlugin>("LifeFlowAlarms");

export const isNativeAndroid = () => Capacitor.getPlatform() === "android";

function dateTimeMs(date: string, time: string) {
  return new Date(`${date}T${time}:00`).getTime();
}

export function buildNativeAlarmItems(app: AppState, wake: WakeState): NativeAlarmItem[] {
  const now = Date.now();
  const { t } = makeI18n(app.language);
  const imported = wake.customs.find(r => r.id === app.ringtone);
  const taskAudio = {
    synth: BUILT_IN_RINGTONES.find(r => r.id === app.ringtone)?.synth ?? (imported ? undefined : notificationSound(app.ringtone ?? "classic", app.volume)),
    soundUrl: imported?.dataUrl,
  };
  const tasks: NativeAlarmItem[] = app.tasks
    .filter((t: Task) => !t.completed && !t.notified && t.date && t.startTime)
    .map((t) => ({
      id: `task:${t.id}`,
      kind: "task" as const,
      ...taskAudio,
      volume: app.volume,
      title: t.title,
      body: t.description || `${t.startTime} · LifeFlow AI`,
      enabled: t.repeat !== "none" || dateTimeMs(t.date, t.startTime) > now,
      epochMillis: dateTimeMs(t.date, t.startTime),
      date: t.date,
      time: t.startTime,
      repeat: t.repeat,
    }))
    .filter((a) => a.enabled);

  const wakeAlarms: NativeAlarmItem[] = wake.alarms.map((a: Alarm) => ({
    id: `wake:${a.id}`,
    kind: "wake" as const,
    title: a.label || t("wake.title"),
    body: `⏰ ${a.time}`,
    enabled: a.enabled && (a.days.length > 0 || oneTimeWakeAt(a) > now),
    ...(a.days.length === 0 ? { epochMillis: oneTimeWakeAt(a) } : {}),
    vibrate: a.vibrate,
    volume: a.volume,
    fadeInSeconds: a.fadeInSeconds,
    synth: BUILT_IN_RINGTONES.find((r) => r.id === a.ringtoneId)?.synth,
    soundUrl: wake.customs.find((r) => r.id === a.ringtoneId)?.dataUrl,
    time: a.time,
    days: a.days,
    snoozeMinutes: a.snoozeMinutes,
  }));

  const prayer = app.prayer;
  const prayerAlarms: NativeAlarmItem[] = [];
  if (prayer.cache) {
    for (const [key, time] of Object.entries(prayer.cache.timings)) {
      if (key === "Sunrise" || prayer.enabled[key] === false) continue;
      const at = dateTimeMs(prayer.cache.date, time);
      if (at <= now) continue;
      const label = t(`prayer.${key.toLowerCase()}`);
      const reminderAt = at - prayer.reminderMinutes * 60_000;
      if (prayer.reminderMinutes > 0 && reminderAt > now) prayerAlarms.push({
        id: `prayer-reminder:${prayer.cache.date}:${key}`, kind: "task", title: `🕌 ${label}`,
        body: `${prayer.reminderMinutes} min · ${time}`, enabled: true, epochMillis: reminderAt,
        ...taskAudio, volume: app.volume,
      });
      prayerAlarms.push({
        id: `prayer:${prayer.cache.date}:${key}`,
        kind: "prayer",
        soundUrl: resolveAdhan(prayer.adhanId, prayer.customAdhans)?.url,
        ...(prayer.adhanId === "beep" ? { synth: notificationSound("classic", app.volume) } : {}),
        volume: app.volume,
        title: `🕌 ${label}`,
        body: `${prayer.coords?.city ?? "LifeFlow AI"} · ${time}`,
        enabled: true,
        epochMillis: at,
        date: prayer.cache.date,
        time: time,
      });
    }
  }

  const timerAlarms: NativeAlarmItem[] = app.timer.endsAt && app.timer.endsAt > now ? [{
    id: "timer:pomodoro", kind: "timer", title: t("timer"), body: t("timer.done"),
    enabled: true, epochMillis: app.timer.endsAt, volume: app.volume, ...taskAudio,
  }] : [];
  return [...tasks, ...wakeAlarms, ...prayerAlarms, ...timerAlarms].map((item) => ({ ...item, language: app.language, stopLabel: t("stopAlarm"), snoozeLabel: t("wake.snooze") }));
}

let syncQueue: Promise<void> | undefined;
export function syncAllNativeAlarms(app: AppState, wake: WakeState): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve();
  const alarms = buildNativeAlarmItems(app, wake);
  const run = async () => {
    if (Capacitor.isPluginAvailable("LifeFlowAlarms")) {
      // A scheduling failure is NOT a reason to schedule a second set through another plugin.
      await LifeFlowAlarms.sync({ alarms, timer: { endsAt: app.timer.endsAt, pausedRemaining: app.timer.pausedRemaining, title: makeI18n(app.language).t("timer") } });
      return;
    }
    const pending = await LocalNotifications.getPending();
    const owned = pending.notifications.filter((n) => n.extra?.lifeflowManaged === true);
    if (owned.length) await LocalNotifications.cancel({ notifications: owned });
    const notifications = fallbackNotifications(alarms);
    if (Capacitor.getPlatform() === 'ios' && notifications.length > 60) throw new Error('ios_notification_capacity');
    if (notifications.length) await LocalNotifications.schedule({ notifications });
  };
  const result = (syncQueue ?? Promise.resolve()).catch(() => {}).then(run);
  syncQueue = result;
  return result;
}

export async function getAlarmDiagnostics(): Promise<NativeAlarmDiagnostics> {
  if (!Capacitor.isNativePlatform()) {
    const permission = typeof Notification !== "undefined" ? Notification.permission : "denied";
    return {
      platform: "web",
      limitations: "Browser alarms require an open tab. Native permissions are unavailable here.",
      notifications: permission === "granted",
      exactAlarm: false,
      batteryOptimized: true,
      storedAlarms: 0,
      pendingAlarms: 0,
      bootReceiver: false,
      foregroundService: false,
      wakeLock: false,
      fullScreenIntent: false,
      channel: false,
      oemGuide: "تشخيص النظام الأصلي يظهر داخل تطبيق Android فقط.",
    };
  }
  return LifeFlowAlarms.diagnostics();
}

export const openExactAlarmSettings = () => LifeFlowAlarms.openExactAlarmSettings();
export const openBatterySettings = () => LifeFlowAlarms.openBatterySettings();
export const openAppSettings = () => LifeFlowAlarms.openAppSettings();
