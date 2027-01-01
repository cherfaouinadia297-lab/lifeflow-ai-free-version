package app.lovable.lifeflow.alarms;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;

public class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        PowerManager.WakeLock wl = null;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LifeFlow:AlarmReceiver");
                wl.acquire(60_000L);
            }
            String payload = intent.getStringExtra(AlarmScheduler.EXTRA_PAYLOAD);
            org.json.JSONObject item;
            try { item = new org.json.JSONObject(payload); } catch (Exception e) { return; }
            if ("task".equals(item.optString("kind")) || "timer".equals(item.optString("kind"))) {
                try {
                    if ("timer".equals(item.optString("kind"))) TaskNotifications.finishTimer(context, item);
                    else TaskNotifications.show(context, item);
                }
                catch (Exception e) { android.util.Log.e("LifeFlowAlarms", "Selected notification sound failed", e); }
                AlarmScheduler.scheduleFromStore(context);
                return;
            }
            Intent service = new Intent(context, AlarmForegroundService.class);
            service.putExtra(AlarmScheduler.EXTRA_PAYLOAD, payload);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(service);
            else context.startService(service);
            AlarmScheduler.scheduleFromStore(context);
        } finally {
            if (wl != null && wl.isHeld()) wl.release();
        }
    }
}