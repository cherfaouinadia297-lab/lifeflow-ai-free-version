import { describe, test, expect } from 'bun:test';
import { notificationSound } from './notification-sound';
import { speechText } from './native-media';
describe('notification selection and voice composition', () => {
  test('all existing settings tones preserve their wave and number of events', () => {
    for (const [id, count, wave] of [['classic',6,'sine'],['chime',4,'triangle'],['digital',6,'square'],['bell',4,'sine'],['calm',3,'sine'],['alert',8,'sawtooth']]) {
      const pattern = notificationSound(id, .7); expect(pattern.events.length).toBe(count); expect(pattern.events[0].wave).toBe(wave);
    }
  });
  test('zero volume produces silent PCM; unknown choice does not substitute phone sound', () => {
    expect(notificationSound('classic', 0).events.every(e => e.volume === 0)).toBe(true);
    expect(() => notificationSound('missing', 1)).toThrow('unknown_notification_sound');
  });
  test('partial speech replaces the current segment; committed long speech is retained for review', () => {
    const base = 'نص مكتوب';
    expect(speechText(base, 'مقطع')).toBe('نص مكتوب مقطع');
    expect(speechText(base, 'مقطع أطول')).toBe('نص مكتوب مقطع أطول');
    const committed = speechText(base, 'مقطع أطول');
    expect(speechText(committed, 'ثم متابعة الحديث')).toBe('نص مكتوب مقطع أطول ثم متابعة الحديث');
  });
});
