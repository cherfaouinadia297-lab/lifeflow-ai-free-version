import { describe, expect, test } from 'bun:test';
import { nativeRpcRequest, nativeRpcUrl, NATIVE_BACKEND } from './native-rpc';
import { buildNativeAlarmItems } from './alarm-sync';

const app = { tasks: [], language: 'ar', volume: .6, prayer: { cache: null }, timer: { endsAt: Date.now() + 60000 } };
const wake = { alarms: [], customs: [] };
describe('native reliability', () => {
  test('RPC resolves to published HTTPS, preserving path and query', () => {
    expect(nativeRpcUrl('http://localhost/_serverFn/abc?payload=123')).toBe(`${NATIVE_BACKEND}/_serverFn/abc?payload=123`);
  });
  test('native transport preserves serialized request and response', async () => {
    const send = async (options) => {
      expect(options.url).toBe(`${NATIVE_BACKEND}/_serverFn/abc`);
      expect(options.data).toBe('{"data":{"text":"hello"}}');
      expect(options.headers?.['authorization']).toBe('Bearer test');
      return { status: 200, data: '{"reply":"ok"}', headers: { 'content-type': 'application/json' }, url: options.url };
    };
    {
      const result = await nativeRpcRequest('/_serverFn/abc', { method: 'POST', headers: { authorization: 'Bearer test' }, body: '{"data":{"text":"hello"}}' }, send);
      expect(await result.json()).toEqual({ reply: 'ok' });
    }
  });
  test('running timer schedules one native deadline; pause/reset cancels it', () => {
    expect(buildNativeAlarmItems(app, wake).filter(a => a.kind === 'timer')).toHaveLength(1);
    expect(buildNativeAlarmItems({ ...app, timer: { ...app.timer, endsAt: null } }, wake).filter(a => a.kind === 'timer')).toHaveLength(0);
    expect(buildNativeAlarmItems({ ...app, timer: { ...app.timer, endsAt: Date.now() - 1 } }, wake).filter(a => a.kind === 'timer')).toHaveLength(0);
  });
  test('selected library and imported wake sounds reach native scheduler', () => {
    const alarm = { id: 'one', label: 'test', time: '07:00', days: [1], enabled: true, ringtoneId: 'clx-retro', volume: .5, fadeInSeconds: 4 };
    const state = { ...wake, alarms: [alarm] };
    expect(buildNativeAlarmItems(app, state).find(a => a.kind === 'wake')?.synth?.wave).toBe('square');
    const custom = { ...state, alarms: [{ ...alarm, ringtoneId: 'custom' }], customs: [{ id: 'custom', dataUrl: 'data:audio/wav;base64,AAA=' }] };
    expect(buildNativeAlarmItems(app, custom).find(a => a.kind === 'wake')?.soundUrl).toBe('data:audio/wav;base64,AAA=');
  });
  test('selected adhan reaches native prayer alarm', () => {
    const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const prayer = { ...app.prayer, enabled: {}, reminderMinutes: 0, adhanId: 'personal', customAdhans: [{ id: 'personal', name: 'my adhan', url: 'data:audio/mp3;base64,AAA=' }], cache: { date, timings: { Fajr: '05:00' }, fetchedAt: 0 } };
    expect(buildNativeAlarmItems({ ...app, prayer }, wake).find(a => a.kind === 'prayer')?.soundUrl).toBe('data:audio/mp3;base64,AAA=');
  });
});

describe('scoped Android sound and voice repairs', () => {
  test('saved task ringtone and volume are carried to native PCM events', () => {
    const task = { id: 't1', title: 'study', date: '2099-01-01', startTime: '10:00', repeat: 'none', completed: false };
    const state = { ...app, ringtone: 'digital', tasks: [task] };
    const selected = buildNativeAlarmItems(state, wake).find(a => a.id === 'task:t1');
    expect(selected.synth.events).toHaveLength(6);
    expect(selected.synth.events[0]).toEqual({ frequency: 1200, start: 0, duration: .08, volume: .6, wave: 'square' });
    expect(buildNativeAlarmItems({ ...state, ringtone: 'calm' }, wake).find(a => a.id === 'task:t1').synth.events[0].frequency).toBe(440);
  });
  test('custom task audio reaches native file preparation without changing wake choices', () => {
    const task = { id: 't1', title: 'study', date: '2099-01-01', startTime: '10:00', repeat: 'none', completed: false };
    const custom = { ...wake, customs: [{ id: 'custom-tone', dataUrl: 'data:audio/wav;base64,AAAA' }] };
    const item = buildNativeAlarmItems({ ...app, ringtone: 'custom-tone', tasks: [task] }, custom).find(a => a.kind === 'task');
    expect(item.soundUrl).toBe('data:audio/wav;base64,AAAA'); expect(item.synth).toBeUndefined();
  });
  test('complete adhan is at prayer time; early reminder is separate and not adhan', () => {
    const date = '2099-01-01';
    const prayer = { ...app.prayer, enabled: {}, reminderMinutes: 10, adhanId: 'personal', customAdhans: [{ id: 'personal', name: 'my adhan', url: 'data:audio/mp3;base64,AAA=' }], cache: { date, timings: { Fajr: '05:00' } } };
    const items = buildNativeAlarmItems({ ...app, prayer }, wake);
    const adhan = items.find(a => a.kind === 'prayer'), early = items.find(a => a.id.startsWith('prayer-reminder:'));
    expect(adhan.epochMillis).toBe(new Date(`${date}T05:00:00`).getTime());
    expect(adhan.epochMillis - early.epochMillis).toBe(600000);
    expect(early.kind).toBe('task'); expect(early.soundUrl).toBeUndefined();
  });
});
