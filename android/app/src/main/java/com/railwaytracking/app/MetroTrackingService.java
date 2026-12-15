package com.railwaytracking.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/**
 * Foreground GPS tracking service for Metro journeys.
 * Continues running when the screen is turned off or the user closes/swipes away the app,
 * posting heads-up alerts and chime/vibration 1 station before line changes and destination.
 */
public class MetroTrackingService extends Service {

    private static final String TAG = "MetroTrackingService";
    public static final String PREFS_NAME = "MetroTrackingPrefs";
    public static final String CHANNEL_STATUS_ID = "railtrack_metro_status_v1";
    public static final String CHANNEL_ALERT_ID = "railtrack_metro_alert_v1";
    public static final int STATUS_NOTIFICATION_ID = 8901;
    public static final String ACTION_STOP = "com.railwaytracking.app.ACTION_STOP_METRO";

    private PowerManager.WakeLock wakeLock;
    private LocationManager locationManager;
    private LocationListener locationListener;
    private JSONArray stopsArray = new JSONArray();
    private String cityName = "Metro";
    private String destinationName = "Destination";
    private int currentFlatIndex = 0;
    private boolean wakeAlarmEnabled = true;
    private String wakeTriggerMode = "ON_LEAVE_PREV";
    private boolean simMode = false;
    private boolean simActive = false;
    private float simSpeed = 1.0f;
    private float simProgress = 0.0f;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable tunnelWakeFallbackRunnable = null;
    private Runnable simLoopRunnable = null;
    private final Set<String> firedKeys = new HashSet<>();

    @Override
    public void onCreate() {
        super.onCreate();
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "metrotrack:bg_wakelock");
            wakeLock.acquire(6 * 60 * 60 * 1000L);
        }
        createChannels();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopMetroServiceCleanly();
            return START_NOT_STICKY;
        }

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        boolean isActive = prefs.getBoolean("active", false);
        String routeJson = prefs.getString("routeJson", "");
        if (!isActive || routeJson == null || routeJson.isEmpty()) {
            stopMetroServiceCleanly();
            return START_NOT_STICKY;
        }

        try {
            JSONObject root = new JSONObject(routeJson);
            cityName = root.optString("city", "Metro");
            destinationName = root.optString("toStation", "Destination");
            stopsArray = root.optJSONArray("stops");
            if (stopsArray == null || stopsArray.length() == 0) {
                stopMetroServiceCleanly();
                return START_NOT_STICKY;
            }
            currentFlatIndex = Math.max(0, Math.min(stopsArray.length() - 1, prefs.getInt("currentIndex", 0)));
            wakeAlarmEnabled = prefs.getBoolean("wakeAlarmEnabled", true);
            wakeTriggerMode = prefs.getString("wakeTriggerMode", "ON_LEAVE_PREV");
            simMode = prefs.getBoolean("simMode", false);
            simActive = prefs.getBoolean("simActive", false);
            simSpeed = prefs.getFloat("simSpeed", 1.0f);
            simProgress = prefs.getFloat("simProgress", 0.0f);
            loadFiredKeys(prefs.getString("firedKeys", ""));
        } catch (Exception e) {
            Log.e(TAG, "Invalid metro route JSON: " + e.getMessage());
            stopMetroServiceCleanly();
            return START_NOT_STICKY;
        }

        Notification statusNotif = buildStatusNotification();
        boolean hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        boolean hasLocationPerm = hasFine || hasCoarse;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int type = 0;
            if (simMode) {
                type = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
            } else if (hasLocationPerm) {
                type = ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
            } else {
                // Target SDK 36 rejects FOREGROUND_SERVICE_TYPE_LOCATION without runtime location permission.
                type = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
            }
            try {
                startForeground(STATUS_NOTIFICATION_ID, statusNotif, type);
            } catch (Exception ex) {
                try {
                    startForeground(STATUS_NOTIFICATION_ID, statusNotif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                } catch (Exception fallbackEx) {
                    Log.e(TAG, "Unable to enter foreground safely", fallbackEx);
                    stopMetroServiceCleanly();
                    return START_NOT_STICKY;
                }
            }
        } else {
            try {
                startForeground(STATUS_NOTIFICATION_ID, statusNotif);
            } catch (Exception ex) {
                Log.e(TAG, "Unable to enter foreground", ex);
                stopMetroServiceCleanly();
                return START_NOT_STICKY;
            }
        }

        cancelSimLoop();
        if (simMode) {
            if (locationManager != null && locationListener != null) {
                try {
                    locationManager.removeUpdates(locationListener);
                } catch (Exception ignored) {}
            }
            if (simActive) {
                startSimLoop();
            }
        } else {
            startGpsUpdates();
        }
        return START_STICKY;
    }

    private void startGpsUpdates() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
                && ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            Log.w(TAG, "Missing location permission for MetroTrackingService");
            return;
        }

        if (locationManager == null) {
            locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        }
        if (locationManager == null) return;

        if (locationListener != null) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (Exception ignored) {}
        }

        locationListener = new LocationListener() {
            @Override
            public void onLocationChanged(@NonNull Location location) {
                evaluateLocation(location.getLatitude(), location.getLongitude());
            }

            @Override
            public void onStatusChanged(String provider, int status, Bundle extras) {}
            @Override
            public void onProviderEnabled(@NonNull String provider) {}
            @Override
            public void onProviderDisabled(@NonNull String provider) {}
        };

        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2500L, 5f, locationListener, Looper.getMainLooper());
            }
        } catch (Exception ignored) {}

        try {
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3500L, 10f, locationListener, Looper.getMainLooper());
            }
        } catch (Exception ignored) {}
    }

    private void evaluateLocation(double userLat, double userLng) {
        if (stopsArray == null || stopsArray.length() == 0) return;

        int bestIdx = currentFlatIndex;
        double bestDistKm = Double.MAX_VALUE;

        for (int i = currentFlatIndex; i < stopsArray.length(); i++) {
            JSONObject stop = stopsArray.optJSONObject(i);
            if (stop == null || !stop.has("lat") || !stop.has("lng")) continue;
            double sLat = stop.optDouble("lat", Double.NaN);
            double sLng = stop.optDouble("lng", Double.NaN);
            if (Double.isNaN(sLat) || Double.isNaN(sLng)) continue;

            double dKm = haversineKm(userLat, userLng, sLat, sLng);
            if (dKm <= 0.32 && dKm < bestDistKm) {
                bestDistKm = dKm;
                bestIdx = i;
            }
        }

        if (bestIdx > currentFlatIndex) {
            currentFlatIndex = bestIdx;
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putInt("currentIndex", currentFlatIndex)
                    .apply();
            updateStatusNotification();
            checkAndTriggerStopAlerts(currentFlatIndex);
        }

        evaluateMetroDepartureWakeAlarm(userLat, userLng);
    }

    private void evaluateMetroDepartureWakeAlarm(double userLat, double userLng) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        wakeAlarmEnabled = prefs.getBoolean("wakeAlarmEnabled", true);
        wakeTriggerMode = prefs.getString("wakeTriggerMode", "ON_LEAVE_PREV");
        if (!wakeAlarmEnabled || !"ON_LEAVE_PREV".equals(wakeTriggerMode)) return;
        if (stopsArray == null || currentFlatIndex >= stopsArray.length() - 1) return;

        JSONObject curr = stopsArray.optJSONObject(currentFlatIndex);
        JSONObject next = stopsArray.optJSONObject(currentFlatIndex + 1);
        if (curr == null || next == null) return;

        boolean nextIsInterchange = next.optBoolean("isAtInterchange", false)
                || curr.optBoolean("isOneBeforeInterchange", false);
        boolean nextIsFinal = next.optBoolean("isFinalStop", false)
                || curr.optBoolean("isOneBeforeDest", false);
        if (!nextIsInterchange && !nextIsFinal) return;

        double prevLat = curr.optDouble("lat", Double.NaN);
        double prevLng = curr.optDouble("lng", Double.NaN);
        double nextLat = next.optDouble("lat", Double.NaN);
        double nextLng = next.optDouble("lng", Double.NaN);

        boolean departedPrev = !Double.isNaN(prevLat) && !Double.isNaN(prevLng)
                && haversineKm(userLat, userLng, prevLat, prevLng) >= 0.25;
        boolean approachingTarget = !Double.isNaN(nextLat) && !Double.isNaN(nextLng)
                && haversineKm(userLat, userLng, nextLat, nextLng) <= 0.65;

        if (departedPrev || approachingTarget) {
            cancelTunnelFallback();
            int targetIdx = currentFlatIndex + 1;
            String targetName = next.optString("name", destinationName);
            if (nextIsInterchange) {
                String nextLine = curr.optString("interchangeToLine", next.optString("interchangeToLine", ""));
                String nextPlat = curr.optString("interchangeToPlatform", next.optString("interchangeToPlatform", ""));
                launchMetroWakeAlarm(
                        "wake-" + targetIdx,
                        "Change Line at Next Stop: " + targetName,
                        "Metro left " + curr.optString("name", "previous stop") + ". Get down at " + targetName
                                + (nextLine.isEmpty() ? " to change lines." : " for " + nextLine + "."),
                        targetName,
                        nextLine.isEmpty() ? "Metro Interchange" : nextLine,
                        nextPlat
                );
            } else {
                launchMetroWakeAlarm(
                        "wake-" + targetIdx,
                        "Get Ready — Arriving at " + targetName,
                        "Metro departed " + curr.optString("name", "previous stop") + ". Prepare to get down at " + targetName + ".",
                        targetName,
                        "Final Metro Stop",
                        ""
                );
            }
        }
    }

    private void cancelTunnelFallback() {
        if (tunnelWakeFallbackRunnable != null) {
            mainHandler.removeCallbacks(tunnelWakeFallbackRunnable);
            tunnelWakeFallbackRunnable = null;
        }
    }

    private void cancelSimLoop() {
        if (simLoopRunnable != null) {
            mainHandler.removeCallbacks(simLoopRunnable);
            simLoopRunnable = null;
        }
    }

    private void startSimLoop() {
        cancelSimLoop();
        simLoopRunnable = new Runnable() {
            @Override
            public void run() {
                SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                boolean active = prefs.getBoolean("active", false);
                simMode = prefs.getBoolean("simMode", false);
                simActive = prefs.getBoolean("simActive", false);
                simSpeed = prefs.getFloat("simSpeed", 1.0f);
                wakeAlarmEnabled = prefs.getBoolean("wakeAlarmEnabled", true);
                wakeTriggerMode = prefs.getString("wakeTriggerMode", "ON_LEAVE_PREV");

                if (!active || !simMode || !simActive || stopsArray == null || stopsArray.length() == 0) {
                    cancelSimLoop();
                    return;
                }

                JSONObject curr = stopsArray.optJSONObject(currentFlatIndex);
                if (curr == null) {
                    prefs.edit().putBoolean("simActive", false).apply();
                    cancelSimLoop();
                    return;
                }

                boolean currIsInterchange = curr.optBoolean("isAtInterchange", false);
                if (currentFlatIndex >= stopsArray.length() - 1 || currIsInterchange) {
                    if (currIsInterchange && currentFlatIndex + 1 < stopsArray.length()) {
                        currentFlatIndex += 1;
                        simProgress = 0.0f;
                        prefs.edit()
                                .putInt("currentIndex", currentFlatIndex)
                                .putFloat("simProgress", 0.0f)
                                .apply();
                        updateStatusNotification();
                        checkAndTriggerStopAlerts(currentFlatIndex);
                        mainHandler.postDelayed(this, 180L);
                        return;
                    } else {
                        simActive = false;
                        simProgress = 0.0f;
                        prefs.edit()
                                .putBoolean("simActive", false)
                                .putFloat("simProgress", 0.0f)
                                .apply();
                        updateStatusNotification();
                        cancelSimLoop();
                        return;
                    }
                }

                float step = 0.065f * Math.max(0.25f, Math.min(4.0f, simSpeed));
                simProgress = Math.min(1.0f, simProgress + step);

                JSONObject next = stopsArray.optJSONObject(currentFlatIndex + 1);
                boolean nextIsInterchange = curr.optBoolean("isOneBeforeInterchange", false)
                        || (next != null && next.optBoolean("isAtInterchange", false));
                boolean nextIsFinal = curr.optBoolean("isOneBeforeDest", false)
                        || (next != null && next.optBoolean("isFinalStop", false));

                if (wakeAlarmEnabled && "ON_LEAVE_PREV".equals(wakeTriggerMode)
                        && (nextIsInterchange || nextIsFinal) && simProgress >= 0.25f) {
                    int targetIdx = currentFlatIndex + 1;
                    String targetName = next != null ? next.optString("name", destinationName) : destinationName;
                    if (nextIsInterchange) {
                        String nextLine = curr.optString("interchangeToLine", next != null ? next.optString("interchangeToLine", "") : "");
                        String nextPlat = curr.optString("interchangeToPlatform", next != null ? next.optString("interchangeToPlatform", "") : "");
                        launchMetroWakeAlarm(
                                "wake-" + targetIdx,
                                "Change Line at Next Stop: " + targetName,
                                "Metro left " + curr.optString("name", "previous stop") + ". Get down at " + targetName
                                        + (nextLine.isEmpty() ? " to change lines." : " for " + nextLine + "."),
                                targetName,
                                nextLine.isEmpty() ? "Metro Interchange" : nextLine,
                                nextPlat
                        );
                    } else {
                        launchMetroWakeAlarm(
                                "wake-" + targetIdx,
                                "Get Ready — Arriving at " + targetName,
                                "Metro departed " + curr.optString("name", "previous stop") + ". Prepare to get down at " + targetName + ".",
                                targetName,
                                "Final Metro Stop",
                                ""
                        );
                    }
                }

                if (simProgress >= 0.99f) {
                    currentFlatIndex = Math.min(stopsArray.length() - 1, currentFlatIndex + 1);
                    simProgress = 0.0f;
                    prefs.edit()
                            .putInt("currentIndex", currentFlatIndex)
                            .putFloat("simProgress", 0.0f)
                            .apply();
                    updateStatusNotification();
                    checkAndTriggerStopAlerts(currentFlatIndex);
                } else {
                    prefs.edit().putFloat("simProgress", simProgress).apply();
                }

                mainHandler.postDelayed(this, 180L);
            }
        };
        mainHandler.postDelayed(simLoopRunnable, 180L);
    }

    private void scheduleTunnelWakeFallback(final int targetIdx, final String title, final String body, final String targetName, final String lineName, final String platform) {
        cancelTunnelFallback();
        tunnelWakeFallbackRunnable = () -> {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            if (!prefs.getBoolean("active", false) || !prefs.getBoolean("wakeAlarmEnabled", true)) return;
            launchMetroWakeAlarm("wake-" + targetIdx, title, body, targetName, lineName, platform);
        };
        // Underground tunnel GPS-loss safety trigger (~75s after entering previous station)
        mainHandler.postDelayed(tunnelWakeFallbackRunnable, 75_000L);
    }

    private void launchMetroWakeAlarm(String key, String title, String body, String stationName, String lineName, String platform) {
        loadFiredKeys(getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString("firedKeys", ""));
        if (firedKeys.contains(key)) return;
        firedKeys.add(key);
        saveFiredKeys();

        try {
            Intent alarmIntent = new Intent(this, AlarmForegroundService.class);
            alarmIntent.putExtra("alarmId", "METRO_" + (stationName != null ? stationName.toUpperCase() : "STOP"));
            alarmIntent.putExtra("title", title);
            alarmIntent.putExtra("body", body);
            alarmIntent.putExtra("trainNumber", cityName + " Metro");
            alarmIntent.putExtra("trainName", lineName != null ? lineName : "Metro Wake Alarm");
            alarmIntent.putExtra("stationCode", "METRO");
            alarmIntent.putExtra("stationName", stationName != null ? stationName : destinationName);
            alarmIntent.putExtra("platform", platform != null ? platform : "");
            alarmIntent.putExtra("triggerMinutes", 1);
            alarmIntent.putExtra("isTestAlarm", false);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(alarmIntent);
            } else {
                startService(alarmIntent);
            }
        } catch (Exception e) {
            Log.w(TAG, "AlarmForegroundService fallback to notification in MetroTrackingService: " + e.getMessage());
            fireMetroAlert(key, title, body, true);
        }
    }

    private void checkAndTriggerStopAlerts(int idx) {
        JSONObject curr = stopsArray.optJSONObject(idx);
        if (curr == null) return;

        // Reload firedKeys & wake preferences from prefs so UI actions stay synchronized
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        wakeAlarmEnabled = prefs.getBoolean("wakeAlarmEnabled", true);
        wakeTriggerMode = prefs.getString("wakeTriggerMode", "ON_LEAVE_PREV");
        loadFiredKeys(prefs.getString("firedKeys", ""));

        String currName = curr.optString("name", "");
        boolean isOneBeforeInterchange = curr.optBoolean("isOneBeforeInterchange", false);
        boolean isAtInterchange = curr.optBoolean("isAtInterchange", false);
        boolean isOneBeforeDest = curr.optBoolean("isOneBeforeDest", false);
        boolean isFinalStop = curr.optBoolean("isFinalStop", false);
        String nextStation = curr.optString("nextStopName", destinationName);
        String nextLine = curr.optString("interchangeToLine", "");
        String nextPlat = curr.optString("interchangeToPlatform", "");
        int walkMins = curr.optInt("walkMinutes", 3);

        if (isOneBeforeInterchange) {
            String title = "Next stop: change line at " + nextStation;
            String body = "Now at " + currName + ". Next stop is " + nextStation + " — get down there and change to " + nextLine + ".";
            if (wakeAlarmEnabled && "AT_PREV_STOP".equals(wakeTriggerMode)) {
                launchMetroWakeAlarm("wake-" + (idx + 1), title, body, nextStation, nextLine.isEmpty() ? "Metro Interchange" : nextLine, nextPlat);
            } else {
                fireMetroAlert("pre-interchange-" + idx, title, body, true);
                if (wakeAlarmEnabled) {
                    scheduleTunnelWakeFallback(idx + 1, "Change Line at Next Stop: " + nextStation, body, nextStation, nextLine.isEmpty() ? "Metro Interchange" : nextLine, nextPlat);
                }
            }
        } else if (isAtInterchange) {
            cancelTunnelFallback();
            String title = "Get down now — " + currName;
            String body = "You reached " + currName + ". Get down and walk ~" + walkMins + " mins to " + nextLine + " (" + nextPlat + ").";
            if (wakeAlarmEnabled) {
                launchMetroWakeAlarm("wake-" + idx, title, body, currName, nextLine.isEmpty() ? "Metro Interchange" : nextLine, nextPlat);
            } else {
                fireMetroAlert("at-interchange-" + idx, title, body, true);
            }
        } else if (isOneBeforeDest) {
            String title = "Your stop is next — get ready";
            String body = "Now at " + currName + ". Next stop is " + destinationName + " — get ready to get down.";
            if (wakeAlarmEnabled && "AT_PREV_STOP".equals(wakeTriggerMode)) {
                launchMetroWakeAlarm("wake-" + (idx + 1), title, body, destinationName, "Final Metro Stop", "");
            } else {
                fireMetroAlert("pre-dest-" + idx, title, body, true);
                if (wakeAlarmEnabled) {
                    scheduleTunnelWakeFallback(idx + 1, "Get Ready — Arriving at " + destinationName, body, destinationName, "Final Metro Stop", "");
                }
            }
        } else if (isFinalStop) {
            cancelTunnelFallback();
            String title = "You reached " + currName;
            String body = "This is your final station (" + currName + "). Please get down now.";
            if (wakeAlarmEnabled) {
                launchMetroWakeAlarm("wake-" + idx, title, body, currName, "Final Metro Stop", "");
            } else {
                fireMetroAlert("at-dest-" + idx, title, body, true);
            }
        }
    }

    private void fireMetroAlert(String key, String title, String body, boolean chime) {
        if (firedKeys.contains(key)) return;
        firedKeys.add(key);
        saveFiredKeys();

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            Intent openIntent = new Intent(this, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(this, 8910 + firedKeys.size(), openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            Notification alert = new NotificationCompat.Builder(this, CHANNEL_ALERT_ID)
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                    .setPriority(NotificationCompat.PRIORITY_MAX)
                    .setCategory(NotificationCompat.CATEGORY_ALARM)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setAutoCancel(true)
                    .setContentIntent(pi)
                    .setVibrate(new long[]{0, 350, 150, 350, 150, 450})
                    .build();

            nm.notify(8950 + (firedKeys.size() % 40), alert);
        }

        if (chime) {
            playShortAlertTone();
        }
    }

    private void playShortAlertTone() {
        try {
            Vibrator vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vib != null && vib.hasVibrator()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vib.vibrate(VibrationEffect.createWaveform(new long[]{0, 300, 140, 300}, -1));
                } else {
                    vib.vibrate(new long[]{0, 300, 140, 300}, -1);
                }
            }
        } catch (Exception ignored) {}

        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            if (uri != null) {
                Ringtone ringtone = RingtoneManager.getRingtone(getApplicationContext(), uri);
                if (ringtone != null) ringtone.play();
            }
        } catch (Exception ignored) {}
    }

    private Notification buildStatusNotification() {
        JSONObject curr = stopsArray.optJSONObject(currentFlatIndex);
        String currName = curr != null ? curr.optString("name", "") : "";
        JSONObject next = stopsArray.optJSONObject(Math.min(stopsArray.length() - 1, currentFlatIndex + 1));
        String nextName = next != null ? next.optString("name", destinationName) : destinationName;

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 8902, openIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent stopIntent = new Intent(this, MetroTrackingService.class);
        stopIntent.setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 8903, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String spdLabel = simSpeed <= 0.6f ? "0.5x" : (simSpeed >= 1.5f ? "2x" : "1x");
        String title = simMode
                ? "🧪 Demo Sim (" + spdLabel + "): " + cityName + " Metro"
                : "🚇 " + cityName + " Metro tracking on";
        String body = (currName.isEmpty() ? "Heading to " : "Now at " + currName + " • Next: ") + nextName;

        return new NotificationCompat.Builder(this, CHANNEL_STATUS_ID)
                .setSmallIcon(android.R.drawable.ic_menu_compass)
                .setContentTitle(title)
                .setContentText(body)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOngoing(true)
                .setSilent(true)
                .setContentIntent(pi)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPi)
                .build();
    }

    private void updateStatusNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.notify(STATUS_NOTIFICATION_ID, buildStatusNotification());
        }
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel statusCh = new NotificationChannel(
                CHANNEL_STATUS_ID,
                "Metro Live Tracking",
                NotificationManager.IMPORTANCE_LOW
        );
        statusCh.setDescription("Keeps watching your Metro stops when screen is off or app is closed");
        statusCh.setSound(null, null);
        statusCh.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(statusCh);

        NotificationChannel alertCh = new NotificationChannel(
                CHANNEL_ALERT_ID,
                "Metro Get-Down Alerts",
                NotificationManager.IMPORTANCE_HIGH
        );
        alertCh.setDescription("Alerts 1 stop before you need to change lines or get down");
        alertCh.enableVibration(true);
        alertCh.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(alertCh);
    }

    private void loadFiredKeys(String raw) {
        if (raw == null || raw.isEmpty()) return;
        for (String k : raw.split(",")) {
            if (!k.trim().isEmpty()) firedKeys.add(k.trim());
        }
    }

    private void saveFiredKeys() {
        StringBuilder sb = new StringBuilder();
        for (String k : firedKeys) {
            if (sb.length() > 0) sb.append(",");
            sb.append(k);
        }
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString("firedKeys", sb.toString())
                .apply();
    }

    private static double haversineKm(double lat1, double lng1, double lat2, double lng2) {
        final double R = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return R * 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a));
    }

    private void stopMetroServiceCleanly() {
        cancelTunnelFallback();
        cancelSimLoop();
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean("active", false)
                .putBoolean("simMode", false)
                .putBoolean("simActive", false)
                .apply();
        if (locationManager != null && locationListener != null) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (Exception ignored) {}
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }
        stopForeground(true);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        cancelTunnelFallback();
        cancelSimLoop();
        if (locationManager != null && locationListener != null) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (Exception ignored) {}
        }
        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
