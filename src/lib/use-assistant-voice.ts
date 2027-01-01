import { useEffect, useRef, useState } from 'react';
import { NativeMedia, isAndroidMedia, speechText } from './native-media';
import { getSpeechRecognition } from './voice';
import { toast } from 'sonner';

export function useAssistantVoice(language: string, input: string, setInput: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const committed = useRef('');
  const web = useRef<any>(null);
  const active = useRef(false);
  const mounted = useRef(true);
  const fail = (reason: string) => {
    setListening(false); setSpeaking(false); active.current = false;
    toast.error(reason.includes('denied') || reason.includes('_9') ? 'لم يُسمح باستخدام الميكروفون. امنح الإذن من إعدادات التطبيق.' : reason.includes('tts') ? 'تعذر التحدث. تحقق من محرك تحويل النص إلى كلام واللغة في إعدادات Android.' : 'تعذر التعرف على الكلام. تحقق من خدمة التعرف والإنترنت، ثم أعد المحاولة.');
  };
  useEffect(() => {
    mounted.current = true;
    const listener = isAndroidMedia() ? NativeMedia.addListener('speech', e => {
      if (!mounted.current) return;
      if (e.state === 'result') { setInput(speechText(committed.current, e.text)); if (e.final) committed.current = speechText(committed.current, e.text); }
      if (e.state === 'error') fail(e.text);
      if (e.state === 'spoken') setSpeaking(false);
      if (e.state === 'stopped') setListening(false);
    }) : null;
    return () => {
      mounted.current = false; active.current = false;
      void listener?.then(h => h.remove());
      web.current?.abort();
      if (isAndroidMedia()) { void NativeMedia.stopListening().catch(() => {}); void NativeMedia.stopSpeaking().catch(() => {}); }
      else window.speechSynthesis?.cancel();
    };
  }, [setInput]);
  const toggleListening = async () => {
    if (listening) { active.current = false; setListening(false); if (isAndroidMedia()) await NativeMedia.stopListening(); else web.current?.stop(); return; }
    committed.current = input; active.current = true; setListening(true);
    try {
      if (isAndroidMedia()) await NativeMedia.startListening({ language });
      else {
        const Ctor = getSpeechRecognition(); if (!Ctor) throw new Error('speech_unavailable');
        const r = new Ctor(); web.current = r; r.lang = language; r.continuous = true; r.interimResults = true;
        r.onresult = (e: any) => { let final = '', partial = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const text = e.results[i]?.[0]?.transcript ?? ''; if (e.results[i].isFinal) final = speechText(final, text); else partial = speechText(partial, text); } committed.current = speechText(committed.current, final); setInput(speechText(committed.current, partial)); };
        r.onerror = (e: any) => fail(e.error ?? 'speech_error');
        r.onend = () => { active.current = false; setListening(false); };
        r.start();
      }
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  };
  const speak = async (text: string) => {
    try {
      if (speaking) { if (isAndroidMedia()) await NativeMedia.stopSpeaking(); else window.speechSynthesis.cancel(); setSpeaking(false); return; }
      setSpeaking(true);
      if (isAndroidMedia()) await NativeMedia.speak({ text, language });
      else { if (!window.speechSynthesis) throw new Error('tts_unavailable'); const utterance = new SpeechSynthesisUtterance(text); utterance.lang = language; utterance.onend = () => setSpeaking(false); utterance.onerror = () => fail('tts_failed'); window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance); }
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
  };
  return { listening, speaking, toggleListening, speak };
}
