package app.lovable.lifeflow.alarms;

import android.content.Context;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.security.MessageDigest;

/** Render the existing JS catalog parameters to reusable private PCM files. */
final class AlarmSound {
    static void prepare(Context context, JSONObject item) throws Exception {
        String url = item.optString("soundUrl", "");
        JSONObject synth = item.optJSONObject("synth");
        if (!url.startsWith("data:") && synth == null) return;
        String source = url.startsWith("data:") ? url : synth.toString();
        StringBuilder name = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(source.getBytes("UTF-8"))) name.append(String.format("%02x", b & 255));
        File dir = new File(context.getFilesDir(), "alarm-sounds");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("sound_directory_failed");
        File file = new File(dir, name + (url.startsWith("data:") ? ".audio" : ".wav"));
        if (!file.exists()) {
            byte[] data = url.startsWith("data:") ? Base64.decode(url.substring(url.indexOf(',') + 1), Base64.DEFAULT) : render(synth);
            try (FileOutputStream out = new FileOutputStream(file)) { out.write(data); }
        }
        item.put("soundUrl", android.net.Uri.fromFile(file).toString());
        item.remove("synth"); // No base64 or synth buffers in PendingIntent/Binder payloads.
    }

    private static byte[] render(JSONObject s) {
        if (s.has("events")) return renderEvents(s.optJSONArray("events"));
        final int rate = 22050;
        JSONArray notes = s.optJSONArray("notes");
        if (notes == null || notes.length() == 0) throw new IllegalArgumentException("empty_sound");
        double dur = s.optDouble("noteDur", .2), gap = s.optDouble("gap", .05);
        double attack = s.optDouble("attack", .02), release = s.optDouble("release", Math.max(.05, dur * .4));
        int samples = (int) (Math.min(30, notes.length() * (dur + gap) + release + .05) * rate);
        double[] mix = new double[samples];
        String wave = s.optString("wave", "sine");
        java.util.Random random = new java.util.Random(1);
        for (int n = 0; n < notes.length(); n++) {
            int start = (int) (n * (dur + gap) * rate);
            double freq = notes.optDouble(n, 440), phase = 0, phase2 = 0;
            for (int i = 0; i < (dur + release) * rate && start + i < samples; i++) {
                double t = (double) i / rate;
                double envelope = t < attack ? Math.pow(.0001, 1 - t / Math.max(.001, attack)) : Math.pow(.0001, Math.min(1, (t - attack) / Math.max(.001, dur + release - attack)));
                double f = freq + s.optDouble("vibrato", 0) * Math.sin(2 * Math.PI * 5 * t);
                phase += f / rate;
                phase2 += f * Math.pow(2, s.optDouble("chorus", 0) / 1200) / rate;
                double value = wave(phase, wave);
                if (s.has("chorus")) value += wave(phase2, wave);
                mix[start + i] += value * envelope * .35;
                if (t < dur) mix[start + i] += (random.nextDouble() * 2 - 1) * s.optDouble("noise", 0) * .14;
            }
        }
        ByteBuffer b = ByteBuffer.allocate(44 + samples * 2).order(ByteOrder.LITTLE_ENDIAN);
        b.put(new byte[]{'R','I','F','F'}).putInt(36 + samples * 2).put(new byte[]{'W','A','V','E','f','m','t',' '}).putInt(16).putShort((short)1).putShort((short)1).putInt(rate).putInt(rate * 2).putShort((short)2).putShort((short)16).put(new byte[]{'d','a','t','a'}).putInt(samples * 2);
        for (double v : mix) b.putShort((short) (Math.max(-1, Math.min(1, v)) * 32767));
        return b.array();
    }
    private static byte[] renderEvents(JSONArray events) {
        if (events == null || events.length() == 0) throw new IllegalArgumentException("empty_sound");
        int rate = 22050;
        double length = 0;
        for (int j = 0; j < events.length(); j++) { JSONObject e = events.optJSONObject(j); length = Math.max(length, e.optDouble("start") + e.optDouble("duration") + .05); }
        int samples = (int) (Math.min(30, length) * rate);
        double[] mix = new double[samples];
        for (int j = 0; j < events.length(); j++) {
            JSONObject e = events.optJSONObject(j);
            int start = (int) (e.optDouble("start") * rate);
            double duration = e.optDouble("duration"), gain = e.optDouble("volume");
            for (int i = 0; i < duration * rate && start + i < samples; i++) {
                double t = (double) i / rate;
                double env = t < .02 ? gain * t / .02 : gain * Math.pow(.0001 / Math.max(.0001, gain), (t - .02) / Math.max(.001, duration - .02));
                mix[start + i] += wave(t * e.optDouble("frequency"), e.optString("wave", "sine")) * env;
            }
        }
        ByteBuffer b = ByteBuffer.allocate(44 + samples * 2).order(ByteOrder.LITTLE_ENDIAN);
        b.put(new byte[]{'R','I','F','F'}).putInt(36 + samples * 2).put(new byte[]{'W','A','V','E','f','m','t',' '}).putInt(16).putShort((short)1).putShort((short)1).putInt(rate).putInt(rate * 2).putShort((short)2).putShort((short)16).put(new byte[]{'d','a','t','a'}).putInt(samples * 2);
        for (double v : mix) b.putShort((short)(Math.max(-1, Math.min(1, v)) * 32767));
        return b.array();
    }
    private static double wave(double phase, String type) {
        double p = phase - Math.floor(phase);
        if ("square".equals(type)) return p < .5 ? 1 : -1;
        if ("sawtooth".equals(type)) return 2 * p - 1;
        if ("triangle".equals(type)) return 1 - 4 * Math.abs(p - .5);
        return Math.sin(2 * Math.PI * p);
    }
}
