package com.railwaytracking.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

public class AlarmReceiver extends BroadcastReceiver {

    public static final String CHANNEL_ID = "railtrack_high_priority_alarm_v2";
    public static final String CHANNEL_NAME = "RailTrack Urgent Train Alarms";
    public static final int NOTIFICATION_ID = 9901;
    public static final String ACTION_PREWAKE = "com.railwaytracking.app.ACTION_PREWAKE";
    private static final String TAG = "AlarmReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) {
            Log.w(TAG, "Ignoring null intent in AlarmReceiver");
            return;
        }

        // Re-schedule armed alarms after device reboot; NEVER ring a blank alarm on BOOT_COMPLETED
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            Log.d(TAG, "Device rebooted cleanly — verifying armed train alarms without ringing.");
            try {
                java.util.List<org.json.JSONObject> armed = AdaptiveAlarmManager.getInstance().getActiveAlarms(context);
                long now = System.currentTimeMillis();
                for (org.json.JSONObject alarm : armed) {
                    String tn = alarm.optString("trainNumber", "");
                    String tname = alarm.optString("trainName", "Train " + tn);
                    String sc = alarm.optString("stationCode", "");
                    String sn = alarm.optString("stationName", sc);
                    String pf = alarm.optString("platform", "");
                    int tm = alarm.optInt("triggerMinutes", 30);
                    long targetMs = alarm.optLong("targetTriggerMillis", 0L);
                    if (!tn.isEmpty() && !sc.isEmpty() && (tm == 0 || targetMs > now - 10 * 60 * 1000L)) {
                        AdaptiveAlarmManager.getInstance().scheduleAlarmClock(context, Math.max(now + 15000L, targetMs), tn, tname, sc, sn, pf, tm);
                        AdaptiveAlarmManager.getInstance().scheduleNextSync(context, tn, sc, 60_000L);
                    }
                }
            } catch (Exception ex) {
                Log.w(TAG, "BOOT_COMPLETED reschedule warning: " + ex.getMessage());
            }
            return;
        }

        if (ACTION_PREWAKE.equals(intent.getAction())) {
            Log.d(TAG, "5-Second CPU Pre-Wakeup triggered! Warming CPU silently before alarm.");
            try {
                android.os.PowerManager pm = (android.os.PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    android.os.PowerManager.WakeLock cpuLock = pm.newWakeLock(
                        android.os.PowerManager.PARTIAL_WAKE_LOCK,
                        "railtrack:prewake_cpu"
                    );
                    cpuLock.acquire(12000L);
                }
            } catch (Exception ex) {
                Log.w(TAG, "Pre-wakeup lock error: " + ex.getMessage());
            }
            return;
        }

        String alarmId = intent.getStringExtra("alarmId");
        String trainNumber = intent.getStringExtra("trainNumber");
        String stationCode = intent.getStringExtra("stationCode");
        boolean isTestAlarm = intent.getBooleanExtra("isTestAlarm", false);

        boolean isMetroSnooze = intent.getBooleanExtra("isMetroSnooze", false);
        // Hard guard: NEVER fire an empty/orphaned alarm when user has no alarm set
        if (!isTestAlarm && !isMetroSnooze) {
            if (trainNumber == null || trainNumber.trim().isEmpty() || stationCode == null || stationCode.trim().isEmpty()) {
                Log.w(TAG, "Aborting phantom AlarmReceiver trigger with missing trainNumber/stationCode.");
                return;
            }
            android.content.SharedPreferences prefsCheck = context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
            org.json.JSONObject alarmsMapCheck = AdaptiveAlarmManager.getAlarmsMap(prefsCheck);
            String expectedId = (alarmId != null && !alarmId.isEmpty()) ? alarmId : AdaptiveAlarmManager.buildAlarmId(trainNumber, stationCode);
            if (!alarmsMapCheck.has(expectedId)) {
                Log.w(TAG, "Aborting AlarmReceiver trigger: alarm ID [" + expectedId + "] is no longer armed.");
                return;
            }
        }

        Log.d(TAG, "AlarmReceiver fired for Train " + trainNumber + " (" + stationCode + ")...");

        String title = intent.getStringExtra("title");
        if (title == null || title.isBlank()) {
            title = "🔔 " + (stationCode != null ? stationCode : "Station") + " Train Alarm";
        }
        String body = intent.getStringExtra("body");
        if (body == null || body.isBlank()) {
            body = "Train " + (trainNumber != null ? trainNumber : "") + " is near your station. Tap to open or stop alarm.";
        }

        int triggerMinutes = intent.getIntExtra("triggerMinutes", 30);

        // Physical Distance Guard BEFORE turning screen on:
        // Landmark alarms purely consider distance! Never light up screen or ring while train is still away.
        if (triggerMinutes == 0 && stationCode != null) {
            android.content.SharedPreferences prefs = context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
            org.json.JSONObject alarmsMap = AdaptiveAlarmManager.getAlarmsMap(prefs);
            String targetAlarmId = alarmId != null ? alarmId : AdaptiveAlarmManager.buildAlarmId(trainNumber, stationCode);
            org.json.JSONObject targetAlarm = alarmsMap.optJSONObject(targetAlarmId);
            double targetDist = targetAlarm != null ? targetAlarm.optDouble("distanceKm", -1.0) : -1.0;
            double lastKnownDist = AdaptiveAlarmManager.getLastKnownDistanceKm(prefs, trainNumber);

            boolean isPhysicalArrivalConfirmed = (targetDist > 0 && lastKnownDist > 0 && lastKnownDist >= (targetDist - 1.0));
            if (!isPhysicalArrivalConfirmed) {
                long nowMs = System.currentTimeMillis();
                boolean networkOnline = AdaptiveAlarmManager.isNetworkAvailable(context);
                long lastGoodSync = targetAlarm != null ? targetAlarm.optLong("lastSuccessfulSyncMillis", 0L) : 0L;
                long lastGpsHandled = targetAlarm != null ? targetAlarm.optLong("lastOfflineGpsHandledMillis", 0L) : 0L;
                boolean lastSyncFailed = targetAlarm != null && targetAlarm.optBoolean("lastSyncFailed", false);
                boolean gpsActive = lastGpsHandled > 0L && (nowMs - lastGpsHandled) <= 12 * 60 * 1000L;
                boolean offlineFallbackDue = !gpsActive && (
                        (!networkOnline && (lastGoodSync <= 0L || (nowMs - lastGoodSync) >= 15 * 60 * 1000L))
                        || (lastSyncFailed && lastGoodSync > 0L && (nowMs - lastGoodSync) >= 45 * 60 * 1000L)
                );

                if (offlineFallbackDue) {
                    String sn = targetAlarm != null ? targetAlarm.optString("stationName", stationCode) : stationCode;
                    title = "🔔 " + sn + " Saved Alarm Time";
                    body = "No internet — ringing at your saved arrival time for " + sn + " (Train " + trainNumber + ").";
                    Log.d(TAG, "Offline fallback triggered for Landmark Alarm [" + targetAlarmId + "] (networkOnline=" + networkOnline + ", lastSyncFailed=" + lastSyncFailed + "). Ringing at saved time.");
                } else {
                    double remainingDist = (targetDist > 0 && lastKnownDist > 0 && targetDist >= lastKnownDist)
                            ? (targetDist - lastKnownDist) : -1.0;
                    Log.d(TAG, "Landmark Alarm clock reached, but train is at " + lastKnownDist
                            + " km (target " + targetDist + " km, remaining " + remainingDist + " km). Keeping screen OFF and delegating to distance-based sync.");
                    String tn = targetAlarm != null ? targetAlarm.optString("trainName") : ("Train " + trainNumber);
                    String sn = targetAlarm != null ? targetAlarm.optString("stationName") : stationCode;
                    String pf = targetAlarm != null ? targetAlarm.optString("platform", "") : "";
                    // Schedule safety backup clock at realistic distance ETA (>= 5 mins) instead of a 60s screen-waking loop
                    long backupDelayMs = Math.max(5 * 60 * 1000L, AdaptiveAlarmManager.estimateDynamicEtaMillis(remainingDist));
                    AdaptiveAlarmManager.getInstance().scheduleAlarmClock(context, nowMs + backupDelayMs, trainNumber, tn, stationCode, sn, pf, 0);
                    // Only nudge telemetry sync if not already polled within the last 30s
                    long lastSyncMs = targetAlarm != null ? targetAlarm.optLong("lastSyncMillis", 0L) : 0L;
                    if (nowMs - lastSyncMs > 30_000L) {
                        AdaptiveAlarmManager.getInstance().scheduleNextSync(context, trainNumber, stationCode, 0);
                    }
                    return;
                }
            }
        }

        // Physical arrival / timed trigger confirmed -> NOW wake CPU briefly for handoff to AlarmForegroundService
        android.os.PowerManager.WakeLock cpuLock = null;
        try {
            android.os.PowerManager pm = (android.os.PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                cpuLock = pm.newWakeLock(
                    android.os.PowerManager.PARTIAL_WAKE_LOCK,
                    "railtrack:alarm_receiver_cpu"
                );
                cpuLock.acquire(15_000L);
            }
        } catch (Exception ex) {
            Log.w(TAG, "CPU wakeup lock warning: " + ex.getMessage());
        }

        // Dismiss the stale telemetry progress notification so user never sees old distance (e.g. 5.9km away) when alarm rings!
        try {
            android.app.NotificationManager nm = (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && trainNumber != null && stationCode != null) {
                nm.cancel(AdaptiveAlarmManager.getNotificationId(trainNumber, stationCode));
            }
        } catch (Exception ignored) {}

        // Delegate execution to un-killable Foreground Service
        Intent serviceIntent = new Intent(context, AlarmForegroundService.class);
        serviceIntent.putExtra("title", title);
        serviceIntent.putExtra("body", body);
        if (intent != null) {
            serviceIntent.putExtra("trainNumber", trainNumber);
            serviceIntent.putExtra("trainName", intent.getStringExtra("trainName"));
            serviceIntent.putExtra("stationCode", stationCode);
            serviceIntent.putExtra("stationName", intent.getStringExtra("stationName"));
            serviceIntent.putExtra("platform", intent.getStringExtra("platform"));
            serviceIntent.putExtra("triggerMinutes", triggerMinutes);
            serviceIntent.putExtra("alarmId", alarmId);
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (Exception ex) {
            Log.e(TAG, "Failed to start AlarmForegroundService: " + ex.getMessage());
            // Full fallback: persist ringing state, post full-screen STOP ALARM notification, then play audio
            AdaptiveAlarmManager.postDirectRingingFallback(
                    context, alarmId, trainNumber, stationCode, intent.getStringExtra("stationName"),
                    intent.getStringExtra("platform"), triggerMinutes, title, body
            );
            AlarmSoundPlayer.getInstance().startAlarm(context);
        } finally {
            if (cpuLock != null && cpuLock.isHeld()) {
                try { cpuLock.release(); } catch (Exception ignored) {}
            }
        }
    }
}
