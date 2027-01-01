/** Same oscillator events as sound.ts; rendered to PCM only for Android notifications. */
export function notificationSound(id: string, volume: number) {
  const events: Array<{ frequency: number; start: number; duration: number; volume: number; wave: string }> = [];
  const v = Math.max(0, Math.min(1, volume));
  const add = (frequency: number, start: number, duration: number, gain: number, wave = 'sine') => events.push({ frequency, start, duration, volume: gain, wave });
  switch (id) {
    case 'classic': [0, .25, .5].forEach(t => { add(880, t, .18, v); add(660, t + .09, .18, v * .8); }); break;
    case 'chime': [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => add(f, i * .18, .4, v * .6, 'triangle')); break;
    case 'digital': for (let i = 0; i < 6; i++) add(i % 2 ? 900 : 1200, i * .12, .08, v, 'square'); break;
    case 'bell': [0, .6].forEach(t => { add(1318.5, t, 1.2, v * .6); add(1760, t, 1, v * .4); }); break;
    case 'calm': [440, 554.37, 659.25].forEach((f, i) => add(f, i * .35, .8, v * .5)); break;
    case 'alert': for (let i = 0; i < 8; i++) add(i % 2 ? 700 : 1000, i * .1, .08, v, 'sawtooth'); break;
    default: throw new Error('unknown_notification_sound');
  }
  return { events };
}
