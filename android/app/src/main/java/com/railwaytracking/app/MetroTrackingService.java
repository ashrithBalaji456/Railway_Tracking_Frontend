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
            loadFiredKeys(prefs.getString("firedKeys", ""));
        } catch (Exception e) {
            Log.e(TAG, "Invalid metro route JSON: " + e.getMessage());
            stopMetroServiceCleanly();
            return START_NOT_STICKY;
        }

        Notification statusNotif = buildStatusNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int type = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                type = ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
            }
            try {
                startForeground(STATUS_NOTIFICATION_ID, statusNotif, type);
            } catch (Exception ex) {
                startForeground(STATUS_NOTIFICATION_ID, statusNotif);
            }
        } else {
            startForeground(STATUS_NOTIFICATION_ID, statusNotif);
        }

        startGpsUpdates();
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
    }

    private void checkAndTriggerStopAlerts(int idx) {
        JSONObject curr = stopsArray.optJSONObject(idx);
        if (curr == null) return;

        // Reload firedKeys from prefs so UI actions stay synchronized
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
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
            fireMetroAlert(
                "pre-interchange-" + idx,
                "Next stop: change line at " + nextStation,
                "Now at " + currName + ". Next stop is " + nextStation + " — get down there and change to " + nextLine + ".",
                true
            );
        } else if (isAtInterchange) {
            fireMetroAlert(
                "at-interchange-" + idx,
                "Get down now — " + currName,
                "You reached " + currName + ". Get down and walk ~" + walkMins + " mins to " + nextLine + " (" + nextPlat + ").",
                true
            );
        } else if (isOneBeforeDest) {
            fireMetroAlert(
                "pre-dest-" + idx,
                "Your stop is next — get ready",
                "Now at " + currName + ". Next stop is " + destinationName + " — get ready to get down.",
                true
            );
        } else if (isFinalStop) {
            fireMetroAlert(
                "at-dest-" + idx,
                "You reached " + currName,
                "This is your final station (" + currName + "). Please get down now.",
                true
            );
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

        String title = "🚇 " + cityName + " Metro tracking on";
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
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean("active", false)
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
