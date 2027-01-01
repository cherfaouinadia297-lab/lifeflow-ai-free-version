package app.lovable.lifeflow.alarms;

import android.app.*;
import android.content.*;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.content.FileProvider;
import app.lovable.lifeflow.MainActivity;
import app.lovable.lifeflow.R;
import org.json.JSONObject;
import java.io.File;

/** Normal task notifications: channel-owned sound, never the ringing foreground service. */
final class TaskNotifications {
    static final int TIMER_ID = 730002;
    static void show(Context c, JSONObject item) throws Exception {
        String source = item.optString("soundUrl", "");
        if (!source.startsWith("file:")) throw new IllegalArgumentException("task_sound_file_missing");
        File file = new File(Uri.parse(source).getPath());
        Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", file);
        c.grantUriPermission("com.android.systemui", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        c.grantUriPermission("android", uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        String channel = "lifeflow-tasks-v2-" + file.getName();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(channel) == null) {
            String previous = c.getSharedPreferences("task_channels", 0).getString("last", AlarmForegroundService.CHANNEL_ID);
            NotificationChannel old = nm.getNotificationChannel(previous);
            NotificationChannel ch = new NotificationChannel(channel, "LifeFlow · المهام", old == null ? NotificationManager.IMPORTANCE_HIGH : old.getImportance());
            ch.setSound(uri, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            ch.enableVibration(old == null || old.shouldVibrate());
            if (old != null) {
                if (old.getVibrationPattern() != null) ch.setVibrationPattern(old.getVibrationPattern());
                ch.enableLights(old.shouldShowLights()); ch.setLightColor(old.getLightColor());
                ch.setLockscreenVisibility(old.getLockscreenVisibility());
            }
            nm.createNotificationChannel(ch); // Never delete channels or bypass a user's blocked channel.
        }
        c.getSharedPreferences("task_channels", 0).edit().putString("last", channel).apply();
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        nm.notify(item.optString("id").hashCode(), new NotificationCompat.Builder(c, channel).setSmallIcon(R.drawable.ic_stat_lifeflow)
            .setContentTitle(item.optString("title")).setContentText(item.optString("body")).setContentIntent(open)
            .setSound(uri).setPriority(NotificationCompat.PRIORITY_HIGH).setAutoCancel(true).build());
    }
    static synchronized void finishTimer(Context c, JSONObject item) throws Exception {
        long at = item.optLong("epochMillis");
        android.content.SharedPreferences prefs = c.getSharedPreferences("timer_delivery", 0);
        if (prefs.getLong("delivered", 0) == at) return;
        timer(c, null);
        show(c, item);
        prefs.edit().putLong("delivered", at).commit();
    }
    static void timer(Context c, JSONObject timer) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        long endsAt = timer == null ? 0 : timer.optLong("endsAt", 0);
        long paused = timer == null ? 0 : timer.optLong("pausedRemaining", 0);
        if (endsAt <= System.currentTimeMillis() && paused <= 0) { nm.cancel(TIMER_ID); return; }
        String channel = "lifeflow-timer-progress-v1";
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(channel, "LifeFlow · المؤقت", NotificationManager.IMPORTANCE_LOW);
            ch.setSound(null, null); nm.createNotificationChannel(ch);
        }
        boolean running = endsAt > System.currentTimeMillis();
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, channel).setSmallIcon(R.drawable.ic_stat_lifeflow)
            .setContentTitle(timer.optString("title", "Pomodoro")).setContentIntent(open).setOnlyAlertOnce(true)
            .setOngoing(running).setShowWhen(running).setContentText(running ? "المؤقت يعمل" : "متوقف مؤقتاً · " + paused / 60 + ":" + String.format(java.util.Locale.US, "%02d", paused % 60));
        if (running) b.setWhen(endsAt).setUsesChronometer(true).setChronometerCountDown(true);
        nm.notify(TIMER_ID, b.build()); // Android's chronometer updates without a JS timer or a running WebView.
    }
}
