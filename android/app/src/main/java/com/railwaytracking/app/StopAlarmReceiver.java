package com.railwaytracking.app;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

public class StopAlarmReceiver extends BroadcastReceiver {
    public static final String ACTION_STOP_ALARM = "com.railwaytracking.app.ACTION_STOP_ALARM";

    @Override
    public void onReceive(Context context, Intent intent) {
        Log.d("StopAlarmReceiver", "STOP ALARM triggered from notification action!");

        // 1. Read station context before clearing & stop Foreground Service
        android.content.SharedPreferences prefsRead = context.getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        final String tn = prefsRead.getString("ringing_train_number", prefsRead.getString("trainNumber", ""));
        final String tname = prefsRead.getString("ringing_train_name", prefsRead.getString("trainName", "Express"));
        final String sc = prefsRead.getString("ringing_station_code", prefsRead.getString("stationCode", ""));
        final String sn = prefsRead.getString("ringing_station_name", prefsRead.getString("stationName", sc));
        final String pf = prefsRead.getString("ringing_platform", prefsRead.getString("platform", ""));
        org.json.JSONObject matchingAlarm = AdaptiveAlarmManager.getAlarmsMap(prefsRead)
                .optJSONObject(AdaptiveAlarmManager.buildAlarmId(tn, sc));
        final String backupEmail = (matchingAlarm != null && !matchingAlarm.optString("backupEmail", "").isEmpty())
                ? matchingAlarm.optString("backupEmail", "")
                : prefsRead.getString("backupEmail", "");
        final String backendUrl = AdaptiveAlarmManager.sanitizeBackendUrl(
                matchingAlarm != null ? matchingAlarm.optString("backendUrl", "") : prefsRead.getString("backendUrl", ""));

        try {
            Intent stopService = new Intent(context, AlarmForegroundService.class);
            context.stopService(stopService);
        } catch (Exception ignored) {}

        // 2. Stop native ringing audio & vibration
        AlarmSoundPlayer.getInstance().stopAlarm(context);

        // 3. Dismiss ringing notifications and disarm finished alarm
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(AlarmReceiver.NOTIFICATION_ID);
            nm.cancel(AlarmForegroundService.NOTIFICATION_ID);
            nm.cancel(MetroTrackingService.ALARM_NOTIFICATION_ID);
        }
        prefsRead.edit()
                .remove("ringing_alarm_id")
                .remove("ringing_train_number")
                .remove("ringing_train_name")
                .remove("ringing_station_code")
                .remove("ringing_station_name")
                .remove("ringing_platform")
                .remove("ringing_trigger_minutes")
                .apply();
        if (tn != null && !tn.isEmpty() && sc != null && !sc.isEmpty() && !"METRO".equalsIgnoreCase(sc)) {
            AdaptiveAlarmManager.getInstance().cancelAlarm(context, tn, sc);
        }
        if (!"METRO".equalsIgnoreCase(sc) && AdaptiveAlarmManager.getInstance().getActiveAlarms(context).isEmpty()) {
            try {
                context.stopService(new Intent(context, AdaptiveTrackingService.class));
            } catch (Exception ignored) {}
        }

        // 4. Push friendly confirmation notification onto the user's phone
        AdaptiveAlarmManager.getInstance().postAwakeConfirmationNotification(context, tn, sn, sc);
        MainActivity.dismissFromLockScreenIfLocked();

        // 5. Dispatch Awake Email asynchronously under goAsync() so OS won't kill process mid-POST
        try {
            if (backupEmail.contains("@")) {
                final String email = backupEmail;
                final String trainNumber = tn;
                final String trainName = tname;
                final String stationCode = sc;
                final String stationName = sn;
                final String platform = pf;
                final PendingResult pendingResult = goAsync();

                new Thread(() -> {
                    java.net.HttpURLConnection conn = null;
                    try {
                        java.net.URL url = new java.net.URL(backendUrl + "/api/v1/alarm/approaching");
                        conn = (java.net.HttpURLConnection) url.openConnection();
                        conn.setRequestMethod("POST");
                        conn.setRequestProperty("Content-Type", "application/json");
                        conn.setDoOutput(true);
                        conn.setConnectTimeout(8000);
                        conn.setReadTimeout(8000);

                        org.json.JSONObject payload = new org.json.JSONObject();
                        payload.put("email", email.trim());
                        payload.put("trainNumber", trainNumber);
                        payload.put("trainName", trainName);
                        payload.put("stationCode", stationCode);
                        payload.put("stationName", stationName);
                        payload.put("etaMinutes", 0);
                        payload.put("platform", platform);
                        payload.put("action", "AWAKE");

                        try (java.io.OutputStream os = conn.getOutputStream()) {
                            os.write(payload.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
                            os.flush();
                        }
                        conn.getResponseCode();
                    } catch (Exception ignored) {
                    } finally {
                        if (conn != null) conn.disconnect();
                        pendingResult.finish();
                    }
                }).start();
            }
        } catch (Exception ignored) {}
    }
}
