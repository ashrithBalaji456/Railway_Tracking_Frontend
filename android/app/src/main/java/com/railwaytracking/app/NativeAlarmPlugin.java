package com.railwaytracking.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.File;
import java.io.FileOutputStream;

@CapacitorPlugin(
    name = "NativeAlarm",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "notifications",
            strings = {
                Manifest.permission.POST_NOTIFICATIONS
            }
        )
    }
)
public class NativeAlarmPlugin extends Plugin {

    private volatile Location latestNativeLocation;
    private LocationListener nativeLocationListener;
    private static final long MAX_CUSTOM_AUDIO_BYTES = 10L * 1024L * 1024L;
    private final java.util.concurrent.ExecutorService ioExecutor = java.util.concurrent.Executors.newSingleThreadExecutor();

    public NativeAlarmPlugin() {
        super();
    }

    @Override
    protected void handleOnDestroy() {
        try {
            if (nativeLocationListener != null) {
                LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
                if (lm != null) {
                    lm.removeUpdates(nativeLocationListener);
                }
                nativeLocationListener = null;
            }
        } catch (Exception ignored) {}
        ioExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    private static final String TAG = "NativeAlarmPlugin";
    private static final int ALARM_REQ_CODE = 8801;

    @PluginMethod
    public void scheduleExactAlarm(PluginCall call) {
        Integer seconds = call.getInt("seconds");
        if (seconds == null || seconds <= 0) {
            seconds = 120; // 2 minutes default
        }
        String title = call.getString("title", "🌅 RailTrack Wake-Up Alarm!");
        String body = call.getString("body", "Train departure alert! Tap to open and silence.");

        Context context = getContext();
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);

        if (alarmManager == null) {
            call.reject("AlarmManager service not available");
            return;
        }

        // Check exact alarm permission on Android 12+ (API 31+) safely
        boolean exactAlarmGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (!alarmManager.canScheduleExactAlarms()) {
                exactAlarmGranted = false;
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                } catch (Exception ignored) {}
            }
        }

        long triggerAtMillis = System.currentTimeMillis() + (seconds * 1000L);

        String trainNumber = call.getString("trainNumber", "12952");
        String trainName = call.getString("trainName", "");
        String stationName = call.getString("stationName", "");
        String stationCode = call.getString("stationCode", "NDLS");
        String platform = call.getString("platform", "");

        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.putExtra("title", title);
        intent.putExtra("body", body);
        intent.putExtra("trainNumber", trainNumber);
        intent.putExtra("trainName", trainName);
        intent.putExtra("stationName", stationName);
        intent.putExtra("stationCode", stationCode);
        intent.putExtra("platform", platform);
        intent.putExtra("triggerMinutes", Math.max(1, (int)(seconds / 60)));
        intent.putExtra("isTestAlarm", true);

        PendingIntent pendingIntent = PendingIntent.getBroadcast(
            context,
            ALARM_REQ_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = new Intent(context, MainActivity.class);
        showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        showIntent.putExtra("from_alarm", true);
        PendingIntent showPendingIntent = PendingIntent.getActivity(
            context,
            1001,
            showIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                AlarmManager.AlarmClockInfo alarmClockInfo = new AlarmManager.AlarmClockInfo(triggerAtMillis, showPendingIntent);
                alarmManager.setAlarmClock(alarmClockInfo, pendingIntent);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
            } else {
                alarmManager.setExact(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
            }

            Log.d(TAG, "Exact AlarmClock scheduled in " + seconds + " seconds (" + triggerAtMillis + " ms)");

            JSObject ret = new JSObject();
            ret.put("scheduled", true);
            ret.put("triggerAtMillis", triggerAtMillis);
            ret.put("seconds", seconds);
            call.resolve(ret);
        } catch (SecurityException se) {
            Log.e(TAG, "SecurityException scheduling exact alarm: " + se.getMessage());
            call.reject("Exact alarm permission required: " + se.getMessage());
        } catch (Exception e) {
            Log.e(TAG, "Exception scheduling alarm: " + e.getMessage());
            call.reject("Failed scheduling alarm: " + e.getMessage());
        }
    }

    @PluginMethod
    public void armAdaptiveStationAlarm(PluginCall call) {
        String trainNumber = call.getString("trainNumber");
        String stationCode = call.getString("stationCode");
        String stationName = call.getString("stationName", stationCode);
        Integer triggerMinutes = call.getInt("triggerMinutes", 30);
        String expectedArrival = call.getString("expectedArrival", "");
        String trainName = call.getString("trainName", "Train " + trainNumber);
        String journeyDate = call.getString("journeyDate", "");
        Integer arrivalDayOffset = call.getInt("arrivalDayOffset", -1);
        String backendUrl = call.getString("backendUrl", "https://railway-tracking-backend-gwa2.onrender.com");
        String platform = call.getString("platform", "");
        String backupEmail = call.getString("backupEmail", "");
        Double distanceKm = call.getDouble("distanceKm", -1.0);
        Double currentDistanceKm = call.getDouble("currentDistanceKm", -1.0);
        String scheduledTime = call.getString("scheduledTime", "");

        if (trainNumber == null || stationCode == null) {
            call.reject("trainNumber and stationCode are required");
            return;
        }

        Context context = getContext();

        // Immediately persist current live train distance so landmark alarms never trigger prematurely
        if (currentDistanceKm != null && currentDistanceKm > 0) {
            context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putFloat("lastKnownDistanceKm", currentDistanceKm.floatValue())
                    .apply();
        }

        // Persist full route station distances map for offline & real-time physical milestone resolution
        com.getcapacitor.JSObject stnDistances = call.getObject("stationDistances");
        if (stnDistances != null && stnDistances.length() > 0) {
            context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString("station_distances_" + trainNumber, stnDistances.toString())
                    .apply();
        }

        // Check exact alarm permission on Android 12+ safely
        boolean exactAlarmGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am != null && !am.canScheduleExactAlarms()) {
                exactAlarmGranted = false;
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                } catch (Exception ignored) {}
            }
        }

        AdaptiveAlarmManager.getInstance().armAlarm(
                context,
                trainNumber,
                trainName,
                stationCode,
                stationName,
                triggerMinutes,
                expectedArrival,
                journeyDate,
                AdaptiveAlarmManager.sanitizeBackendUrl(backendUrl),
                platform,
                backupEmail,
                distanceKm != null ? distanceKm : -1.0,
                currentDistanceKm != null ? currentDistanceKm : -1.0,
                scheduledTime != null ? scheduledTime : "",
                arrivalDayOffset != null ? arrivalDayOffset : -1
        );

        JSObject ret = new JSObject();
        ret.put("armed", true);
        ret.put("exactAlarmGranted", exactAlarmGranted);
        ret.put("trainNumber", trainNumber);
        ret.put("stationCode", stationCode);
        ret.put("triggerMinutes", triggerMinutes);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateCurrentDistance(PluginCall call) {
        Double dist = call.getDouble("distanceKm", -1.0);
        String trainNumber = call.getString("trainNumber", "");
        if (dist != null && dist > 0) {
            AdaptiveAlarmManager.putLastKnownDistanceKm(
                    getContext().getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE),
                    trainNumber,
                    dist
            );
        }
        JSObject ret = new JSObject();
        ret.put("updated", true);
        ret.put("distanceKm", dist);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAlarm(PluginCall call) {
        Context context = getContext();
        String trainNumber = call.getString("trainNumber");
        String stationCode = call.getString("stationCode");

        if (trainNumber != null && stationCode != null) {
            AdaptiveAlarmManager.getInstance().cancelAlarm(context, trainNumber, stationCode);
        } else {
            AdaptiveAlarmManager.getInstance().cancelAllAlarms(context);
        }

        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAdaptiveStationAlarm(PluginCall call) {
        Context context = getContext();
        String trainNumber = call.getString("trainNumber");
        String stationCode = call.getString("stationCode");

        if (trainNumber != null && stationCode != null) {
            AdaptiveAlarmManager.getInstance().cancelAlarm(context, trainNumber, stationCode);
        } else {
            AdaptiveAlarmManager.getInstance().cancelAllAlarms(context);
        }

        JSObject ret = new JSObject();
        ret.put("cancelled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getActiveAlarms(PluginCall call) {
        Context context = getContext();
        java.util.List<org.json.JSONObject> alarms = AdaptiveAlarmManager.getInstance().getActiveAlarms(context);
        com.getcapacitor.JSArray array = new com.getcapacitor.JSArray();
        for (org.json.JSONObject obj : alarms) {
            try {
                array.put(new JSObject(obj.toString()));
            } catch (Exception ignored) {}
        }
        JSObject ret = new JSObject();
        ret.put("alarms", array);
        call.resolve(ret);
    }

    @PluginMethod
    public void startCustomAudioUpload(PluginCall call) {
        if (AlarmSoundPlayer.getInstance().isPlaying()) {
            Log.w(TAG, "Cannot modify alarm audio file while alarm is actively ringing!");
            JSObject ret = new JSObject();
            ret.put("ready", false);
            ret.put("skipped", true);
            call.resolve(ret);
            return;
        }
        try {
            File tempFile = new File(getContext().getFilesDir(), "custom_alarm_sound.mp3.tmp");
            if (tempFile.exists()) {
                tempFile.delete();
            }
            boolean created = tempFile.createNewFile();
            Log.d(TAG, "Initialized custom alarm sound upload temp file: " + tempFile.getAbsolutePath() + " (created: " + created + ")");
            JSObject ret = new JSObject();
            ret.put("ready", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Failed initializing custom audio upload: " + e.getMessage());
            call.reject("Failed initializing custom audio upload: " + e.getMessage());
        }
    }

    @PluginMethod
    public void appendCustomAudioChunk(PluginCall call) {
        if (AlarmSoundPlayer.getInstance().isPlaying()) {
            Log.w(TAG, "Cannot append audio chunk while alarm is actively ringing!");
            JSObject ret = new JSObject();
            ret.put("saved", false);
            ret.put("skipped", true);
            call.resolve(ret);
            return;
        }
        String chunkBase64 = call.getString("chunk");
        Boolean isLast = call.getBoolean("isLast", false);

        final String chunkStr = chunkBase64 != null ? chunkBase64 : "";
        final boolean complete = Boolean.TRUE.equals(isLast);
        final Context ctx = getContext();

        ioExecutor.execute(() -> {
            File tempFile = new File(ctx.getFilesDir(), "custom_alarm_sound.mp3.tmp");
            try {
                if (!chunkStr.isEmpty()) {
                    byte[] chunkBytes = Base64.decode(chunkStr, Base64.DEFAULT);
                    if (tempFile.length() + chunkBytes.length > MAX_CUSTOM_AUDIO_BYTES) {
                        tempFile.delete();
                        call.reject("Custom alarm audio exceeds 10 MB limit");
                        return;
                    }
                    try (FileOutputStream fos = new FileOutputStream(tempFile, true)) {
                        fos.write(chunkBytes);
                        fos.flush();
                    }
                }

                if (complete) {
                    File targetFile = new File(ctx.getFilesDir(), "custom_alarm_sound.mp3");
                    if (targetFile.exists()) {
                        targetFile.delete();
                    }
                    boolean renamed = tempFile.renameTo(targetFile);
                    if (!renamed) {
                        try (java.io.FileInputStream fis = new java.io.FileInputStream(tempFile);
                             FileOutputStream fos = new FileOutputStream(targetFile)) {
                            byte[] buf = new byte[8192];
                            int r;
                            while ((r = fis.read(buf)) != -1) {
                                fos.write(buf, 0, r);
                            }
                            fos.flush();
                        }
                        tempFile.delete();
                    }
                    long finalSize = targetFile.length();
                    JSObject ret = new JSObject();
                    ret.put("saved", true);
                    ret.put("isComplete", true);
                    ret.put("path", targetFile.getAbsolutePath());
                    ret.put("size", finalSize);
                    call.resolve(ret);
                } else {
                    JSObject ret = new JSObject();
                    ret.put("saved", true);
                    ret.put("isComplete", false);
                    ret.put("currentSize", tempFile.length());
                    call.resolve(ret);
                }
            } catch (Exception e) {
                if (tempFile.exists()) tempFile.delete();
                Log.e(TAG, "Failed appending audio chunk: " + e.getMessage());
                call.reject("Failed appending chunk: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void setCustomAlarmAudio(PluginCall call) {
        if (AlarmSoundPlayer.getInstance().isPlaying()) {
            call.reject("Cannot replace custom alarm audio while alarm is ringing");
            return;
        }
        String base64Data = call.getString("base64");
        if (base64Data == null || base64Data.isEmpty()) {
            call.reject("base64 audio data required");
            return;
        }
        if ((base64Data.length() * 3L) / 4L > MAX_CUSTOM_AUDIO_BYTES) {
            call.reject("Custom alarm audio exceeds 10 MB limit");
            return;
        }
        final Context ctx = getContext();
        ioExecutor.execute(() -> {
            try {
                byte[] audioBytes = Base64.decode(base64Data, Base64.DEFAULT);
                File audioFile = new File(ctx.getFilesDir(), "custom_alarm_sound.mp3");
                try (FileOutputStream fos = new FileOutputStream(audioFile)) {
                    fos.write(audioBytes);
                    fos.flush();
                }
                JSObject ret = new JSObject();
                ret.put("saved", true);
                ret.put("path", audioFile.getAbsolutePath());
                ret.put("size", audioBytes.length);
                call.resolve(ret);
            } catch (Exception e) {
                Log.e(TAG, "Failed saving custom audio: " + e.getMessage());
                call.reject("Failed to save audio file: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void clearCustomAlarmAudio(PluginCall call) {
        try {
            File audioFile = new File(getContext().getFilesDir(), "custom_alarm_sound.mp3");
            if (audioFile.exists()) {
                audioFile.delete();
            }
            Log.d(TAG, "Cleared custom alarm audio; restored default ringtone");
            JSObject ret = new JSObject();
            ret.put("cleared", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed clearing custom audio: " + e.getMessage());
        }
    }

    @PluginMethod
    public void startAlarm(PluginCall call) {
        Context context = getContext();
        String title = call.getString("title", "🌅 RailTrack Wake-Up Alarm!");
        String body = call.getString("body", "Train departure alert is ringing!");
        String trainNumber = call.getString("trainNumber", "");
        String trainName = call.getString("trainName", "");
        String stationName = call.getString("stationName", "");
        String stationCode = call.getString("stationCode", "");
        String platform = call.getString("platform", "");
        String backupEmail = call.getString("backupEmail", "");
        Double distanceKm = call.getDouble("distanceKm", -1.0);
        String scheduledTime = call.getString("scheduledTime", "");
        int triggerMinutes = call.getInt("triggerMinutes", 30);

        Intent serviceIntent = new Intent(context, AlarmForegroundService.class);
        serviceIntent.putExtra("title", title);
        serviceIntent.putExtra("body", body);
        serviceIntent.putExtra("trainNumber", trainNumber);
        serviceIntent.putExtra("trainName", trainName);
        serviceIntent.putExtra("stationCode", stationCode);
        serviceIntent.putExtra("backupEmail", backupEmail);
        serviceIntent.putExtra("stationName", stationName);
        serviceIntent.putExtra("platform", platform);
        serviceIntent.putExtra("triggerMinutes", triggerMinutes);
        serviceIntent.putExtra("alarmId", AdaptiveAlarmManager.buildAlarmId(trainNumber, stationCode));

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (Exception ex) {
            AdaptiveAlarmManager.postDirectRingingFallback(
                    context, AdaptiveAlarmManager.buildAlarmId(trainNumber, stationCode),
                    trainNumber, stationCode, stationName, platform, triggerMinutes, title, body
            );
            AlarmSoundPlayer.getInstance().startAlarm(context);
        }

        JSObject ret = new JSObject();
        ret.put("started", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopAlarm(PluginCall call) {
        Context context = getContext();

        String sc = context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE)
                .getString("ringing_station_code", "");
        try {
            Intent stopService = new Intent(context, AlarmForegroundService.class);
            context.stopService(stopService);
        } catch (Exception ignored) {}
        if (!"METRO".equalsIgnoreCase(sc) && AdaptiveAlarmManager.getInstance().getActiveAlarms(context).isEmpty()) {
            try {
                context.stopService(new Intent(context, AdaptiveTrackingService.class));
            } catch (Exception ignored) {}
        }

        AlarmSoundPlayer.getInstance().stopAlarm(context);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(AlarmReceiver.NOTIFICATION_ID);
            nm.cancel(AlarmForegroundService.NOTIFICATION_ID);
            nm.cancel(MetroTrackingService.ALARM_NOTIFICATION_ID);
            nm.cancel(7701);
        }

        context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .remove("ringing_alarm_id")
                .remove("ringing_train_number")
                .remove("ringing_train_name")
                .remove("ringing_station_code")
                .remove("ringing_station_name")
                .remove("ringing_platform")
                .remove("ringing_trigger_minutes")
                .apply();

        MainActivity.dismissFromLockScreenIfLocked();

        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void isAlarmPlaying(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("isPlaying", AlarmSoundPlayer.getInstance().isPlaying());
        call.resolve(ret);
    }

    @PluginMethod
    public void isAlarmRinging(PluginCall call) {
        boolean isPlaying = AlarmSoundPlayer.getInstance().isPlaying();
        Context context = getContext();
        android.content.SharedPreferences prefs = context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);

        String ringingId = prefs.getString("ringing_alarm_id", "");
        String trainNumber = prefs.getString("ringing_train_number", prefs.getString("trainNumber", ""));
        String trainName = prefs.getString("ringing_train_name", prefs.getString("trainName", ""));
        String stationName = prefs.getString("ringing_station_name", prefs.getString("stationName", ""));
        String stationCode = prefs.getString("ringing_station_code", prefs.getString("stationCode", ""));
        String rawPlatform = prefs.getString("ringing_platform", prefs.getString("platform", ""));
        String platform = (rawPlatform != null && !rawPlatform.equalsIgnoreCase("null") && !rawPlatform.equalsIgnoreCase("undefined")) ? rawPlatform : "";
        int triggerMinutes = prefs.getInt("ringing_trigger_minutes", prefs.getInt("triggerMinutes", 30));

        JSObject ret = new JSObject();
        ret.put("isRinging", isPlaying);
        ret.put("alarmId", ringingId);
        ret.put("trainNumber", trainNumber);
        ret.put("trainName", trainName);
        ret.put("stationName", stationName);
        ret.put("stationCode", stationCode);
        ret.put("platform", platform);
        ret.put("triggerMinutes", triggerMinutes);
        ret.put("expectedArrival", prefs.getString("expectedArrival", ""));
        call.resolve(ret);
    }

    @PluginMethod
    public void snoozeAlarm(PluginCall call) {
        int snoozeMinutes = call.getInt("minutes", 5);
        String trainNumber = call.getString("trainNumber");
        String stationCode = call.getString("stationCode");
        Context context = getContext();

        // 1. Stop current loud audio & foreground service
        try {
            Intent stopService = new Intent(context, AlarmForegroundService.class);
            context.stopService(stopService);
        } catch (Exception ignored) {}
        AlarmSoundPlayer.getInstance().stopAlarm(context);

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(AlarmReceiver.NOTIFICATION_ID);
            nm.cancel(AlarmForegroundService.NOTIFICATION_ID);
            nm.cancel(MetroTrackingService.ALARM_NOTIFICATION_ID);
        }

        android.content.SharedPreferences prefs = context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        if (trainNumber == null || trainNumber.isEmpty()) {
            trainNumber = prefs.getString("ringing_train_number", prefs.getString("trainNumber", ""));
        }
        if (stationCode == null || stationCode.isEmpty()) {
            stationCode = prefs.getString("ringing_station_code", prefs.getString("stationCode", ""));
        }
        String stationName = prefs.getString("ringing_station_name", prefs.getString("stationName", "Station"));
        String trainName = prefs.getString("ringing_train_name", prefs.getString("trainName", "Train " + trainNumber));
        String platform = prefs.getString("ringing_platform", prefs.getString("platform", ""));
        int origTriggerMinutes = prefs.getInt("ringing_trigger_minutes", 30);
        boolean isMetro = "METRO".equalsIgnoreCase(stationCode);

        prefs.edit()
                .remove("ringing_alarm_id")
                .remove("ringing_train_number")
                .remove("ringing_train_name")
                .remove("ringing_station_code")
                .remove("ringing_station_name")
                .remove("ringing_platform")
                .remove("ringing_trigger_minutes")
                .apply();

        MainActivity.dismissFromLockScreenIfLocked();

        // 2. Schedule re-trigger in snoozeMinutes preserving platform, original triggerMinutes, and Metro flag!
        long nextTriggerMillis = System.currentTimeMillis() + (snoozeMinutes * 60 * 1000L);
        AdaptiveAlarmManager.getInstance().scheduleAlarmClock(
                context, nextTriggerMillis, trainNumber, trainName, stationCode, stationName, platform,
                isMetro ? Math.max(1, origTriggerMinutes) : origTriggerMinutes, isMetro
        );

        // Save isFixedSnooze flag atomically so background telemetry does not overwrite this exact clock timer
        if (!isMetro) {
            try {
                synchronized (AdaptiveAlarmManager.SYNC_COORD_LOCK) {
                    org.json.JSONObject alarmsMap = AdaptiveAlarmManager.getAlarmsMap(prefs);
                    String aid = AdaptiveAlarmManager.buildAlarmId(trainNumber, stationCode);
                    org.json.JSONObject obj = alarmsMap.optJSONObject(aid);
                    if (obj != null) {
                        obj.put("targetTriggerMillis", nextTriggerMillis);
                        obj.put("isFixedSnooze", true);
                        obj.put("fixedSnoozeTargetMillis", nextTriggerMillis);
                        alarmsMap.put(aid, obj);
                        prefs.edit().putString(AdaptiveAlarmManager.PREF_ALARMS_MAP, alarmsMap.toString()).apply();
                    }
                }
            } catch (Exception ex) {
                Log.w(TAG, "Failed updating isFixedSnooze flag: " + ex.getMessage());
            }
        }

        Log.d(TAG, "Alarm snoozed for [" + trainNumber + "_" + stationCode + "] for " + snoozeMinutes + " minutes; will re-ring at " + new java.util.Date(nextTriggerMillis));

        JSObject ret = new JSObject();
        ret.put("snoozed", true);
        ret.put("snoozeMinutes", snoozeMinutes);
        ret.put("nextTriggerMillis", nextTriggerMillis);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        Context context = getContext();
        boolean notificationsGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notificationsGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }

        boolean overlayGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            overlayGranted = Settings.canDrawOverlays(context);
        }

        boolean exactAlarmGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (alarmManager != null) {
                exactAlarmGranted = alarmManager.canScheduleExactAlarms();
            }
        }

        boolean batteryOptimizationIgnored = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                batteryOptimizationIgnored = pm.isIgnoringBatteryOptimizations(context.getPackageName());
            }
        }

        boolean fullScreenIntentGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            NotificationManager nmCheck = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nmCheck != null) {
                fullScreenIntentGranted = nmCheck.canUseFullScreenIntent();
            }
        }

        boolean locationGranted = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;

        JSObject ret = new JSObject();
        ret.put("notifications", notificationsGranted);
        ret.put("overlay", overlayGranted);
        ret.put("exactAlarm", exactAlarmGranted);
        ret.put("fullScreenIntent", fullScreenIntentGranted);
        ret.put("location", locationGranted);
        ret.put("batteryOptimization", batteryOptimizationIgnored);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestFullScreenIntentPermission(PluginCall call) {
        Context context = getContext();
        boolean opened = false;
        boolean alreadyGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            NotificationManager nmCheck = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            alreadyGranted = nmCheck == null || nmCheck.canUseFullScreenIntent();
            if (!alreadyGranted) {
                try {
                    Intent intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                    opened = true;
                } catch (Exception e1) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                        fallback.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(fallback);
                        opened = true;
                    } catch (Exception ignored) {}
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        ret.put("alreadyGranted", alreadyGranted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestExactAlarmPermission(PluginCall call) {
        Context context = getContext();
        boolean opened = false;
        boolean alreadyGranted = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            alreadyGranted = alarmManager == null || alarmManager.canScheduleExactAlarms();
            if (!alreadyGranted) {
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                    opened = true;
                } catch (Exception e1) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        fallback.setData(Uri.parse("package:" + context.getPackageName()));
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(fallback);
                        opened = true;
                    } catch (Exception ignored) {}
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        ret.put("alreadyGranted", alreadyGranted);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        Context context = getContext();
        android.app.Activity activity = getActivity();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (!Settings.canDrawOverlays(context)) {
                boolean opened = false;
                // Strategy 1: Package-specific overlay settings
                try {
                    Intent intent = new Intent(
                        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:" + context.getPackageName())
                    );
                    if (activity != null) {
                        activity.startActivity(intent);
                    } else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    opened = true;
                } catch (Exception ex1) {
                    Log.w(TAG, "Package overlay intent failed: " + ex1.getMessage());
                }

                // Strategy 2: Generic overlay list (ColorOS/Realme UI/MIUI/OxygenOS fallback)
                if (!opened) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
                        if (activity != null) {
                            activity.startActivity(intent);
                        } else {
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            context.startActivity(intent);
                        }
                        opened = true;
                    } catch (Exception ex2) {
                        Log.w(TAG, "Generic overlay intent failed: " + ex2.getMessage());
                    }
                }

                // Strategy 3: App details settings fallback
                if (!opened) {
                    try {
                        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        intent.setData(Uri.parse("package:" + context.getPackageName()));
                        if (activity != null) {
                            activity.startActivity(intent);
                        } else {
                            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            context.startActivity(intent);
                        }
                        opened = true;
                    } catch (Exception ex3) {
                        Log.e(TAG, "All overlay intent attempts failed", ex3);
                    }
                }

                JSObject ret = new JSObject();
                ret.put("openedSettings", opened);
                call.resolve(ret);
                return;
            }
        }
        JSObject ret = new JSObject();
        ret.put("alreadyGranted", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestBatteryOptimizationExemption(PluginCall call) {
        Context context = getContext();
        android.app.Activity activity = getActivity();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName())) {
                JSObject ret = new JSObject();
                ret.put("alreadyGranted", true);
                call.resolve(ret);
                return;
            }
            boolean opened = false;
            try {
                Intent intent = new Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + context.getPackageName())
                );
                if (activity != null) {
                    activity.startActivity(intent);
                } else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
                opened = true;
            } catch (Exception ex1) {
                Log.w(TAG, "Direct battery optimization prompt failed: " + ex1.getMessage());
            }
            if (!opened) {
                try {
                    Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    if (activity != null) {
                        activity.startActivity(intent);
                    } else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    opened = true;
                } catch (Exception ex2) {
                    Log.w(TAG, "Battery optimization settings list failed: " + ex2.getMessage());
                }
            }
            if (!opened) {
                try {
                    Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.parse("package:" + context.getPackageName()));
                    if (activity != null) {
                        activity.startActivity(intent);
                    } else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    opened = true;
                } catch (Exception ex3) {
                    Log.e(TAG, "All battery optimization intent attempts failed", ex3);
                }
            }
            JSObject ret = new JSObject();
            ret.put("openedSettings", opened);
            call.resolve(ret);
            return;
        }
        JSObject ret = new JSObject();
        ret.put("alreadyGranted", true);
        call.resolve(ret);
    }

    private boolean hasLocationPermission(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void ensureLocationPermission(PluginCall call) {
        Context context = getContext();
        if (hasLocationPermission(context)) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("location", call, "locationPermsCallback");
    }

    @PermissionCallback
    private void locationPermsCallback(PluginCall call) {
        boolean granted = hasLocationPermission(getContext())
                || getPermissionState("location") == PermissionState.GRANTED;
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @SuppressWarnings("MissingPermission")
    @PluginMethod
    public void startNativeGpsWatch(PluginCall call) {
        Context context = getContext();
        if (!hasLocationPermission(context)) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("permissionDenied", true);
            call.resolve(ret);
            return;
        }
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) {
                JSObject ret = new JSObject();
                ret.put("started", false);
                call.resolve(ret);
                return;
            }
            if (nativeLocationListener == null) {
                nativeLocationListener = new LocationListener() {
                    @Override
                    public void onLocationChanged(Location location) {
                        if (location != null) {
                            latestNativeLocation = location;
                        }
                    }
                    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
                    @Override public void onProviderEnabled(String provider) {}
                    @Override public void onProviderDisabled(String provider) {}
                };
            }
            try {
                if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 1f, nativeLocationListener, Looper.getMainLooper());
                    Location lastGps = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER);
                    if (lastGps != null) latestNativeLocation = lastGps;
                }
            } catch (Exception ignored) {}
            try {
                if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                    lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 4000L, 5f, nativeLocationListener, Looper.getMainLooper());
                    if (latestNativeLocation == null) {
                        Location lastNet = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
                        if (lastNet != null) latestNativeLocation = lastNet;
                    }
                }
            } catch (Exception ignored) {}

            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.w(TAG, "startNativeGpsWatch error: " + e.getMessage());
            JSObject ret = new JSObject();
            ret.put("started", false);
            call.resolve(ret);
        }
    }

    @SuppressWarnings("MissingPermission")
    @PluginMethod
    public void getNativeGpsLocation(PluginCall call) {
        Context context = getContext();
        if (!hasLocationPermission(context)) {
            JSObject ret = new JSObject();
            ret.put("hasFix", false);
            ret.put("permissionDenied", true);
            call.resolve(ret);
            return;
        }
        Location best = latestNativeLocation;
        long nowMs = System.currentTimeMillis();
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) {
                Location gps = null;
                Location net = null;
                try { gps = lm.getLastKnownLocation(LocationManager.GPS_PROVIDER); } catch (Exception ignored) {}
                try { net = lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER); } catch (Exception ignored) {}

                Location newestGps = null;
                if (best != null && LocationManager.GPS_PROVIDER.equals(best.getProvider())) {
                    newestGps = best;
                }
                if (gps != null && (newestGps == null || gps.getTime() > newestGps.getTime())) {
                    newestGps = gps;
                }

                // Always prefer satellite GPS_PROVIDER if fresh (<= 15s) so cell-tower NETWORK_PROVIDER
                // never overwrites real Doppler speed with null/0 km/h during slow starts or cruising.
                if (newestGps != null && (nowMs - newestGps.getTime()) <= 15_000L) {
                    best = newestGps;
                } else {
                    for (Location cand : new Location[]{gps, net}) {
                        if (cand != null && (best == null || cand.getTime() > best.getTime())) {
                            best = cand;
                        }
                    }
                }
            }
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        if (best != null) {
            latestNativeLocation = best;
            ret.put("hasFix", true);
            ret.put("latitude", best.getLatitude());
            ret.put("longitude", best.getLongitude());
            ret.put("speed", best.hasSpeed() ? best.getSpeed() : null);
            ret.put("bearing", best.hasBearing() ? best.getBearing() : null);
            ret.put("accuracy", best.hasAccuracy() ? best.getAccuracy() : null);
            ret.put("provider", best.getProvider());
            ret.put("timestamp", best.getTime());
        } else {
            ret.put("hasFix", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void stopNativeGpsWatch(PluginCall call) {
        try {
            if (nativeLocationListener != null) {
                LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
                if (lm != null) {
                    lm.removeUpdates(nativeLocationListener);
                }
            }
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject ret = new JSObject();
            ret.put("requested", false);
            ret.put("alreadyGranted", true);
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
            JSObject ret = new JSObject();
            ret.put("requested", false);
            ret.put("alreadyGranted", true);
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsPermissionCallback");
    }

    @PermissionCallback
    private void notificationsPermissionCallback(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU
                || ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        JSObject ret = new JSObject();
        ret.put("requested", true);
        ret.put("alreadyGranted", false);
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Context context = getContext();
        android.app.Activity activity = getActivity();
        boolean opened = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName());
                    intent.putExtra("android.provider.extra.APP_PACKAGE", context.getPackageName());
                    intent.putExtra("app_package", context.getPackageName());
                    if (activity != null) {
                        activity.startActivity(intent);
                    } else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        context.startActivity(intent);
                    }
                    opened = true;
                } catch (Exception e1) {
                    Log.w(TAG, "Notification settings intent failed, trying app details: " + e1.getMessage());
                }
            }

            if (!opened) {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + context.getPackageName()));
                if (activity != null) {
                    activity.startActivity(intent);
                } else {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(intent);
                }
                opened = true;
            }

            JSObject ret = new JSObject();
            ret.put("opened", opened);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Failed to open notification settings", e);
            JSObject ret = new JSObject();
            ret.put("opened", false);
            ret.put("error", e.getMessage());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void sendTestNotification(PluginCall call) {
        Context context = getContext();
        String title = call.getString("title", "🔔 RailTrack Test Notification");
        String body = call.getString("body", "Notifications are active! You will receive live train delay alerts and departure wake-up alarms.");

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            call.reject("NotificationManager service not available");
            return;
        }

        String channelId = "railtrack_test_notification_channel";
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            android.app.NotificationChannel channel = new android.app.NotificationChannel(
                channelId,
                "RailTrack Instant Alerts",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Test notifications and general train alerts");
            channel.enableVibration(true);
            nm.createNotificationChannel(channel);
        }

        Intent mainIntent = new Intent(context, MainActivity.class);
        mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            2002,
            mainIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .setVibrate(new long[]{0, 300, 150, 300});

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                // Request it if not granted
                if (getActivity() != null) {
                    ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[]{ Manifest.permission.POST_NOTIFICATIONS },
                        2001
                    );
                }
                call.reject("POST_NOTIFICATIONS permission not granted. Requested from user.");
                return;
            }
        }

        int notificationId = call.getInt("id", 7701);
        nm.notify(notificationId, builder.build());
        Log.d(TAG, "Notification dispatched successfully (ID " + notificationId + ")");

        JSObject ret = new JSObject();
        ret.put("sent", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void startNativeMetroTracking(PluginCall call) {
        Context context = getContext();
        String routeJson = call.getString("routeJson", "");
        if (routeJson == null || routeJson.isEmpty()) {
            call.reject("routeJson is required");
            return;
        }

        Boolean wakeAlarmEnabled = call.getBoolean("wakeAlarmEnabled", true);
        String wakeTriggerMode = call.getString("wakeTriggerMode", "ON_LEAVE_PREV");
        Boolean simMode = call.getBoolean("simMode", false);
        Double simSpeed = call.getDouble("simSpeed", 1.0);
        Double simProgress = call.getDouble("simProgress", 0.0);
        Boolean preserveFiredKeys = call.getBoolean("preserveFiredKeys", false);

        boolean isSim = Boolean.TRUE.equals(simMode);
        if (!isSim && !hasLocationPermission(context)) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("permissionDenied", true);
            call.resolve(ret);
            return;
        }

        android.content.SharedPreferences prefs = context.getSharedPreferences(MetroTrackingService.PREFS_NAME, Context.MODE_PRIVATE);
        android.content.SharedPreferences.Editor editor = prefs.edit()
                .putBoolean("active", true)
                .putString("routeJson", routeJson)
                .putInt("currentIndex", call.getInt("currentIndex", 0))
                .putBoolean("wakeAlarmEnabled", Boolean.TRUE.equals(wakeAlarmEnabled))
                .putString("wakeTriggerMode", wakeTriggerMode != null ? wakeTriggerMode : "ON_LEAVE_PREV")
                .putBoolean("simMode", Boolean.TRUE.equals(simMode))
                .putBoolean("simActive", Boolean.TRUE.equals(simMode))
                .putFloat("simSpeed", simSpeed != null ? simSpeed.floatValue() : 1.0f)
                .putFloat("simProgress", simProgress != null ? simProgress.floatValue() : 0.0f);
        if (!Boolean.TRUE.equals(preserveFiredKeys)) {
            editor.putString("firedKeys", "");
        }
        editor.apply();

        Intent serviceIntent = new Intent(context, MetroTrackingService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
            JSObject ret = new JSObject();
            ret.put("started", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not start MetroTrackingService: " + e.getMessage());
        }
    }

    @PluginMethod
    public void syncNativeMetroProgress(PluginCall call) {
        Context context = getContext();
        int currentIndex = call.getInt("currentIndex", -1);
        String firedKey = call.getString("firedKey", "");

        android.content.SharedPreferences prefs = context.getSharedPreferences(MetroTrackingService.PREFS_NAME, Context.MODE_PRIVATE);
        android.content.SharedPreferences.Editor editor = prefs.edit();
        if (currentIndex >= 0) {
            editor.putInt("currentIndex", currentIndex);
        }
        if (call.hasOption("wakeAlarmEnabled")) {
            editor.putBoolean("wakeAlarmEnabled", Boolean.TRUE.equals(call.getBoolean("wakeAlarmEnabled", true)));
        }
        String modeOpt = call.getString("wakeTriggerMode", null);
        if (modeOpt != null && !modeOpt.trim().isEmpty()) {
            editor.putString("wakeTriggerMode", modeOpt.trim());
        }
        if (call.hasOption("simSpeed")) {
            Double spd = call.getDouble("simSpeed", 1.0);
            if (spd != null) {
                editor.putFloat("simSpeed", spd.floatValue());
            }
        }
        if (call.hasOption("simActive")) {
            editor.putBoolean("simActive", Boolean.TRUE.equals(call.getBoolean("simActive", false)));
        }
        if (call.hasOption("simProgress")) {
            Double prog = call.getDouble("simProgress", 0.0);
            if (prog != null) {
                editor.putFloat("simProgress", prog.floatValue());
            }
        }
        if (firedKey != null && !firedKey.trim().isEmpty()) {
            String keyToAdd = firedKey.trim();
            String prev = prefs.getString("firedKeys", "");
            java.util.LinkedHashSet<String> keySet = new java.util.LinkedHashSet<>();
            if (prev != null && !prev.isEmpty()) {
                for (String token : prev.split(",")) {
                    String t = token.trim();
                    if (!t.isEmpty()) keySet.add(t);
                }
            }
            if (keySet.add(keyToAdd)) {
                StringBuilder sb = new StringBuilder();
                for (String k : keySet) {
                    if (sb.length() > 0) sb.append(",");
                    sb.append(k);
                }
                editor.putString("firedKeys", sb.toString());
            }
        }
        editor.apply();

        JSObject ret = new JSObject();
        ret.put("synced", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void setOnboardGpsAlarmState(PluginCall call) {
        Context context = getContext();
        String trainNumber = call.getString("trainNumber", "");
        Boolean active = call.getBoolean("active", false);
        String stationsJson = call.getString("stationsJson", "");

        if (trainNumber != null && !trainNumber.trim().isEmpty()) {
            android.content.SharedPreferences prefs = context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
            android.content.SharedPreferences.Editor editor = prefs.edit()
                    .putBoolean("onboard_gps_mode_" + trainNumber.trim(), Boolean.TRUE.equals(active));
            if (stationsJson != null && !stationsJson.isEmpty()) {
                editor.putString("route_coords_" + trainNumber.trim(), stationsJson);
            }
            editor.apply();

            if (!AdaptiveAlarmManager.getInstance().getActiveAlarms(context).isEmpty()) {
                try {
                    Intent svc = new Intent(context, AdaptiveTrackingService.class);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        context.startForegroundService(svc);
                    } else {
                        context.startService(svc);
                    }
                } catch (Exception ignored) {}
            }
        }

        JSObject ret = new JSObject();
        ret.put("updated", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopNativeMetroTracking(PluginCall call) {
        Context context = getContext();
        context.getSharedPreferences(MetroTrackingService.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean("active", false)
                .apply();

        try {
            Intent stopIntent = new Intent(context, MetroTrackingService.class);
            stopIntent.setAction(MetroTrackingService.ACTION_STOP);
            context.startService(stopIntent);
        } catch (Exception e) {
            try {
                context.stopService(new Intent(context, MetroTrackingService.class));
            } catch (Exception ignored) {}
        }

        JSObject ret = new JSObject();
        ret.put("stopped", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getNativeMetroState(PluginCall call) {
        Context context = getContext();
        android.content.SharedPreferences prefs = context.getSharedPreferences(MetroTrackingService.PREFS_NAME, Context.MODE_PRIVATE);
        JSObject ret = new JSObject();
        ret.put("active", prefs.getBoolean("active", false));
        ret.put("simMode", prefs.getBoolean("simMode", false));
        ret.put("simActive", prefs.getBoolean("simActive", false));
        ret.put("currentIndex", prefs.getInt("currentIndex", 0));
        ret.put("simProgress", (double) prefs.getFloat("simProgress", 0.0f));
        ret.put("simSpeed", (double) prefs.getFloat("simSpeed", 1.0f));
        ret.put("firedKeys", prefs.getString("firedKeys", ""));
        call.resolve(ret);
    }

    // ==================== ANDROID KEYSTORE SECURE REFRESH TOKEN STORAGE ====================

    private android.content.SharedPreferences getEncryptedAuthPrefs(Context context) throws Exception {
        MasterKey masterKey = new MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build();
        return EncryptedSharedPreferences.create(
                context,
                "railtrack_secure_auth",
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        );
    }

    @PluginMethod
    public void saveSecureRefreshToken(PluginCall call) {
        String token = call.getString("token", "");
        if (token == null || token.trim().isEmpty()) {
            call.reject("token is required");
            return;
        }
        try {
            android.content.SharedPreferences securePrefs = getEncryptedAuthPrefs(getContext());
            securePrefs.edit().putString("refresh_token", token.trim()).apply();
            JSObject ret = new JSObject();
            ret.put("saved", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "Failed saving refresh token to Android Keystore: " + e.getMessage());
            call.reject("Secure storage unavailable: " + e.getMessage());
        }
    }

    @PluginMethod
    public void getSecureRefreshToken(PluginCall call) {
        try {
            android.content.SharedPreferences securePrefs = getEncryptedAuthPrefs(getContext());
            String token = securePrefs.getString("refresh_token", "");
            JSObject ret = new JSObject();
            ret.put("token", token != null ? token : "");
            call.resolve(ret);
        } catch (Exception e) {
            Log.w(TAG, "Failed reading refresh token from Android Keystore: " + e.getMessage());
            JSObject ret = new JSObject();
            ret.put("token", "");
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void clearSecureRefreshToken(PluginCall call) {
        try {
            android.content.SharedPreferences securePrefs = getEncryptedAuthPrefs(getContext());
            securePrefs.edit().remove("refresh_token").apply();
            JSObject ret = new JSObject();
            ret.put("cleared", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.w(TAG, "Failed clearing refresh token from Android Keystore: " + e.getMessage());
            JSObject ret = new JSObject();
            ret.put("cleared", false);
            call.resolve(ret);
        }
    }
}
