package app.lovable.lifeflow.alarms;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import app.lovable.lifeflow.MainActivity;
import app.lovable.lifeflow.R;
import org.json.JSONObject;

public class AlarmForegroundService extends Service {
    static final String CHANNEL_ID = "lifeflow-critical-alarms";
    static final String ACTION_STOP = "app.lovable.lifeflow.alarms.STOP";
    private static final int NOTIFICATION_ID = 730001;
    private MediaPlayer player;
    private final android.os.Handler handler = new android.os.Handler(android.os.Looper.getMainLooper());

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        String payload = intent == null ? null : intent.getStringExtra(AlarmScheduler.EXTRA_PAYLOAD);
        JSONObject item = parse(payload);
        ensureChannel(this);
        if ("prayer".equals(item.optString("kind"))) ensurePrayerChannel();
        startForeground(NOTIFICATION_ID, buildNotification(item, payload));
        startSound(item);
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        stopSound();
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "LifeFlow Critical Alarms", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Wake-up, prayer, and task alarms");
        ch.enableVibration(true);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(true);
        nm.createNotificationChannel(ch);
    }

    static String channelFor(JSONObject item) {
        return "prayer".equals(item.optString("kind")) ? "lifeflow-prayer-playback-v2" : CHANNEL_ID;
    }

    private void ensurePrayerChannel() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        String id = "lifeflow-prayer-playback-v2";
        if (nm.getNotificationChannel(id) != null) return;
        NotificationChannel old = nm.getNotificationChannel(CHANNEL_ID);
        NotificationChannel ch = new NotificationChannel(id, "LifeFlow · الأذان", old == null ? NotificationManager.IMPORTANCE_HIGH : old.getImportance());
        ch.setSound(null, null); // The complete selected adhan is played only by MediaPlayer.
        ch.enableVibration(old == null || old.shouldVibrate());
        if (old != null && old.getVibrationPattern() != null) ch.setVibrationPattern(old.getVibrationPattern());
        ch.setLockscreenVisibility(old == null ? Notification.VISIBILITY_PUBLIC : old.getLockscreenVisibility());
        nm.createNotificationChannel(ch);
    }

    private Notification buildNotification(JSONObject item, String payload) {
        String title = item.optString("title", "LifeFlow Alarm");
        String body = item.optString("body", "Alarm is ringing");
        Intent ring = new Intent(this, AlarmRingActivity.class);
        ring.putExtra(AlarmScheduler.EXTRA_PAYLOAD, payload);
        ring.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent fullScreen = PendingIntent.getActivity(this, 7001, ring, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent content = PendingIntent.getActivity(this, 7002, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent stop = new Intent(this, AlarmForegroundService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 7003, stop, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, channelFor(item))
                .setSmallIcon(R.drawable.ic_stat_lifeflow)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setContentIntent(content)
                .setFullScreenIntent(fullScreen, true)
                .addAction(0, item.optString("stopLabel", "Stop"), stopPi)
                .build();
    }

    private void startSound(JSONObject item) {
        stopSound();
        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            player = new MediaPlayer();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                player.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());
            }
            String selected = item.optString("soundUrl", "");
            if (selected.isEmpty() && "prayer".equals(item.optString("kind"))) throw new IllegalArgumentException("selected_adhan_missing");
            player.setDataSource(this, selected.isEmpty() ? uri : Uri.parse(selected));
            float volume = (float) Math.max(0, Math.min(1, item.optDouble("volume", 0.7)));
            player.setVolume(volume, volume);
            player.setWakeMode(this, android.os.PowerManager.PARTIAL_WAKE_LOCK);
            player.setLooping(!"prayer".equals(item.optString("kind")));
            MediaPlayer current = player;
            player.setOnCompletionListener(p -> stopSelf());
            player.setOnErrorListener((p, what, extra) -> { android.util.Log.e("LifeFlowAlarms", "Selected audio could not play: " + what); stopSelf(); return true; });
            player.setOnPreparedListener(p -> {
                if (player != current) return;
                p.start();
                long fade = (long) (Math.max(0, item.optDouble("fadeInSeconds", 0)) * 1000);
                if (fade > 0) {
                    long start = android.os.SystemClock.elapsedRealtime();
                    handler.post(new Runnable() { public void run() {
                        if (player != current) return;
                        float factor = Math.min(1f, (float) (android.os.SystemClock.elapsedRealtime() - start) / fade);
                        current.setVolume(volume * factor, volume * factor);
                        if (factor < 1) handler.postDelayed(this, 100);
                    }});
                }
            });
            player.prepareAsync();
        } catch (Exception error) { android.util.Log.e("LifeFlowAlarms", "Audio preparation failed", error); stopSelf(); }
    }

    private void stopSound() {
        handler.removeCallbacksAndMessages(null);
        if (player != null) {
            try { player.stop(); } catch (Exception ignored) {}
            player.release();
        }
        player = null;
    }

    private JSONObject parse(String payload) {
        try { return payload == null ? new JSONObject() : new JSONObject(payload); }
        catch (Exception e) { return new JSONObject(); }
    }
}