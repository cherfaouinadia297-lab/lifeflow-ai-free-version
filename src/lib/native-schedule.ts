import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import type { NativeAlarmItem } from './alarm-sync';
import type { Alarm } from './wake-store';

export function oneTimeWakeAt(alarm: Pick<Alarm, 'time' | 'createdAt' | 'scheduleAnchor'>): number {
  const base = new Date(alarm.scheduleAnchor ?? alarm.createdAt);
  const [hour, minute] = alarm.time.split(':').map(Number);
  const at = new Date(base);
  at.setHours(hour, minute, 0, 0);
  if (at.getTime() <= base.getTime()) at.setDate(at.getDate() + 1);
  return at.getTime();
}

export function notificationId(id: string): number {
  let hash = 17;
  for (let i=0; i<id.length; i++) hash = (31 * hash + id.charCodeAt(i)) | 0;
  return (hash & 0x7fffffff) || 1;
}

export function fallbackNotifications(items: NativeAlarmItem[], now = Date.now()): LocalNotificationSchema[] {
  return items.filter((item) => item.enabled).flatMap<LocalNotificationSchema>((item) => {
    const base = { title: item.title, body: item.body, channelId: 'lifeflow-alarms', smallIcon: 'ic_stat_lifeflow', extra: { lifeflowManaged: true, kind: item.kind, id: item.id } };
    if (item.epochMillis) return item.epochMillis > now ? [{ ...base, id: notificationId(item.id), schedule: { at: new Date(item.epochMillis), allowWhileIdle: true } }] : [];
    const [hour, minute] = (item.time ?? '').split(':').map(Number);
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || !item.days?.length) return [];
    return item.days.map((day) => ({ ...base, id: notificationId(`${item.id}:day:${day}`), schedule: { on: { weekday: day + 1, hour, minute }, repeats: true, allowWhileIdle: true } }));
  });
}
