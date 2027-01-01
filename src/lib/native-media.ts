import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
export interface SpeechEvent { state: string; text: string; final: boolean }
interface MediaPlugin {
  startListening(options: { language: string }): Promise<void>;
  stopListening(): Promise<void>;
  speak(options: { text: string; language: string }): Promise<void>;
  stopSpeaking(): Promise<void>;
  pickAudio(): Promise<{ cancelled?: boolean; name?: string; dataUrl?: string }>;
  addListener(name: 'speech', listener: (event: SpeechEvent) => void): Promise<PluginListenerHandle>;
}
export const NativeMedia = registerPlugin<MediaPlugin>('LifeFlowMedia');
export const isAndroidMedia = () => Capacitor.getPlatform() === 'android';
export function speechText(committed: string, text: string) { return [committed.trim(), text.trim()].filter(Boolean).join(' '); }
