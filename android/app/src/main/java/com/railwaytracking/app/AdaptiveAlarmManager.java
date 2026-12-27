package com.railwaytracking.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;
import android.os.Build;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

/**
 * Adaptive Alarm Manager:
 * Manages dynamic station wake-up alarms that automatically adapt to
 * Indian Railways live train delays and schedule changes.
 * Supports multiple stations on the same train or across different trains simultaneously.
 */
public class AdaptiveAlarmManager {

    private static final String TAG = "AdaptiveAlarmManager";
    public static final String PREFS_NAME = "rail_adaptive_alarm_prefs";
    public static final String PREF_ALARMS_MAP = "alarms_map_json";
    public static final String SYNC_CHANNEL_ID = "railtrack_adaptive_sync_v2";
    public static final String TELEMETRY_CHANNEL_ID = "railtrack_live_telemetry_v2";
    public static final String DEFAULT_BACKEND_URL = "https://railway-tracking-backend-gwa2.onrender.com";
    public static final java.util.TimeZone IST_TZ = java.util.TimeZone.getTimeZone("Asia/Kolkata");

    private static AdaptiveAlarmManager instance;
    public static final Object SYNC_COORD_LOCK = new Object();

    public static void dispatchBackupEmailAsync(
            String backendUrl,
            String email,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            String platform,
            int etaMinutes,
            String action
    ) {
        if (email == null || !email.contains("@")) return;
        final String safeUrl = sanitizeBackendUrl(backendUrl);
        new Thread(() -> {
            java.net.HttpURLConnection conn = null;
            try {
                java.net.URL url = new java.net.URL(safeUrl + "/api/v1/alarm/approaching");
                conn = (java.net.HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setDoOutput(true);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);

                JSONObject payload = new JSONObject();
                payload.put("email", email.trim());
                payload.put("trainNumber", trainNumber != null ? trainNumber : "");
                payload.put("trainName", trainName != null ? trainName : "Express");
                payload.put("stationCode", stationCode != null ? stationCode : "");
                payload.put("stationName", stationName != null ? stationName : "");
                payload.put("etaMinutes", etaMinutes);
                payload.put("platform", platform != null ? platform : "");
                if (action != null && !action.isEmpty()) {
                    payload.put("action", action);
                }

                try (java.io.OutputStream os = conn.getOutputStream()) {
                    os.write(payload.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    os.flush();
                }

                int code = conn.getResponseCode();
                Log.d(TAG, "Dispatched backup alarm email (action=" + action + ") code=" + code);
            } catch (Exception e) {
                Log.w(TAG, "Failed dispatching backup email: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    public static String sanitizeBackendUrl(String raw) {
        if (raw == null) return DEFAULT_BACKEND_URL;
        String clean = raw.trim();
        while (clean.endsWith("/")) {
            clean = clean.substring(0, clean.length() - 1);
        }
        if (clean.startsWith("https://") && clean.length() > 8) {
            return clean;
        }
        return DEFAULT_BACKEND_URL;
    }

    public static float getLastKnownDistanceKm(SharedPreferences prefs, String trainNumber) {
        if (prefs == null) return -1.0f;
        String clean = trainNumber != null ? trainNumber.trim() : "";
        if (!clean.isEmpty()) {
            String key = "lastKnownDistanceKm_" + clean;
            if (prefs.contains(key)) {
                return prefs.getFloat(key, -1.0f);
            }
        }
        return prefs.getFloat("lastKnownDistanceKm", -1.0f);
    }

    public static void putLastKnownDistanceKm(SharedPreferences prefs, String trainNumber, double km) {
        if (prefs == null || km <= 0) return;
        String clean = trainNumber != null ? trainNumber.trim() : "";
        SharedPreferences.Editor ed = prefs.edit();
        if (!clean.isEmpty()) {
            ed.putFloat("lastKnownDistanceKm_" + clean, (float) km);
        }
        ed.putFloat("lastKnownDistanceKm", (float) km);
        ed.apply();
    }

    public static void postDirectRingingFallback(
            Context context,
            String alarmId,
            String trainNumber,
            String stationCode,
            String stationName,
            String platform,
            int triggerMinutes,
            String title,
            String body
    ) {
        if (context == null) return;
        String cleanPlatform = (platform != null && !platform.equalsIgnoreCase("null") && !platform.equalsIgnoreCase("undefined")) ? platform : "";
        String resolvedId = (alarmId != null && !alarmId.isEmpty()) ? alarmId : buildAlarmId(trainNumber, stationCode);
        String resolvedStation = (stationName != null && !stationName.isEmpty()) ? stationName : (stationCode != null ? stationCode : "Station");
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putString("ringing_alarm_id", resolvedId)
                .putString("ringing_train_number", trainNumber != null ? trainNumber : "")
                .putString("ringing_station_code", stationCode != null ? stationCode : "")
                .putString("ringing_station_name", resolvedStation)
                .putString("ringing_platform", cleanPlatform)
                .putInt("ringing_trigger_minutes", triggerMinutes)
                .apply();
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    NotificationChannel ch = new NotificationChannel(
                            AlarmForegroundService.CHANNEL_ID,
                            AlarmForegroundService.CHANNEL_NAME,
                            NotificationManager.IMPORTANCE_HIGH
                    );
                    ch.setSound(null, null);
                    ch.enableVibration(true);
                    ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                    ch.setBypassDnd(true);
                    nm.createNotificationChannel(ch);
                }
                Intent mainIntent = new Intent(context, MainActivity.class);
                mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                mainIntent.putExtra("from_alarm", true);
                PendingIntent fullPi = PendingIntent.getActivity(
                        context, 1001, mainIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                Intent stopIntent = new Intent(context, StopAlarmReceiver.class);
                stopIntent.setAction(StopAlarmReceiver.ACTION_STOP_ALARM);
                PendingIntent stopPi = PendingIntent.getBroadcast(
                        context, 1002, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                Notification notif = new NotificationCompat.Builder(context, AlarmForegroundService.CHANNEL_ID)
                        .setSmallIcon(context.getApplicationInfo().icon != 0 ? context.getApplicationInfo().icon : android.R.drawable.ic_lock_idle_alarm)
                        .setContentTitle(title != null && !title.isEmpty() ? title : ("🔔 " + resolvedStation + " Alarm"))
                        .setContentText(body != null && !body.isEmpty() ? body : ("Train " + (trainNumber != null ? trainNumber : "") + " is near your station."))
                        .setPriority(NotificationCompat.PRIORITY_MAX)
                        .setCategory(NotificationCompat.CATEGORY_ALARM)
                        .setVisibility(Notification.VISIBILITY_PUBLIC)
                        .setOngoing(true)
                        .setAutoCancel(false)
                        .setSound(null)
                        .setContentIntent(fullPi)
                        .setFullScreenIntent(fullPi, true)
                        .addAction(android.R.drawable.ic_menu_close_clear_cancel, "🛑 STOP ALARM", stopPi)
                        .build();
                nm.notify(AlarmForegroundService.NOTIFICATION_ID, notif);
            }
        } catch (Exception ignored) {}
    }

    public static synchronized AdaptiveAlarmManager getInstance() {
        if (instance == null) {
            instance = new AdaptiveAlarmManager();
        }
        return instance;
    }

    /**
     * Atomically checks if a live sync for this train/alarm already occurred within minGapMs.
     * Returns 0 if this caller reserved the slot and may proceed; otherwise returns positive deferMs.
     */
    public static long tryReserveSyncSlot(Context context, String trainNumber, String alarmId, long minGapMs) {
        if (context == null) return 0L;
        String cleanTrain = trainNumber != null ? trainNumber.trim() : "";
        String trainSyncKey = "lastTrainSyncMillis_" + cleanTrain;
        synchronized (SYNC_COORD_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            long now = System.currentTimeMillis();
            long trainLastSync = cleanTrain.isEmpty() ? 0L : prefs.getLong(trainSyncKey, 0L);

            JSONObject alarmsMap = getAlarmsMap(prefs);
            JSONObject alarmObj = alarmId != null ? alarmsMap.optJSONObject(alarmId) : null;
            long alarmLastSync = alarmObj != null ? alarmObj.optLong("lastSyncMillis", 0L) : 0L;
            long latestSync = Math.max(trainLastSync, alarmLastSync);

            if (latestSync > 0 && (now - latestSync) < minGapMs) {
                return Math.max(30_000L, 120_000L - (now - latestSync));
            }

            SharedPreferences.Editor ed = prefs.edit();
            if (!cleanTrain.isEmpty()) {
                ed.putLong(trainSyncKey, now);
            }
            if (alarmObj != null) {
                try {
                    alarmObj.put("lastSyncMillis", now);
                    alarmsMap.put(alarmId, alarmObj);
                    ed.putString(PREF_ALARMS_MAP, alarmsMap.toString());
                } catch (Exception ignored) {}
            }
            ed.putLong("lastSyncMillis", now);
            ed.apply();
            return 0L;
        }
    }

    public static void clearSyncSlotOnFailure(Context context, String trainNumber, String alarmId) {
        if (context == null) return;
        String cleanTrain = trainNumber != null ? trainNumber.trim() : "";
        synchronized (SYNC_COORD_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor ed = prefs.edit();
            if (!cleanTrain.isEmpty()) {
                ed.remove("lastTrainSyncMillis_" + cleanTrain);
            }
            JSONObject alarmsMap = getAlarmsMap(prefs);
            JSONObject alarmObj = alarmId != null ? alarmsMap.optJSONObject(alarmId) : null;
            if (alarmObj != null) {
                try {
                    alarmObj.put("lastSyncMillis", 0L);
                    alarmsMap.put(alarmId, alarmObj);
                    ed.putString(PREF_ALARMS_MAP, alarmsMap.toString());
                } catch (Exception ignored) {}
            }
            ed.apply();
        }
    }

    public static String buildAlarmId(String trainNumber, String stationCode) {
        return (trainNumber != null ? trainNumber.trim() : "") + "_" + (stationCode != null ? stationCode.trim().toUpperCase() : "");
    }

    public static int getAlarmReqCode(String trainNumber, String stationCode) {
        String id = buildAlarmId(trainNumber, stationCode);
        return 10000 + ((id.hashCode() & 0x7fffffff) % 40000);
    }

    public static int getSyncReqCode(String trainNumber, String stationCode) {
        String id = buildAlarmId(trainNumber, stationCode) + "_SYNC";
        return 50000 + ((id.hashCode() & 0x7fffffff) % 40000);
    }

    public static int getPreWakeReqCode(String trainNumber, String stationCode) {
        String id = buildAlarmId(trainNumber, stationCode) + "_PREWAKE";
        return 90000 + ((id.hashCode() & 0x7fffffff) % 40000);
    }

    public static int getNotificationId(String trainNumber, String stationCode) {
        String id = buildAlarmId(trainNumber, stationCode) + "_NOTIF";
        return 7000 + ((id.hashCode() & 0x7fffffff) % 2000);
    }

    public synchronized void armAlarm(
            Context context,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            int triggerMinutes,
            String expectedArrival,
            String journeyDate,
            String backendUrl
    ) {
        armAlarm(context, trainNumber, trainName, stationCode, stationName, triggerMinutes, expectedArrival, journeyDate, backendUrl, "", "");
    }

    public synchronized void armAlarm(
            Context context,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            int triggerMinutes,
            String expectedArrival,
            String journeyDate,
            String backendUrl,
            String platform,
            String backupEmail,
            double distanceKm,
            String scheduledTime
    ) {
        armAlarm(context, trainNumber, trainName, stationCode, stationName, triggerMinutes, expectedArrival, journeyDate, backendUrl, platform, backupEmail, distanceKm, -1.0, scheduledTime);
    }

    public synchronized void armAlarm(
            Context context,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            int triggerMinutes,
            String expectedArrival,
            String journeyDate,
            String backendUrl,
            String platform,
            String backupEmail,
            double distanceKm,
            double currentDistanceKm,
            String scheduledTime
    ) {
        armAlarm(context, trainNumber, trainName, stationCode, stationName, triggerMinutes, expectedArrival, journeyDate, backendUrl, platform, backupEmail, distanceKm, currentDistanceKm, scheduledTime, -1);
    }

    public synchronized void armAlarm(
            Context context,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            int triggerMinutes,
            String expectedArrival,
            String journeyDate,
            String backendUrl,
            String platform,
            String backupEmail,
            double distanceKm,
            double currentDistanceKm,
            String scheduledTime,
            int arrivalDayOffset
    ) {
        String effectiveTime = (expectedArrival != null && !expectedArrival.trim().isEmpty() && !expectedArrival.equalsIgnoreCase("null"))
                ? expectedArrival : scheduledTime;
        long targetTriggerMillis = 0L;
        long resolvedArrMs = resolveExpectedArrivalMillis(effectiveTime, scheduledTime, 0, journeyDate, arrivalDayOffset);
        if (resolvedArrMs > 0L) {
            long nowArm = System.currentTimeMillis();
            long rawTarget = resolvedArrMs - (triggerMinutes * 60 * 1000L);
            if (rawTarget <= nowArm && resolvedArrMs > nowArm) {
                targetTriggerMillis = nowArm + 5000L;
            } else {
                targetTriggerMillis = Math.max(nowArm + 10000L, rawTarget);
            }
        } else {
            targetTriggerMillis = calculateTriggerMillis(effectiveTime, triggerMinutes, journeyDate, arrivalDayOffset);
        }
        if (targetTriggerMillis <= 0) {
            targetTriggerMillis = System.currentTimeMillis() + (triggerMinutes * 60 * 1000L);
        }
        String alarmId = buildAlarmId(trainNumber, stationCode);

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject alarmsMap = getAlarmsMap(prefs);

        try {
            long armedNow = System.currentTimeMillis();
            JSONObject alarmObj = new JSONObject();
            alarmObj.put("id", alarmId);
            alarmObj.put("trainNumber", trainNumber);
            alarmObj.put("trainName", trainName != null ? trainName : "Train " + trainNumber);
            alarmObj.put("stationCode", stationCode.toUpperCase());
            alarmObj.put("stationName", stationName);
            String cleanPlatform = (platform != null && !platform.equalsIgnoreCase("null") && !platform.equalsIgnoreCase("undefined")) ? platform : "";
            alarmObj.put("platform", cleanPlatform);
            alarmObj.put("triggerMinutes", triggerMinutes);
            alarmObj.put("expectedArrival", effectiveTime != null ? effectiveTime : "");
            alarmObj.put("scheduledTime", scheduledTime != null ? scheduledTime : "");
            alarmObj.put("distanceKm", distanceKm);
            alarmObj.put("journeyDate", journeyDate != null ? journeyDate : "");
            alarmObj.put("arrivalDayOffset", arrivalDayOffset);
            alarmObj.put("backendUrl", sanitizeBackendUrl(backendUrl));
            alarmObj.put("backupEmail", backupEmail != null ? backupEmail : "");
            alarmObj.put("targetTriggerMillis", targetTriggerMillis);
            alarmObj.put("armedAtMillis", armedNow);
            alarmObj.put("lastSyncMillis", armedNow);
            alarmObj.put("lastSuccessfulSyncMillis", armedNow);
            alarmObj.put("lastSyncFailed", false);

            alarmsMap.put(alarmId, alarmObj);

            // Save map and legacy fallback values atomically under SYNC_COORD_LOCK
            SharedPreferences.Editor editor = prefs.edit()
                    .putString(PREF_ALARMS_MAP, alarmsMap.toString())
                    .putBoolean("isArmed", true)
                    .putString("trainNumber", trainNumber)
                    .putString("trainName", trainName != null ? trainName : "Train " + trainNumber)
                    .putString("stationCode", stationCode.toUpperCase())
                    .putString("stationName", stationName)
                    .putString("platform", cleanPlatform)
                    .putInt("triggerMinutes", triggerMinutes)
                    .putString("expectedArrival", effectiveTime != null ? effectiveTime : "")
                    .putString("scheduledTime", scheduledTime != null ? scheduledTime : "")
                    .putFloat("distanceKm", (float) distanceKm)
                    .putString("journeyDate", journeyDate != null ? journeyDate : "")
                    .putString("backendUrl", sanitizeBackendUrl(backendUrl))
                    .putLong("targetTriggerMillis", targetTriggerMillis)
                    .putLong("lastSyncMillis", System.currentTimeMillis())
                    .putLong("lastTrainSyncMillis_" + (trainNumber != null ? trainNumber.trim() : ""), System.currentTimeMillis());
            if (currentDistanceKm > 0) {
                editor.putFloat("lastKnownDistanceKm_" + (trainNumber != null ? trainNumber.trim() : ""), (float) currentDistanceKm);
                editor.putFloat("lastKnownDistanceKm", (float) currentDistanceKm);
            }
            editor.apply();

            Log.d(TAG, "Adaptive alarm armed for ID [" + alarmId + "] (" + stationName + ", Train " + trainNumber + "). Target: " + new Date(targetTriggerMillis));

            // 1. Schedule exact system alarm clock for this specific alarm
            scheduleAlarmClock(context, targetTriggerMillis, trainNumber, trainName, stationCode, stationName, platform, triggerMinutes);

            // 2. Schedule adaptive periodic background sync with far-distance + approach cadence
            long timeUntilTarget = targetTriggerMillis - System.currentTimeMillis();
            double effectiveCurrDist = currentDistanceKm > 0 ? currentDistanceKm : getLastKnownDistanceKm(prefs, trainNumber);
            double remainingKm = (distanceKm > 0 && effectiveCurrDist > 0 && distanceKm >= effectiveCurrDist)
                    ? (distanceKm - effectiveCurrDist)
                    : -1.0;
            long initialSyncDelay = computeAdaptivePollIntervalMillis(timeUntilTarget, remainingKm, false);
            scheduleNextSync(context, trainNumber, stationCode, initialSyncDelay);

            // 3. Start Foreground Telemetry Service to guarantee unthrottled network polling
            try {
                Intent trackingService = new Intent(context, AdaptiveTrackingService.class);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(trackingService);
                } else {
                    context.startService(trackingService);
                }
                Log.d(TAG, "Started AdaptiveTrackingService for live background telemetry polling.");
            } catch (Exception ex) {
                Log.e(TAG, "Failed launching AdaptiveTrackingService: " + ex.getMessage());
            }

        } catch (Exception e) {
            Log.e(TAG, "Failed storing alarm for ID [" + alarmId + "]", e);
        }
    }

    public synchronized void armAlarm(
            Context context,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            int triggerMinutes,
            String expectedArrival,
            String journeyDate,
            String backendUrl,
            String platform,
            String backupEmail
    ) {
        armAlarm(context, trainNumber, trainName, stationCode, stationName, triggerMinutes, expectedArrival, journeyDate, backendUrl, platform, backupEmail, -1.0, "");
    }

    public void scheduleAlarmClock(
            Context context,
            long targetTriggerMillis,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            int triggerMinutes
    ) {
        scheduleAlarmClock(context, targetTriggerMillis, trainNumber, trainName, stationCode, stationName, "", triggerMinutes);
    }

    public void scheduleAlarmClock(
            Context context,
            long targetTriggerMillis,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            String platform,
            int triggerMinutes
    ) {
        scheduleAlarmClock(context, targetTriggerMillis, trainNumber, trainName, stationCode, stationName, platform, triggerMinutes, false);
    }

    public boolean scheduleAlarmClock(
            Context context,
            long targetTriggerMillis,
            String trainNumber,
            String trainName,
            String stationCode,
            String stationName,
            String platform,
            int triggerMinutes,
            boolean isMetroSnooze
    ) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return false;

        int reqCode = getAlarmReqCode(trainNumber, stationCode);
        String alarmId = buildAlarmId(trainNumber, stationCode);

        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.putExtra("title", "🔔 " + stationName + " Approaching (" + triggerMinutes + "m Warning)");
        intent.putExtra("body", "Train " + trainNumber + " is nearing " + stationName + "! Time to prepare.");
        intent.putExtra("trainNumber", trainNumber);
        intent.putExtra("trainName", trainName);
        intent.putExtra("stationCode", stationCode);
        intent.putExtra("stationName", stationName);
        intent.putExtra("platform", platform != null ? platform : "");
        intent.putExtra("triggerMinutes", triggerMinutes);
        intent.putExtra("alarmId", alarmId);
        if (isMetroSnooze) {
            intent.putExtra("isMetroSnooze", true);
        }

        PendingIntent pendingIntent = PendingIntent.getBroadcast(
                context,
                reqCode,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = new Intent(context, MainActivity.class);
        showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        showIntent.putExtra("from_alarm", true);
        showIntent.putExtra("trainNumber", trainNumber);
        showIntent.putExtra("stationCode", stationCode);
        showIntent.putExtra("platform", platform != null ? platform : "");
        showIntent.putExtra("alarmId", alarmId);
        PendingIntent showPendingIntent = PendingIntent.getActivity(
                context,
                reqCode,
                showIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        long effectiveAlarmClockMillis = Math.max(System.currentTimeMillis() + 30000L, targetTriggerMillis);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                AlarmManager.AlarmClockInfo alarmClockInfo = new AlarmManager.AlarmClockInfo(effectiveAlarmClockMillis, showPendingIntent);
                alarmManager.setAlarmClock(alarmClockInfo, pendingIntent);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, effectiveAlarmClockMillis, pendingIntent);
            } else {
                alarmManager.setExact(AlarmManager.RTC_WAKEUP, effectiveAlarmClockMillis, pendingIntent);
            }
            Log.d(TAG, "Scheduled system AlarmClock for ID [" + alarmId + "] at: " + new Date(effectiveAlarmClockMillis));

            // Schedule 5-second CPU Pre-Wakeup in a disjoint request-code range
            if (triggerMinutes > 0 && !isMetroSnooze) {
                long preWakeMillis = targetTriggerMillis - 5000L;
                if (preWakeMillis > System.currentTimeMillis()) {
                    Intent preWakeIntent = new Intent(context, AlarmReceiver.class);
                    preWakeIntent.setAction(AlarmReceiver.ACTION_PREWAKE);
                    preWakeIntent.putExtra("alarmId", alarmId);
                    PendingIntent piPreWake = PendingIntent.getBroadcast(
                        context,
                        getPreWakeReqCode(trainNumber, stationCode),
                        preWakeIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                    );
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        alarmManager.setAlarmClock(new AlarmManager.AlarmClockInfo(preWakeMillis, showPendingIntent), piPreWake);
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, preWakeMillis, piPreWake);
                    }
                    Log.d(TAG, "Scheduled 5-second CPU Pre-Wakeup for ID [" + alarmId + "] at: " + new Date(preWakeMillis));
                }
            }
            return true;
        } catch (SecurityException se) {
            Log.w(TAG, "Exact alarm permission revoked; falling back to setAndAllowWhileIdle: " + se.getMessage());
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, effectiveAlarmClockMillis, pendingIntent);
                } else {
                    alarmManager.set(AlarmManager.RTC_WAKEUP, effectiveAlarmClockMillis, pendingIntent);
                }
                return true;
            } catch (Exception fallbackEx) {
                Log.e(TAG, "Fallback alarm scheduling failed: " + fallbackEx.getMessage());
                return false;
            }
        }
    }

    public void scheduleNextSync(Context context, String trainNumber, String stationCode, long delayMillis) {
        scheduleNextSync(context, trainNumber, stationCode, delayMillis, false);
    }

    public void scheduleNextSync(Context context, String trainNumber, String stationCode, long delayMillis, boolean alreadyAligned) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;

        int syncReqCode = getSyncReqCode(trainNumber, stationCode);
        String alarmId = buildAlarmId(trainNumber, stationCode);

        Intent syncIntent = new Intent(context, AdaptiveSyncReceiver.class);
        syncIntent.putExtra("trainNumber", trainNumber);
        syncIntent.putExtra("stationCode", stationCode);
        syncIntent.putExtra("alarmId", alarmId);

        // Immediate sync request: send broadcast directly without AlarmManager so past timestamps are never discarded!
        if (delayMillis <= 0) {
            Log.d(TAG, "Immediate sync requested for [" + alarmId + "]. Triggering broadcast directly.");
            context.sendBroadcast(syncIntent);
            return;
        }

        PendingIntent syncPendingIntent = PendingIntent.getBroadcast(
                context,
                syncReqCode,
                syncIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        long nowMillis = System.currentTimeMillis();
        long alignedDelay = alreadyAligned ? delayMillis : alignDelayToSharedClockGrid(context, nowMillis, delayMillis);
        long triggerAt = nowMillis + alignedDelay;
        try {
            // Use hardware RTC_WAKEUP (setExactAndAllowWhileIdle) so CPU runs silently during Doze
            // WITHOUT waking the lock screen or triggering AlarmClock UI on every background poll.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, syncPendingIntent);
                Log.d(TAG, "Adaptive sync for [" + alarmId + "] scheduled via silent RTC_WAKEUP in " + (alignedDelay / 1000) + "s (" + new Date(triggerAt) + ")");
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
                alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerAt, syncPendingIntent);
            } else {
                alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAt, syncPendingIntent);
            }
        } catch (SecurityException se) {
            Log.w(TAG, "Exact sync alarm permission missing, falling back to non-exact RTC_WAKEUP: " + se.getMessage());
            try {
                alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAt, syncPendingIntent);
            } catch (Exception fallbackEx) {
                Log.e(TAG, "Fallback sync scheduling failed: " + fallbackEx.getMessage());
            }
        } catch (Exception e) {
            Log.e(TAG, "Error scheduling adaptive sync: " + e.getMessage());
        }
    }

    public void scheduleNextSync(Context context, long delayMillis) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String tn = prefs.getString("trainNumber", "");
        String sc = prefs.getString("stationCode", "");
        if (!tn.isEmpty() && !sc.isEmpty()) {
            scheduleNextSync(context, tn, sc, delayMillis);
        }
    }

    public synchronized void cancelAlarm(Context context, String trainNumber, String stationCode) {
        if (trainNumber == null || stationCode == null) {
            cancelAllAlarms(context);
            return;
        }

        String alarmId = buildAlarmId(trainNumber, stationCode);
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);

        if (alarmManager != null) {
            int alarmReq = getAlarmReqCode(trainNumber, stationCode);
            Intent alarmIntent = new Intent(context, AlarmReceiver.class);
            PendingIntent piAlarm = PendingIntent.getBroadcast(
                    context,
                    alarmReq,
                    alarmIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            alarmManager.cancel(piAlarm);

            Intent preWakeIntent = new Intent(context, AlarmReceiver.class);
            preWakeIntent.setAction(AlarmReceiver.ACTION_PREWAKE);
            PendingIntent piPreWake = PendingIntent.getBroadcast(
                    context,
                    getPreWakeReqCode(trainNumber, stationCode),
                    preWakeIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            alarmManager.cancel(piPreWake);

            int syncReq = getSyncReqCode(trainNumber, stationCode);
            Intent syncIntent = new Intent(context, AdaptiveSyncReceiver.class);
            PendingIntent piSync = PendingIntent.getBroadcast(
                    context,
                    syncReq,
                    syncIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            alarmManager.cancel(piSync);
        }

        synchronized (SYNC_COORD_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONObject alarmsMap = getAlarmsMap(prefs);
            alarmsMap.remove(alarmId);

            SharedPreferences.Editor editor = prefs.edit();
            editor.putString(PREF_ALARMS_MAP, alarmsMap.toString());

            if (alarmsMap.length() == 0) {
                if (alarmManager != null) {
                    Intent legacyIntent = new Intent(context, AlarmReceiver.class);
                    PendingIntent piLegacy = PendingIntent.getBroadcast(context, 8801, legacyIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    alarmManager.cancel(piLegacy);
                }
                // Remove only train-alarm keys; preserve syncJitterOffsetMs, route_coords_*, onboard_gps_mode_*, and Metro ringing state
                editor.putBoolean("isArmed", false)
                        .remove("trainNumber")
                        .remove("trainName")
                        .remove("stationCode")
                        .remove("stationName")
                        .remove("platform")
                        .remove("triggerMinutes")
                        .remove("expectedArrival")
                        .remove("scheduledTime")
                        .remove("distanceKm")
                        .remove("journeyDate")
                        .remove("targetTriggerMillis")
                        .remove("lastSyncMillis");
                stopAudioAndServices(context);
            } else {
                // Keep ALL legacy fallback keys synced with one remaining alarm
                Iterator<String> keys = alarmsMap.keys();
                if (keys.hasNext()) {
                    JSONObject rem = alarmsMap.optJSONObject(keys.next());
                    if (rem != null) {
                        editor.putBoolean("isArmed", true)
                                .putString("trainNumber", rem.optString("trainNumber"))
                                .putString("trainName", rem.optString("trainName"))
                                .putString("stationCode", rem.optString("stationCode"))
                                .putString("stationName", rem.optString("stationName"))
                                .putString("platform", rem.optString("platform", ""))
                                .putString("expectedArrival", rem.optString("expectedArrival", ""))
                                .putString("scheduledTime", rem.optString("scheduledTime", ""))
                                .putString("journeyDate", rem.optString("journeyDate", ""))
                                .putString("backendUrl", sanitizeBackendUrl(rem.optString("backendUrl", "")))
                                .putFloat("distanceKm", (float) rem.optDouble("distanceKm", -1.0))
                                .putInt("triggerMinutes", rem.optInt("triggerMinutes"))
                                .putLong("targetTriggerMillis", rem.optLong("targetTriggerMillis"));
                    }
                }
            }
            editor.apply();
            Log.d(TAG, "Adaptive alarm cancelled for ID [" + alarmId + "]. Remaining active alarms: " + alarmsMap.length());
        }

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(getNotificationId(trainNumber, stationCode));
        }
    }

    public synchronized void cancelAllAlarms(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject alarmsMap = getAlarmsMap(prefs);

        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager != null) {
            Iterator<String> keys = alarmsMap.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                JSONObject obj = alarmsMap.optJSONObject(key);
                if (obj != null) {
                    String tn = obj.optString("trainNumber");
                    String sc = obj.optString("stationCode");
                    int alarmReq = getAlarmReqCode(tn, sc);
                    Intent ai = new Intent(context, AlarmReceiver.class);
                    PendingIntent piA = PendingIntent.getBroadcast(context, alarmReq, ai, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    alarmManager.cancel(piA);

                    Intent pwi = new Intent(context, AlarmReceiver.class);
                    pwi.setAction(AlarmReceiver.ACTION_PREWAKE);
                    PendingIntent piPw = PendingIntent.getBroadcast(context, getPreWakeReqCode(tn, sc), pwi, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    alarmManager.cancel(piPw);

                    int syncReq = getSyncReqCode(tn, sc);
                    Intent si = new Intent(context, AdaptiveSyncReceiver.class);
                    PendingIntent piS = PendingIntent.getBroadcast(context, syncReq, si, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    alarmManager.cancel(piS);
                }
            }

            Intent legacyIntent = new Intent(context, AlarmReceiver.class);
            PendingIntent piLegacy = PendingIntent.getBroadcast(context, 8801, legacyIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            alarmManager.cancel(piLegacy);
        }

        synchronized (SYNC_COORD_LOCK) {
            prefs.edit()
                    .putString(PREF_ALARMS_MAP, "{}")
                    .putBoolean("isArmed", false)
                    .remove("trainNumber")
                    .remove("trainName")
                    .remove("stationCode")
                    .remove("stationName")
                    .remove("platform")
                    .remove("triggerMinutes")
                    .remove("expectedArrival")
                    .remove("scheduledTime")
                    .remove("distanceKm")
                    .remove("journeyDate")
                    .remove("targetTriggerMillis")
                    .remove("lastSyncMillis")
                    .apply();
        }
        stopAudioAndServices(context);
        Log.d(TAG, "All adaptive alarms and sync listeners cancelled successfully.");
    }

    public void cancelAlarm(Context context) {
        cancelAllAlarms(context);
    }

    private void stopAudioAndServices(Context context) {
        try {
            Intent stopTracking = new Intent(context, AdaptiveTrackingService.class);
            context.stopService(stopTracking);
        } catch (Exception ignored) {}

        try {
            Intent stopService = new Intent(context, AlarmForegroundService.class);
            context.stopService(stopService);
        } catch (Exception ignored) {}

        AlarmSoundPlayer.getInstance().stopAlarm(context);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(AlarmReceiver.NOTIFICATION_ID);
            nm.cancel(AlarmForegroundService.NOTIFICATION_ID);
        }
    }

    public static JSONObject getAlarmsMap(SharedPreferences prefs) {
        String json = prefs.getString(PREF_ALARMS_MAP, null);
        if (json != null && !json.trim().isEmpty()) {
            try {
                return new JSONObject(json);
            } catch (Exception ignored) {}
        }
        JSONObject map = new JSONObject();
        if (prefs.getBoolean("isArmed", false)) {
            String tn = prefs.getString("trainNumber", "");
            String sc = prefs.getString("stationCode", "");
            if (!tn.isEmpty() && !sc.isEmpty()) {
                String id = buildAlarmId(tn, sc);
                try {
                    JSONObject legacy = new JSONObject();
                    legacy.put("id", id);
                    legacy.put("trainNumber", tn);
                    legacy.put("trainName", prefs.getString("trainName", "Train " + tn));
                    legacy.put("stationCode", sc);
                    legacy.put("stationName", prefs.getString("stationName", ""));
                    legacy.put("triggerMinutes", prefs.getInt("triggerMinutes", 30));
                    legacy.put("expectedArrival", prefs.getString("expectedArrival", ""));
                    legacy.put("journeyDate", prefs.getString("journeyDate", ""));
                    legacy.put("backendUrl", prefs.getString("backendUrl", ""));
                    legacy.put("targetTriggerMillis", prefs.getLong("targetTriggerMillis", 0L));
                    legacy.put("lastSyncMillis", prefs.getLong("lastSyncMillis", 0L));
                    map.put(id, legacy);
                } catch (Exception ignored) {}
            }
        }
        return map;
    }

    public List<JSONObject> getActiveAlarms(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject map = getAlarmsMap(prefs);
        List<JSONObject> list = new ArrayList<>();
        Iterator<String> keys = map.keys();
        while (keys.hasNext()) {
            JSONObject obj = map.optJSONObject(keys.next());
            if (obj != null) {
                list.add(obj);
            }
        }
        return list;
    }

    public static String formatDelayHoursAndMinutes(int delayMinutes) {
        if (delayMinutes <= 0) {
            return "On Time";
        }
        if (delayMinutes < 60) {
            return delayMinutes + " mins late";
        }
        int hrs = delayMinutes / 60;
        int mins = delayMinutes % 60;
        if (mins == 0) {
            return hrs + (hrs > 1 ? " hrs late" : " hr late");
        }
        return hrs + (hrs > 1 ? " hrs " : " hr ") + mins + " mins late";
    }

    public void postScheduleShiftNotification(
            Context context,
            String trainNumber,
            String stationName,
            long newTriggerMillis,
            int delayMinutes,
            double remainingKm,
            int triggerMinutes
    ) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        createSyncChannel(nm);

        String formattedTime = formatTargetDateTime(newTriggerMillis);
        String delayText = formatDelayHoursAndMinutes(delayMinutes);

        String title = "🚆 Train " + trainNumber + " time updated";
        String body;
        if (triggerMinutes == 0) {
            String distPart = remainingKm >= 0.0 ? String.format(Locale.getDefault(), "%.1f km away", remainingKm) : "Getting close";
            body = "Train is " + distPart + " (" + delayText + "). Expected time changed to " + formattedTime + " for " + stationName + ". Alarm rings when you reach.";
        } else {
            body = "Train is " + delayText + ". Your wake-up alarm moved to " + formattedTime + " for " + stationName + ".";
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, SYNC_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true);

        nm.notify(SYNC_CHANNEL_ID.hashCode() + ((trainNumber != null ? trainNumber : "").hashCode() & 0x7fff) % 1000, builder.build());
    }

    public void postScheduleShiftNotification(
            Context context,
            String trainNumber,
            String stationName,
            long newTriggerMillis,
            int delayMinutes
    ) {
        postScheduleShiftNotification(context, trainNumber, stationName, newTriggerMillis, delayMinutes, -1.0, 30);
    }

    /**
     * Unified far-distance + approach polling cadence (whichever is closer between time and remaining distance wins).
     * Floored at 2 minutes (120s) to align with the backend's 120s RailRadar live cache and avoid redundant wakeups.
     */
    public static long computeAdaptivePollIntervalMillis(long remainingToTargetMillis, double remainingKm, boolean isLandmarkPastTarget) {
        long interval;
        if (isLandmarkPastTarget && remainingToTargetMillis <= 0) {
            interval = remainingKm > 0 ? (60 * 60 * 1000L) : (2 * 60 * 1000L);
        } else if (remainingToTargetMillis <= (15 * 60 * 1000L)) {
            interval = 2 * 60 * 1000L;
        } else if (remainingToTargetMillis <= (30 * 60 * 1000L)) {
            interval = 3 * 60 * 1000L;
        } else if (remainingToTargetMillis <= (60 * 60 * 1000L)) {
            interval = 5 * 60 * 1000L;
        } else if (remainingToTargetMillis <= (2 * 60 * 60 * 1000L)) {
            interval = 10 * 60 * 1000L;
        } else if (remainingToTargetMillis <= (4 * 60 * 60 * 1000L)) {
            interval = 20 * 60 * 1000L;
        } else if (remainingToTargetMillis <= (8 * 60 * 60 * 1000L)) {
            interval = 45 * 60 * 1000L;
        } else {
            interval = 60 * 60 * 1000L;
        }

        if (remainingKm > 0) {
            if (remainingKm <= 12.0) {
                interval = Math.min(interval, 2 * 60 * 1000L);
            } else if (remainingKm <= 25.0) {
                interval = Math.min(interval, 3 * 60 * 1000L);
            } else if (remainingKm <= 40.0) {
                interval = Math.min(interval, 5 * 60 * 1000L);
            } else if (remainingKm <= 80.0) {
                interval = Math.min(interval, 10 * 60 * 1000L);
            } else if (remainingKm <= 160.0) {
                interval = Math.min(interval, 20 * 60 * 1000L);
            }
        }
        return Math.max(2 * 60 * 1000L, interval);
    }

    /**
     * Aligns phone poll wakeups to shared wall-clock grid slots (+5s..+25s per-device jitter)
     * so multiple users tracking the same train land inside the same 2-minute backend train:live window.
     */
    public static long computeClockAlignedTriggerAt(long nowMillis, long rawDelayMillis, long deviceOffsetMs) {
        if (rawDelayMillis <= 0L) {
            return nowMillis;
        }
        long gridMs;
        if (rawDelayMillis >= 45 * 60 * 1000L) {
            gridMs = 15 * 60 * 1000L; // :00, :15, :30, :45
        } else if (rawDelayMillis >= 10 * 60 * 1000L) {
            gridMs = 10 * 60 * 1000L; // :00, :10, :20, :30, :40, :50
        } else if (rawDelayMillis >= 5 * 60 * 1000L) {
            gridMs = 5 * 60 * 1000L;  // :00, :05, :10, ...
        } else {
            gridMs = 2 * 60 * 1000L;  // :00, :02, :04, ... (matches 2-min train:live TTL)
        }
        long boundedOffset = ((deviceOffsetMs % 20_000L) + 20_000L) % 20_000L + 5_000L;
        long rawTarget = nowMillis + rawDelayMillis;
        long slotIndex = Math.round((double) (rawTarget - boundedOffset) / gridMs);
        long aligned = slotIndex * gridMs + boundedOffset;
        long minAllowed = nowMillis + Math.max(2 * 60 * 1000L, rawDelayMillis / 2L);
        while (aligned < minAllowed) {
            aligned += gridMs;
        }
        return aligned;
    }

    public static long getOrCreateSyncJitterOffsetMs(Context context) {
        if (context == null) {
            return 5_000L;
        }
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        long stored = prefs.getLong("syncJitterOffsetMs", -1L);
        if (stored >= 0L && stored < 20_000L) {
            return stored;
        }
        long created = java.util.concurrent.ThreadLocalRandom.current().nextLong(20_000L);
        prefs.edit().putLong("syncJitterOffsetMs", created).apply();
        return created;
    }

    public static long alignDelayToSharedClockGrid(Context context, long nowMillis, long rawDelayMillis) {
        if (rawDelayMillis <= 0L) {
            return rawDelayMillis;
        }
        long offset = getOrCreateSyncJitterOffsetMs(context);
        return Math.max(2 * 60 * 1000L, computeClockAlignedTriggerAt(nowMillis, rawDelayMillis, offset) - nowMillis);
    }

    /**
     * Conservative distance-based approach ETA when a train is delayed past its earlier expected arrival clock time.
     */
    public static long estimateDynamicEtaMillis(double remainingKm) {
        if (remainingKm <= 0) {
            return 2 * 60 * 1000L;
        }
        long mins = Math.max(2L, Math.round((remainingKm / 45.0) * 60.0));
        return mins * 60 * 1000L;
    }

    /**
     * Returns true if rawTime parses to a recent clock time already in the past (> 60s ago, within 12h).
     */
    public static boolean isClockTimeInRecentPast(String rawTime) {
        long parsed = parseClockTimeToMillis(rawTime);
        if (parsed <= 0) return false;
        long now = System.currentTimeMillis();
        return parsed < (now - 60_000L) && (now - parsed) < (12 * 60 * 60 * 1000L);
    }

    /**
     * Parses 24h ("00:00", "24:00"), 12h ("12:00 AM", "11:45 PM"), or ISO timestamps ("2026-12-04T00:00:00+05:30")
     * into normalized 24-hour [hour, minute], or null if unparseable.
     */
    private static int[] parseHourMinute(String timeStr) {
        if (timeStr == null || timeStr.trim().isEmpty() || timeStr.equalsIgnoreCase("null")) {
            return null;
        }
        try {
            String clean = timeStr.trim().toUpperCase(Locale.US);
            if (clean.contains("T")) {
                int tIdx = clean.indexOf('T');
                clean = clean.substring(tIdx + 1);
                int tzPlus = clean.indexOf('+');
                if (tzPlus > 0) clean = clean.substring(0, tzPlus);
                int tzMinus = clean.indexOf('-');
                if (tzMinus > 0) clean = clean.substring(0, tzMinus);
                int zIdx = clean.indexOf('Z');
                if (zIdx > 0) clean = clean.substring(0, zIdx);
            }
            boolean isAm = clean.contains("AM");
            boolean isPm = clean.contains("PM");
            clean = clean.replace("AM", "").replace("PM", "").trim();

            String[] parts = clean.split(":");
            if (parts.length < 2) return null;
            int hour = Integer.parseInt(parts[0].replaceAll("[^0-9]", ""));
            String minDigits = parts[1].replaceAll("[^0-9]", "");
            if (minDigits.isEmpty()) return null;
            int min = Integer.parseInt(minDigits.substring(0, Math.min(2, minDigits.length())));

            if (isAm) {
                if (hour == 12) hour = 0;
            } else if (isPm) {
                if (hour >= 1 && hour < 12) hour += 12;
            }
            if (hour == 24) hour = 0;
            if (hour < 0 || hour > 23 || min < 0 || min > 59) return null;
            return new int[]{hour, min};
        } catch (Exception e) {
            return null;
        }
    }

    public static String formatTimeClean(String rawTime) {
        if (rawTime == null || rawTime.trim().isEmpty()) {
            return "Scheduled";
        }
        long isoMs = parseIsoInstantMillis(rawTime);
        if (isoMs > 0) {
            SimpleDateFormat sdf = new SimpleDateFormat("hh:mm a", Locale.getDefault());
            sdf.setTimeZone(IST_TZ);
            return sdf.format(new Date(isoMs));
        }
        int[] hm = parseHourMinute(rawTime);
        if (hm != null) {
            Calendar c = Calendar.getInstance(IST_TZ);
            c.set(Calendar.HOUR_OF_DAY, hm[0]);
            c.set(Calendar.MINUTE, hm[1]);
            SimpleDateFormat sdf = new SimpleDateFormat("hh:mm a", Locale.getDefault());
            sdf.setTimeZone(IST_TZ);
            return sdf.format(c.getTime());
        }
        Log.w(TAG, "formatTimeClean fallback: " + rawTime);
        return rawTime.trim();
    }

    private static long parseIsoInstantMillis(String raw) {
        if (raw == null) return 0L;
        String s = raw.trim();
        if (!s.contains("T")) return 0L;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (s.endsWith("Z") || s.matches(".*[+-]\\d{2}:?\\d{2}$")) {
                    return java.time.OffsetDateTime.parse(s).toInstant().toEpochMilli();
                }
            }
            // Fallback for API 24-25 ISO timestamps with offset/Z
            if (s.endsWith("Z")) {
                SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
                f.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
                Date d = f.parse(s.replaceAll("\\.\\d+Z$", "Z"));
                return d != null ? d.getTime() : 0L;
            }
            if (s.matches(".*[+-]\\d{2}:\\d{2}$")) {
                String compact = s.replaceAll("\\.\\d+", "").replaceAll("([+-]\\d{2}):(\\d{2})$", "$1$2");
                SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssZ", Locale.US);
                Date d = f.parse(compact);
                return d != null ? d.getTime() : 0L;
            }
        } catch (Exception ignored) {}
        return 0L;
    }

    public void postTelemetryStatusNotification(
            Context context,
            String trainNumber,
            String stationName,
            String stationCode,
            int delayMinutes,
            String expectedArrival,
            long targetTriggerMillis,
            long nextSyncMillis,
            double remainingKm,
            int triggerMinutes
    ) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        createTelemetryChannel(nm);

        SimpleDateFormat timeFmt = new SimpleDateFormat("hh:mm a", Locale.getDefault());
        timeFmt.setTimeZone(IST_TZ);
        String alarmTimeStr = formatTargetDateTime(targetTriggerMillis);
        String nextSyncStr = formatTargetDateTime(nextSyncMillis);
        String checkedNowStr = timeFmt.format(new Date());

        String cleanArrival = (expectedArrival != null && (expectedArrival.contains(",") || expectedArrival.contains("Dec") || expectedArrival.contains("Jan") || expectedArrival.contains("Feb") || expectedArrival.contains("Mar") || expectedArrival.contains("Apr") || expectedArrival.contains("May") || expectedArrival.contains("Jun") || expectedArrival.contains("Jul") || expectedArrival.contains("Aug") || expectedArrival.contains("Sep") || expectedArrival.contains("Oct") || expectedArrival.contains("Nov")))
                ? expectedArrival.trim()
                : formatTimeClean(expectedArrival);
        String delayText = formatDelayHoursAndMinutes(delayMinutes);
        String title = "🚆 Train " + trainNumber + " • " + stationCode + " (" + delayText + ")";
        String summary;
        String detailNote = "";
        if (triggerMinutes == 0) {
            String distPart = remainingKm >= 0.0 ? String.format(Locale.getDefault(), "%.1f km left", remainingKm) : "At station";
            if (remainingKm > 1.0 && isClockTimeInRecentPast(expectedArrival)) {
                String dynamicEta = timeFmt.format(new Date(System.currentTimeMillis() + estimateDynamicEtaMillis(remainingKm)));
                summary = distPart + " • Reaching ~" + dynamicEta;
                detailNote = " (later than " + cleanArrival + ")";
            } else {
                summary = distPart + " • Reaching " + cleanArrival;
            }
        } else {
            summary = "Reaching " + cleanArrival + " • Alarm at " + alarmTimeStr;
        }

        String fullBody = summary + "\n"
                + delayText + detailNote + " • Updated " + checkedNowStr + " • Next update " + nextSyncStr;

        Intent showIntent = new Intent(context, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(context, 9091, showIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, TELEMETRY_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_popup_sync)
                .setContentTitle(title)
                .setContentText(summary)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(fullBody))
                .setContentIntent(pi)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);

        nm.notify(getNotificationId(trainNumber, stationCode), builder.build());
    }

    public void postTelemetryStatusNotification(
            Context context,
            String trainNumber,
            String stationName,
            String stationCode,
            int delayMinutes,
            String expectedArrival,
            long targetTriggerMillis,
            long nextSyncMillis
    ) {
        postTelemetryStatusNotification(context, trainNumber, stationName, stationCode, delayMinutes, expectedArrival, targetTriggerMillis, nextSyncMillis, -1.0, 30);
    }

    private void createSyncChannel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    SYNC_CHANNEL_ID,
                    "RailTrack Schedule Updates",
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Notices when major train delays shift your wake-up alarm time");
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        }
    }

    private void createTelemetryChannel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    TELEMETRY_CHANNEL_ID,
                    "RailTrack Live Distance Updates",
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Silent background live distance & ETA card visible on the lock screen without waking the screen");
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        }
    }

    public static boolean isNetworkAvailable(Context context) {
        if (context == null) return false;
        try {
            ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Network active = cm.getActiveNetwork();
                if (active == null) return false;
                NetworkCapabilities caps = cm.getNetworkCapabilities(active);
                return caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
            } else {
                NetworkInfo info = cm.getActiveNetworkInfo();
                return info != null && info.isConnected();
            }
        } catch (Exception e) {
            return true;
        }
    }

    public static void markSyncOutcome(Context context, String alarmId, boolean success) {
        if (context == null || alarmId == null || alarmId.isEmpty()) return;
        try {
            synchronized (SYNC_COORD_LOCK) {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                JSONObject alarmsMap = getAlarmsMap(prefs);
                JSONObject obj = alarmsMap.optJSONObject(alarmId);
                if (obj != null) {
                    long now = System.currentTimeMillis();
                    obj.put("lastSyncFailed", !success);
                    if (success) {
                        obj.put("lastSuccessfulSyncMillis", now);
                    }
                    alarmsMap.put(alarmId, obj);
                    prefs.edit().putString(PREF_ALARMS_MAP, alarmsMap.toString()).apply();
                }
            }
        } catch (Exception ignored) {}
    }

    public static void stampOfflineGpsHandled(Context context, String alarmId) {
        if (context == null || alarmId == null || alarmId.isEmpty()) return;
        try {
            synchronized (SYNC_COORD_LOCK) {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                JSONObject alarmsMap = getAlarmsMap(prefs);
                JSONObject obj = alarmsMap.optJSONObject(alarmId);
                if (obj != null) {
                    obj.put("lastOfflineGpsHandledMillis", System.currentTimeMillis());
                    alarmsMap.put(alarmId, obj);
                    prefs.edit().putString(PREF_ALARMS_MAP, alarmsMap.toString()).apply();
                }
            }
        } catch (Exception ignored) {}
    }

    public static long computeOfflineRetryDelayMillis(long targetTriggerMillis) {
        long now = System.currentTimeMillis();
        long remaining = targetTriggerMillis > 0L ? (targetTriggerMillis - now) : 0L;
        if (remaining > 4 * 60 * 60 * 1000L) {
            return 15 * 60 * 1000L;
        }
        if (remaining > 60 * 60 * 1000L) {
            return 5 * 60 * 1000L;
        }
        return 3 * 60 * 1000L;
    }

    public static long computeOriginWaitDelayMillis(long millisUntilOriginDeparture) {
        long sleepUntilOriginWindow = millisUntilOriginDeparture - (30 * 60 * 1000L);
        if (millisUntilOriginDeparture > 6 * 60 * 60 * 1000L) {
            return Math.min(4 * 60 * 60 * 1000L, Math.max(90 * 60 * 1000L, sleepUntilOriginWindow));
        }
        return Math.min(90 * 60 * 1000L, Math.max(30 * 60 * 1000L, sleepUntilOriginWindow));
    }

    public static String formatTargetDateTime(long targetMillis) {
        long now = System.currentTimeMillis();
        Calendar cNow = Calendar.getInstance(IST_TZ);
        cNow.setTimeInMillis(now);
        Calendar cTarget = Calendar.getInstance(IST_TZ);
        cTarget.setTimeInMillis(targetMillis);
        boolean sameDay = cNow.get(Calendar.YEAR) == cTarget.get(Calendar.YEAR)
                && cNow.get(Calendar.DAY_OF_YEAR) == cTarget.get(Calendar.DAY_OF_YEAR);
        String pattern = (!sameDay && Math.abs(targetMillis - now) >= 12 * 60 * 60 * 1000L)
                ? "dd MMM, hh:mm a"
                : "hh:mm a";
        SimpleDateFormat fmt = new SimpleDateFormat(pattern, Locale.getDefault());
        fmt.setTimeZone(IST_TZ);
        return fmt.format(new Date(targetMillis));
    }

    /**
     * Parses a clock time anchored to an explicit IST journeyDate (yyyy-MM-dd) + 0-based dayOffset.
     * Returns 0L if timeStr cannot be parsed; falls back to parseClockTimeToMillis when journeyDate/dayOffset missing.
     */
    public static long parseTimeWithJourneyDateToMillis(String timeStr, String journeyDate, int dayOffset) {
        long isoMs = parseIsoInstantMillis(timeStr);
        if (isoMs > 0L) {
            return isoMs;
        }
        int[] hm = parseHourMinute(timeStr);
        if (hm == null) return 0L;

        if (journeyDate != null) {
            String jd = journeyDate.trim();
            if (jd.length() >= 10) {
                jd = jd.substring(0, 10);
            }
            if (jd.matches("\\d{4}-\\d{2}-\\d{2}") && dayOffset >= 0) {
                try {
                    int year = Integer.parseInt(jd.substring(0, 4));
                    int month = Integer.parseInt(jd.substring(5, 7));
                    int day = Integer.parseInt(jd.substring(8, 10));
                    Calendar cal = Calendar.getInstance(IST_TZ);
                    cal.clear();
                    cal.set(year, month - 1, day, hm[0], hm[1], 0);
                    cal.set(Calendar.MILLISECOND, 0);
                    cal.add(Calendar.DAY_OF_YEAR, dayOffset);
                    return cal.getTimeInMillis();
                } catch (Exception ignored) {}
            }
        }
        return parseClockTimeToMillis(timeStr);
    }

    /**
     * Resolves absolute expected arrival millis using journeyDate + arrivalDayOffset while handling
     * midnight rollover (e.g. 23:45 + 90m -> 01:15 next day) and multi-day fog delays cleanly.
     */
    public static long resolveExpectedArrivalMillis(
            String liveArrival,
            String scheduledTime,
            int delayMinutes,
            String journeyDate,
            int dayOffset
    ) {
        boolean hasLive = liveArrival != null && !liveArrival.trim().isEmpty() && !liveArrival.equalsIgnoreCase("null");
        boolean hasSched = scheduledTime != null && !scheduledTime.trim().isEmpty() && !scheduledTime.equalsIgnoreCase("null");

        long schedBase = hasSched ? parseTimeWithJourneyDateToMillis(scheduledTime, journeyDate, dayOffset) : 0L;
        if (hasLive) {
            long isoLive = parseIsoInstantMillis(liveArrival);
            if (isoLive > 0L) {
                return isoLive;
            }
            long liveMs = parseTimeWithJourneyDateToMillis(liveArrival, journeyDate, dayOffset);
            if (liveMs > 0L && schedBase > 0L) {
                long approxExpected = schedBase + (delayMinutes * 60 * 1000L);
                final long DAY_MS = 24L * 60L * 60L * 1000L;
                while (liveMs < approxExpected - (DAY_MS / 2L)) {
                    liveMs += DAY_MS;
                }
                while (liveMs > approxExpected + (DAY_MS / 2L)) {
                    liveMs -= DAY_MS;
                }
            }
            return liveMs;
        }
        if (schedBase > 0L) {
            return schedBase + (delayMinutes * 60 * 1000L);
        }
        return 0L;
    }

    /**
     * Parse static clock timetable time (e.g. "03:02", "12:00 AM", or ISO) into absolute epoch milliseconds
     * without clamping to System.currentTimeMillis().
     */
    public static long parseClockTimeToMillis(String timeStr) {
        long isoMs = parseIsoInstantMillis(timeStr);
        if (isoMs > 0L) {
            return isoMs;
        }
        int[] hm = parseHourMinute(timeStr);
        if (hm == null) return 0L;

        Calendar cal = Calendar.getInstance(IST_TZ);
        cal.set(Calendar.HOUR_OF_DAY, hm[0]);
        cal.set(Calendar.MINUTE, hm[1]);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);

        long millis = cal.getTimeInMillis();
        long now = System.currentTimeMillis();

        // Only roll forward if the clock time is > 2h in the past (next day's arrival).
        // Never subtract 24h for arrivals > 12h ahead (fixes 10:00 AM -> 11:30 PM firing 12h+ early!).
        if (millis < (now - 2 * 60 * 60 * 1000L)) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
            millis = cal.getTimeInMillis();
        }
        return millis;
    }

    public static long calculateTriggerMillis(String timeStr, int triggerMinutes, String journeyDate, int dayOffset) {
        long arrivalMillis = 0L;
        boolean hasExplicitDate = journeyDate != null && journeyDate.trim().length() >= 10
                && journeyDate.trim().substring(0, 10).matches("\\d{4}-\\d{2}-\\d{2}") && dayOffset >= 0;
        if (hasExplicitDate) {
            arrivalMillis = parseTimeWithJourneyDateToMillis(timeStr, journeyDate, dayOffset);
            if (arrivalMillis > 0L) {
                long now = System.currentTimeMillis();
                long targetTrigger = arrivalMillis - (triggerMinutes * 60 * 1000L);
                if (targetTrigger <= now && arrivalMillis > now) {
                    return now + 5000L;
                }
                return Math.max(now + 10000L, targetTrigger);
            }
        }
        return calculateTriggerMillis(timeStr, triggerMinutes);
    }

    public static long calculateTriggerMillis(String timeStr, int triggerMinutes) {
        long isoMs = parseIsoInstantMillis(timeStr);
        long now = System.currentTimeMillis();
        if (isoMs > 0L) {
            long target = isoMs - (triggerMinutes * 60 * 1000L);
            if (target <= now && isoMs > now) {
                return now + 5000L;
            }
            return Math.max(now + 10000L, target);
        }
        int[] hm = parseHourMinute(timeStr);
        if (hm == null) {
            if (timeStr == null || timeStr.trim().isEmpty() || timeStr.equalsIgnoreCase("null")) {
                return 0L;
            }
            Log.w(TAG, "Failed parsing arrival time '" + timeStr + "', fallback to default countdown");
            return now + (triggerMinutes * 60 * 1000L);
        }

        Calendar cal = Calendar.getInstance(IST_TZ);
        cal.set(Calendar.HOUR_OF_DAY, hm[0]);
        cal.set(Calendar.MINUTE, hm[1]);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);

        long arrivalMillis = cal.getTimeInMillis();

        // If parsed arrival time was more than 30 mins ago today, it refers to tomorrow
        if (arrivalMillis < (now - 30 * 60 * 1000L)) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
            arrivalMillis = cal.getTimeInMillis();
        }

        // Target trigger time is (arrival - advance warning minutes)
        long targetTrigger = arrivalMillis - (triggerMinutes * 60 * 1000L);

        // If train is arriving sooner than the trigger window (or running early), trigger immediately (in 5s)
        if (targetTrigger <= now && arrivalMillis > now) {
            return now + 5000L;
        }

        return Math.max(now + 10000L, targetTrigger);
    }

    public void postAwakeConfirmationNotification(Context context, String trainNumber, String stationName, String stationCode) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        createSyncChannel(nm);

        String targetStation = (stationName != null && !stationName.trim().isEmpty())
                ? stationName.trim()
                : ((stationCode != null && !stationCode.trim().isEmpty()) ? stationCode.trim() : "your station");
        String trainPart = (trainNumber != null && !trainNumber.trim().isEmpty())
                ? " (Train " + trainNumber.trim() + ")"
                : "";

        String title = "✅ You're Awake • Alarm Stopped";
        String body = "Alarm turned off for " + targetStation + trainPart + ". Have a safe trip!";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, SYNC_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true);

        nm.notify(7799, builder.build());
    }

    public static class OfflineGpsEvalResult {
        public boolean handled = false;
        public boolean shouldRingNow = false;
        public double remainingKm = -1.0;
        public double interpolatedDistKm = -1.0;
        public double speedKmph = 0.0;
        public long newTargetMillis = 0L;
        public long nextPollMs = 180_000L;
        public String etaClockStr = "";
    }

    private static double haversineKmJava(double lat1, double lng1, double lat2, double lng2) {
        final double R = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2.0) * Math.sin(dLat / 2.0)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLng / 2.0) * Math.sin(dLng / 2.0);
        return R * 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a));
    }

    /**
     * Evaluates an active train alarm purely using phone GPS + cached train route geometry (0 backend API calls),
     * designed to work even in Android Doze mode via AlarmManager/ForegroundService when "I am in train" is active.
     */
    public OfflineGpsEvalResult evaluateOfflineGpsForAlarm(
            Context context,
            String trainNumber,
            String targetStationCode,
            int triggerMinutes,
            long currentTargetMillis
    ) {
        OfflineGpsEvalResult res = new OfflineGpsEvalResult();
        if (context == null || trainNumber == null || targetStationCode == null) return res;

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean("onboard_gps_mode_" + trainNumber.trim(), false)) {
            return res;
        }

        boolean hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!hasFine && !hasCoarse) {
            return res;
        }

        String routeJson = prefs.getString("route_coords_" + trainNumber.trim(), "");
        if (routeJson == null || routeJson.isEmpty()) {
            return res;
        }

        Location bestLoc = null;
        long now = System.currentTimeMillis();
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) {
                Location gpsLoc = null;
                try { gpsLoc = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER); } catch (Exception ignored) {}
                // Always prefer fresh satellite GPS_PROVIDER fix (<= 60s) so cell-tower/passive fixes
                // never overwrite real Doppler speed with null/0 km/h.
                if (gpsLoc != null && (now - gpsLoc.getTime()) <= 60_000L) {
                    bestLoc = gpsLoc;
                } else {
                    for (String prov : new String[]{ LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER }) {
                        try {
                            Location cand = lm.getLastKnownLocation(prov);
                            if (cand != null && (bestLoc == null || cand.getTime() > bestLoc.getTime())) {
                                bestLoc = cand;
                            }
                        } catch (Exception ignored) {}
                    }
                }
            }
        } catch (Exception ignored) {}

        // If GPS fix is missing or older than 12 minutes, fall back cleanly so alarms never stall silently
        if (bestLoc == null || (now - bestLoc.getTime()) > 12 * 60 * 1000L) {
            return res;
        }

        try {
            JSONArray arr = new JSONArray(routeJson);
            if (arr.length() < 2) return res;

            double userLat = bestLoc.getLatitude();
            double userLng = bestLoc.getLongitude();
            double targetDistKm = -1.0;

            int bestSegIdx = 0;
            double bestT = 0.0;
            double bestDistFromTrackKm = Double.MAX_VALUE;

            for (int i = 0; i < arr.length(); i++) {
                JSONObject st = arr.optJSONObject(i);
                if (st == null) continue;
                if (targetStationCode.equalsIgnoreCase(st.optString("code", ""))) {
                    targetDistKm = st.optDouble("distanceKm", -1.0);
                }
            }
            if (targetDistKm <= 0) return res;

            for (int i = 0; i < arr.length() - 1; i++) {
                JSONObject a = arr.optJSONObject(i);
                JSONObject b = arr.optJSONObject(i + 1);
                if (a == null || b == null) continue;
                double latA = a.optDouble("lat", Double.NaN);
                double lngA = a.optDouble("lng", Double.NaN);
                double latB = b.optDouble("lat", Double.NaN);
                double lngB = b.optDouble("lng", Double.NaN);
                if (Double.isNaN(latA) || Double.isNaN(lngA) || Double.isNaN(latB) || Double.isNaN(lngB)) continue;

                double cosLat = Math.cos(Math.toRadians((latA + latB) * 0.5));
                double ax = lngA * cosLat;
                double ay = latA;
                double bx = lngB * cosLat;
                double by = latB;
                double px = userLng * cosLat;
                double py = userLat;
                double dx = bx - ax;
                double dy = by - ay;
                double len2 = dx * dx + dy * dy;
                double t = len2 > 1e-10 ? Math.max(0.0, Math.min(1.0, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0.0;

                double pLat = latA + t * (latB - latA);
                double pLng = lngA + t * (lngB - lngA);
                double dKm = haversineKmJava(userLat, userLng, pLat, pLng);
                if (dKm < bestDistFromTrackKm) {
                    bestDistFromTrackKm = dKm;
                    bestSegIdx = i;
                    bestT = t;
                }
            }

            // If user GPS is > 35 km off the railway track, don't override server tracking
            if (bestDistFromTrackKm > 35.0) {
                return res;
            }

            JSONObject segA = arr.optJSONObject(bestSegIdx);
            JSONObject segB = arr.optJSONObject(Math.min(arr.length() - 1, bestSegIdx + 1));
            double dA = segA != null ? segA.optDouble("distanceKm", 0.0) : 0.0;
            double dB = segB != null ? segB.optDouble("distanceKm", dA) : dA;
            double interpDistKm = dA + bestT * Math.max(0.0, dB - dA);
            double remainingKm = Math.max(0.0, targetDistKm - interpDistKm);
            double speedKmph = bestLoc.hasSpeed() ? (bestLoc.getSpeed() * 3.6) : 0.0;
            double effSpeed = speedKmph >= 12.0 ? Math.min(130.0, speedKmph) : 45.0;

            long etaMs = Math.round((remainingKm / effSpeed) * 3600_000.0);
            long newTargetMillis = now + etaMs - (triggerMinutes * 60_000L);
            boolean shouldRing = remainingKm <= 1.2
                    || (triggerMinutes == 0 && remainingKm <= 2.2)
                    || (triggerMinutes > 0 && etaMs <= (triggerMinutes * 60_000L));

            SimpleDateFormat tf = new SimpleDateFormat("hh:mm a", Locale.getDefault());
            res.handled = true;
            res.shouldRingNow = shouldRing;
            res.remainingKm = remainingKm;
            res.interpolatedDistKm = interpDistKm;
            res.speedKmph = speedKmph;
            res.newTargetMillis = newTargetMillis > 0 ? newTargetMillis : currentTargetMillis;
            res.nextPollMs = computeAdaptivePollIntervalMillis(Math.max(0L, res.newTargetMillis - now), remainingKm, triggerMinutes == 0);
            res.etaClockStr = tf.format(new Date(now + etaMs));
            return res;
        } catch (Exception e) {
            Log.w(TAG, "Offline GPS evaluation error: " + e.getMessage());
            return res;
        }
    }
}
