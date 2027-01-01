package app.lovable.lifeflow;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.speech.*;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Locale;

@CapacitorPlugin(name = "LifeFlowMedia", permissions = { @Permission(alias = "microphone", strings = {Manifest.permission.RECORD_AUDIO}) })
public class LifeFlowMediaPlugin extends Plugin {
    private SpeechRecognizer recognizer;
    private TextToSpeech tts;
    private boolean listening;
    private String language;
    private final Handler handler = new Handler(Looper.getMainLooper());

    @PluginMethod public void startListening(PluginCall call) {
        if (getPermissionState("microphone") != PermissionState.GRANTED) { requestPermissionForAlias("microphone", call, "microphoneResult"); return; }
        getActivity().runOnUiThread(() -> {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) { call.reject("speech_unavailable"); return; }
            if (listening) { call.reject("already_listening"); return; }
            language = call.getString("language", "ar");
            recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new RecognitionListener() {
                public void onReadyForSpeech(Bundle b) { event("listening", "", false); }
                public void onBeginningOfSpeech() {}
                public void onRmsChanged(float f) {}
                public void onBufferReceived(byte[] b) {}
                public void onEndOfSpeech() {}
                public void onEvent(int type, Bundle b) {}
                public void onPartialResults(Bundle b) { result(b, false); }
                public void onResults(Bundle b) { result(b, true); if (listening) handler.postDelayed(() -> { if (listening) begin(); }, 250); else releaseRecognizer(); }
                public void onError(int code) { listening = false; event("error", "speech_error_" + code, false); releaseRecognizer(); }
            });
            listening = true; begin(); call.resolve();
        });
    }
    @PermissionCallback private void microphoneResult(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) startListening(call); else call.reject("microphone_denied");
    }
    private void begin() {
        try {
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            recognizer.startListening(i);
        } catch (Exception e) { listening = false; event("error", "speech_unavailable", false); releaseRecognizer(); }
    }
    private void result(Bundle b, boolean complete) {
        java.util.ArrayList<String> results = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (results != null && !results.isEmpty()) event("result", results.get(0), complete);
    }
    private void event(String state, String text, boolean complete) {
        JSObject data = new JSObject(); data.put("state", state); data.put("text", text); data.put("final", complete); notifyListeners("speech", data);
    }
    @PluginMethod public void stopListening(PluginCall call) {
        getActivity().runOnUiThread(() -> { listening = false; if (recognizer != null) recognizer.stopListening(); event("stopped", "", false); call.resolve(); });
    }
    private void releaseRecognizer() { if (recognizer != null) { recognizer.destroy(); recognizer = null; } }
    @PluginMethod public void speak(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (tts != null) { tts.stop(); tts.shutdown(); }
            tts = new TextToSpeech(getContext(), status -> {
                if (status != TextToSpeech.SUCCESS) { call.reject("tts_unavailable"); return; }
                int supported = tts.setLanguage(Locale.forLanguageTag(call.getString("language", "ar")));
                if (supported < 0) { call.reject("tts_language_unavailable"); return; }
                String text = call.getString("text", "");
                int max = TextToSpeech.getMaxSpeechInputLength();
                String lastId = "lifeflow-" + (text.isEmpty() ? 0 : ((text.length() - 1) / max) * max);
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    public void onStart(String id) {}
                    public void onDone(String id) { if (lastId.equals(id)) event("spoken", "", false); }
                    public void onError(String id) { event("error", "tts_failed", false); }
                });
                for (int start = 0; start < text.length(); start += max) {
                    if (tts.speak(text.substring(start, Math.min(text.length(), start + max)), TextToSpeech.QUEUE_ADD, null, "lifeflow-" + start) == TextToSpeech.ERROR) { call.reject("tts_failed"); return; }
                }
                call.resolve();
            });
        });
    }
    @PluginMethod public void stopSpeaking(PluginCall call) { getActivity().runOnUiThread(() -> { if (tts != null) tts.stop(); call.resolve(); }); }
    @PluginMethod public void pickAudio(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("audio/*").addCategory(Intent.CATEGORY_OPENABLE);
        try { startActivityForResult(call, intent, "audioResult"); } catch (Exception e) { call.reject("picker_unavailable", e); }
    }
    @ActivityCallback private void audioResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject ret = new JSObject(); ret.put("cancelled", true); call.resolve(ret); return;
        }
        android.net.Uri uri = result.getData().getData();
        getBridge().execute(() -> {
            try {
                String name = "أذان";
                try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst()) { int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME); if (index >= 0) name = cursor.getString(index); }
                }
                String mime = getContext().getContentResolver().getType(uri);
                if (mime == null || !mime.startsWith("audio/")) throw new Exception("invalid_audio_type");
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
                    if (input == null) throw new Exception("audio_read_failed");
                    byte[] buffer = new byte[8192]; int count;
                    while ((count = input.read(buffer)) != -1) { if (output.size() + count > 12 * 1024 * 1024) throw new Exception("audio_too_large"); output.write(buffer, 0, count); }
                }
                if (output.size() == 0) throw new Exception("empty_audio");
                JSObject ret = new JSObject(); ret.put("name", name); ret.put("dataUrl", "data:" + mime + ";base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP)); call.resolve(ret);
            } catch (Exception e) { call.reject(e.getMessage(), e); }
        });
    }
    @Override protected void handleOnDestroy() {
        listening = false; handler.removeCallbacksAndMessages(null);
        getActivity().runOnUiThread(() -> { releaseRecognizer(); if (tts != null) { tts.stop(); tts.shutdown(); tts = null; } });
    }
}
