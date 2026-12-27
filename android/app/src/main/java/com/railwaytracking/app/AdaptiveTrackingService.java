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
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * AdaptiveTrackingService:
 * Continuous Foreground Service that actively polls Indian Railways live telemetry
 * while an alarm is armed. Because it runs as a DATA_SYNC Foreground Service with
 * a wake lock, Android OS NEVER throttles or suppresses its network requests in Doze mode!
 * 
 * If a train speeds up, runs early, or arrives ahead of schedule, this service triggers
 * the loud wake-up alarm immediately so the passenger never misses their station.
 */
public class AdaptiveTrackingService extends Service {

    private static final String TAG = "AdaptiveTrackingService";
    public static final String CHANNEL_ID = "railtrack_adaptive_guardian_v2";
    public static final String CHANNEL_NAME = "RailTrack Live Journey Guardian";
    public static final int NOTIFICATION_ID = 8803;
    public static final String ACTION_STOP = "com.railwaytracking.app.ACTION_STOP_TRACKING";

    private PowerManager.WakeLock wakeLock;
    private LocationManager locationManager;
    private LocationListener onboardGpsListener;
    private long lastGpsTriggerEvalMs = 0L;
    private volatile boolean isRingingAlarm = false;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean isTracking = false;

    // Active polling interval: every 5 minutes while armed
    private static final long POLL_INTERVAL_MS = 5 * 60 * 1000L;
    private volatile long currentPollIntervalMs = POLL_INTERVAL_MS;

    private final Runnable pollTask = new Runnable() {
        @Override
        public void run() {
            if (!isTracking) return;
            performLiveTelemetryCheck();
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        // Use short per-check CPU locks inside performLiveTelemetryCheck instead of holding a permanent 12h wake lock!
    }

    @Override
    public void onTimeout(int startId, int fgsType) {
        // Android 15+ (API 35+) enforces a 6h/24h dataSync FGS limit; stop cleanly and hand off to AlarmManager!
        Log.w(TAG, "Foreground service timeout reached (type=" + fgsType + "); stopping gracefully.");
        stopTracking();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopTracking();
            return START_NOT_STICKY;
        }

        SharedPreferences prefs = getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject alarmsMap = AdaptiveAlarmManager.getAlarmsMap(prefs);

        if (alarmsMap.length() == 0) {
            Log.d(TAG, "No active alarms found. Stopping AdaptiveTrackingService.");
            stopTracking();
            return START_NOT_STICKY;
        }

        String trainNumber = prefs.getString("trainNumber", "");
        String stationName = prefs.getString("stationName", "Destination");
        int triggerMinutes = prefs.getInt("triggerMinutes", 30);

        Notification notification = buildGuardianNotification(trainNumber, stationName, triggerMinutes, alarmsMap.length());

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int serviceType = 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                serviceType = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
                boolean hasLoc = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                        || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
                if (hasLoc) {
                    serviceType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
                }
            }
            try {
                startForeground(NOTIFICATION_ID, notification, serviceType);
            } catch (Exception ex) {
                Log.w(TAG, "startForeground with type failed, trying dataSync fallback: " + ex.getMessage());
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                    } else {
                        startForeground(NOTIFICATION_ID, notification);
                    }
                } catch (Exception fallbackEx) {
                    Log.e(TAG, "Unable to enter foreground safely in AdaptiveTrackingService", fallbackEx);
                    stopTracking();
                    return START_NOT_STICKY;
                }
            }
        } else {
            try {
                startForeground(NOTIFICATION_ID, notification);
            } catch (Exception ex) {
                Log.e(TAG, "Unable to enter foreground in AdaptiveTrackingService", ex);
                stopTracking();
                return START_NOT_STICKY;
            }
        }

        isTracking = true;
        isRingingAlarm = false;
        syncOnboardGpsListener(prefs, alarmsMap);
        // Run fresh check after 10 seconds whenever alarm is armed/updated, then follow adaptive cadence
        handler.removeCallbacks(pollTask);
        handler.postDelayed(pollTask, 10000L);
        Log.d(TAG, "AdaptiveTrackingService active in foreground. Continuous telemetry polling scheduled.");

        return START_STICKY;
    }

    private void syncOnboardGpsListener(SharedPreferences prefs, JSONObject alarmsMap) {
        boolean anyOnboardGps = false;
        Iterator<String> keys = alarmsMap.keys();
        while (keys.hasNext()) {
            JSONObject alarm = alarmsMap.optJSONObject(keys.next());
            if (alarm == null) continue;
            String tn = alarm.optString("trainNumber", "").trim();
            if (!tn.isEmpty() && prefs.getBoolean("onboard_gps_mode_" + tn, false)) {
                anyOnboardGps = true;
                break;
            }
        }
        if (!anyOnboardGps) {
            stopOnboardGpsListener();
            return;
        }
        boolean hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!hasFine && !hasCoarse) {
            return;
        }
        if (locationManager == null) {
            locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        }
        if (locationManager == null || onboardGpsListener != null) return;

        onboardGpsListener = new LocationListener() {
            @Override
            public void onLocationChanged(Location location) {
                if (!isTracking || isRingingAlarm) return;
                long now = System.currentTimeMillis();
                if (now - lastGpsTriggerEvalMs >= 10_000L) {
                    lastGpsTriggerEvalMs = now;
                    performLiveTelemetryCheck();
                }
            }
            @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
            @Override public void onProviderEnabled(String provider) {}
            @Override public void onProviderDisabled(String provider) {}
        };

        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000L, 10f, onboardGpsListener, Looper.getMainLooper());
            }
        } catch (Exception ignored) {}
        try {
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 15000L, 25f, onboardGpsListener, Looper.getMainLooper());
            }
        } catch (Exception ignored) {}
    }

    private void stopOnboardGpsListener() {
        if (locationManager != null && onboardGpsListener != null) {
            try {
                locationManager.removeUpdates(onboardGpsListener);
            } catch (Exception ignored) {}
        }
        onboardGpsListener = null;
    }

    private void performLiveTelemetryCheck() {
        executor.execute(() -> {
            try {
                SharedPreferences prefs = getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
                JSONObject alarmsMap = AdaptiveAlarmManager.getAlarmsMap(prefs);

                if (alarmsMap.length() == 0) {
                    handler.post(this::stopTracking);
                    return;
                }

                long minIntervalAcrossAlarms = 60 * 60 * 1000L;
                java.util.HashMap<String, JSONObject> passLiveCache = new java.util.HashMap<>();
                Iterator<String> keys = alarmsMap.keys();
                while (keys.hasNext()) {
                    String alarmId = keys.next();
                    JSONObject alarm = alarmsMap.optJSONObject(alarmId);
                    if (alarm == null) continue;

                    String trainNumber = alarm.optString("trainNumber", "");
                    String trainName = alarm.optString("trainName", "Train " + trainNumber);
                    String stationCode = alarm.optString("stationCode", "");
                    String stationName = alarm.optString("stationName", stationCode);
                    int triggerMinutes = alarm.optInt("triggerMinutes", 30);
                    String journeyDate = alarm.optString("journeyDate", "");
                    int arrivalDayOffset = alarm.optInt("arrivalDayOffset", -1);
                    String backendUrl = AdaptiveAlarmManager.sanitizeBackendUrl(alarm.optString("backendUrl", ""));
                    long currentTargetMillis = alarm.optLong("targetTriggerMillis", 0L);
                    String platform = alarm.optString("platform", "");
                    boolean isFixedSnooze = alarm.optBoolean("isFixedSnooze", false);
                    long fixedSnoozeTargetMillis = alarm.optLong("fixedSnoozeTargetMillis", 0L);

                    if (trainNumber.isEmpty() || stationCode.isEmpty()) continue;

                    // Honor active fixed snooze BEFORE distance/GPS/arrival triggers
                    if (isFixedSnooze && fixedSnoozeTargetMillis > System.currentTimeMillis()) {
                        minIntervalAcrossAlarms = Math.min(minIntervalAcrossAlarms, Math.max(60_000L, fixedSnoozeTargetMillis - System.currentTimeMillis()));
                        continue;
                    }

                    // 0-API-call Offline GPS path when user switched ON "I am in train"
                    AdaptiveAlarmManager.OfflineGpsEvalResult gpsRes =
                            AdaptiveAlarmManager.getInstance().evaluateOfflineGpsForAlarm(
                                    this, trainNumber, stationCode, triggerMinutes, currentTargetMillis);
                    if (gpsRes.handled) {
                        AdaptiveAlarmManager.stampOfflineGpsHandled(this, alarmId);
                        Log.d(TAG, String.format(Locale.US,
                                "Service offline GPS check for %s (%s): %.1f km left, %.0f km/h (0 API calls)",
                                trainNumber, stationCode, gpsRes.remainingKm, gpsRes.speedKmph));
                        if (gpsRes.shouldRingNow) {
                            triggerAlarmNow(stationName, trainNumber, stationCode, platform, triggerMinutes);
                            return;
                        }
                        long nowMs = System.currentTimeMillis();
                        long effTarget = gpsRes.newTargetMillis > nowMs + 10_000L ? gpsRes.newTargetMillis : currentTargetMillis;
                        if (gpsRes.newTargetMillis > nowMs + 10_000L && Math.abs(gpsRes.newTargetMillis - currentTargetMillis) >= 120_000L) {
                            synchronized (AdaptiveAlarmManager.SYNC_COORD_LOCK) {
                                JSONObject freshMap = AdaptiveAlarmManager.getAlarmsMap(prefs);
                                JSONObject freshAlarm = freshMap.optJSONObject(alarmId);
                                if (freshAlarm != null) {
                                    freshAlarm.put("targetTriggerMillis", gpsRes.newTargetMillis);
                                    freshAlarm.put("lastSyncMillis", nowMs);
                                    freshMap.put(alarmId, freshAlarm);
                                    prefs.edit().putString(AdaptiveAlarmManager.PREF_ALARMS_MAP, freshMap.toString()).apply();
                                }
                            }
                            AdaptiveAlarmManager.putLastKnownDistanceKm(prefs, trainNumber, gpsRes.interpolatedDistKm);
                            AdaptiveAlarmManager.getInstance().scheduleAlarmClock(
                                    this, gpsRes.newTargetMillis, trainNumber, trainName, stationCode, stationName, platform, triggerMinutes);
                        } else {
                            AdaptiveAlarmManager.putLastKnownDistanceKm(prefs, trainNumber, gpsRes.interpolatedDistKm);
                        }
                        AdaptiveAlarmManager.getInstance().postTelemetryStatusNotification(
                                this, trainNumber, stationName, stationCode, 0, gpsRes.etaClockStr, effTarget, nowMs + gpsRes.nextPollMs, gpsRes.remainingKm, triggerMinutes);
                        updateNotification(trainNumber, stationName, triggerMinutes, effTarget, gpsRes.remainingKm);
                        minIntervalAcrossAlarms = Math.min(minIntervalAcrossAlarms, gpsRes.nextPollMs);
                        continue;
                    }

                    String passKey = trainNumber.trim() + "|" + journeyDate.trim();
                    JSONObject root = passLiveCache.get(passKey);
                    if (root == null) {
                        long deferMs = AdaptiveAlarmManager.tryReserveSyncSlot(this, trainNumber, alarmId, 90_000L);
                        if (deferMs > 0L) {
                            Log.d(TAG, "Skipping duplicate service sync for [" + alarmId + "]. Next check in " + (deferMs / 1000) + "s.");
                            minIntervalAcrossAlarms = Math.min(minIntervalAcrossAlarms, deferMs);
                            continue;
                        }

                        StringBuilder urlBuilder = new StringBuilder(backendUrl)
                                .append("/api/v1/trains/")
                                .append(java.net.URLEncoder.encode(trainNumber, "UTF-8"))
                                .append("/live");

                        if (!journeyDate.isEmpty()) {
                            urlBuilder.append("?journeyDate=").append(java.net.URLEncoder.encode(journeyDate.trim(), "UTF-8"));
                        }

                        HttpURLConnection conn = null;
                        StringBuilder sb = new StringBuilder();
                        try {
                            URL url = new URL(urlBuilder.toString());
                            conn = (HttpURLConnection) url.openConnection();
                            conn.setRequestMethod("GET");
                            conn.setConnectTimeout(15000);
                            conn.setReadTimeout(15000);
                            conn.setRequestProperty("Accept", "application/json");

                            int responseCode = conn.getResponseCode();
                            if (responseCode != 200) {
                                AdaptiveAlarmManager.clearSyncSlotOnFailure(this, trainNumber, alarmId);
                                AdaptiveAlarmManager.markSyncOutcome(this, alarmId, false);
                                long retryDelay = AdaptiveAlarmManager.computeOfflineRetryDelayMillis(currentTargetMillis);
                                Log.w(TAG, "Live check HTTP " + responseCode + " for train " + trainNumber + ". Retrying in " + (retryDelay / 60000) + "m.");
                                minIntervalAcrossAlarms = Math.min(minIntervalAcrossAlarms, retryDelay);
                                continue;
                            }

                            try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream()))) {
                                String line;
                                while ((line = reader.readLine()) != null) {
                                    sb.append(line);
                                }
                            }
                        } finally {
                            if (conn != null) conn.disconnect();
                        }

                        root = new JSONObject(sb.toString());
                        if (!root.optBoolean("success", false) || !root.has("data")) {
                            AdaptiveAlarmManager.clearSyncSlotOnFailure(this, trainNumber, alarmId);
                            AdaptiveAlarmManager.markSyncOutcome(this, alarmId, false);
                            long retryDelay = AdaptiveAlarmManager.computeOfflineRetryDelayMillis(currentTargetMillis);
                            minIntervalAcrossAlarms = Math.min(minIntervalAcrossAlarms, retryDelay);
                            continue;
                        }
                        AdaptiveAlarmManager.markSyncOutcome(this, alarmId, true);
                        passLiveCache.put(passKey, root);
                    }

                    JSONObject data = root.getJSONObject("data");
                    int currentDelay = data.optInt("delayMinutes", 0);
                    JSONArray stations = data.optJSONArray("stations");

                    boolean stationFound = false;
                    String liveArrival = null;
                    boolean isAtStation = false;
                    String livePlatform = platform;
                    double targetDistanceKm = alarm.optDouble("distanceKm", -1.0);
                    String scheduledTime = alarm.optString("scheduledTime", "");
                    int currentSeq = -1;
                    int targetSeq = -1;
                    double currentDist = -1.0;
                    String currentStationCodeFromData = data.optString("currentStationCode", "");

                    if (stations != null) {
                        for (int i = 0; i < stations.length(); i++) {
                            JSONObject st = stations.getJSONObject(i);
                            String code = st.optString("stationCode", "");
                            int seq = st.optInt("sequenceNumber", i + 1);
                            String status = st.optString("status", "").toUpperCase();

                            boolean passed = status.equals("PASSED") || status.equals("DEPARTED") || status.equals("AT_STATION") || status.equals("ARRIVED") || code.equalsIgnoreCase(currentStationCodeFromData);
                            if (passed) {
                                if (seq > currentSeq) currentSeq = seq;
                                if (st.has("distance") && !st.isNull("distance")) {
                                    double d = st.optDouble("distance", -1.0);
                                    if (d > currentDist) currentDist = d;
                                }
                            }

                            if (code.equalsIgnoreCase(stationCode)) {
                                stationFound = true;
                                targetSeq = seq;
                                String rawExp = st.optString("expectedArrival", "");
                                if (rawExp != null && !rawExp.isEmpty() && !rawExp.equalsIgnoreCase("null")) {
                                    liveArrival = rawExp;
                                } else {
                                    liveArrival = "";
                                }
                                String rawSched = st.optString("scheduledArrival", st.optString("scheduledDeparture", st.optString("arrivalTime", st.optString("departureTime", ""))));
                                if (rawSched != null && !rawSched.isEmpty() && !rawSched.equalsIgnoreCase("null")) {
                                    if (scheduledTime.isEmpty() || scheduledTime.equalsIgnoreCase("null")) {
                                        scheduledTime = rawSched;
                                    }
                                }
                                if (status.equals("AT_STATION") || status.equals("ARRIVED")) {
                                    isAtStation = true;
                                }
                                if (st.has("platform")) {
                                    String rawPlat = st.optString("platform", "");
                                    if (!rawPlat.isEmpty() && !rawPlat.equalsIgnoreCase("null") && !rawPlat.equalsIgnoreCase("undefined")) {
                                        livePlatform = rawPlat;
                                    }
                                }
                                if (st.has("distance") && !st.isNull("distance")) {
                                    targetDistanceKm = st.optDouble("distance", targetDistanceKm);
                                }
                            }
                        }
                    }

                    if (data.has("currentDistanceKm") && !data.isNull("currentDistanceKm")) {
                        double liveDist = data.optDouble("currentDistanceKm", -1.0);
                        if (liveDist > currentDist) currentDist = liveDist;
                    }

                    // Fallback to persisted route station distances map if currentDist or targetDistanceKm missing
                    String stnDistJson = prefs.getString("station_distances_" + trainNumber, "{}");
                    try {
                        JSONObject distMap = new JSONObject(stnDistJson);
                        if (currentDist <= 0 && !currentStationCodeFromData.isEmpty() && distMap.has(currentStationCodeFromData.toUpperCase())) {
                            currentDist = distMap.optDouble(currentStationCodeFromData.toUpperCase(), -1.0);
                        }
                        if (targetDistanceKm <= 0 && distMap.has(stationCode.toUpperCase())) {
                            targetDistanceKm = distMap.optDouble(stationCode.toUpperCase(), -1.0);
                        }
                    } catch (Exception ignored) {}

                    // If train's current reported station matches target station, mark arrived
                    if (stationCode.equalsIgnoreCase(currentStationCodeFromData)) {
                        isAtStation = true;
                    }

                    if (currentDist > 0) {
                        AdaptiveAlarmManager.putLastKnownDistanceKm(prefs, trainNumber, currentDist);
                    }

                    // Origin Departure Guard & Smart Sleep Back-Off: Check if train has departed origin station
                    boolean isOriginStation = false;
                    boolean hasDepartedOrigin = true;
                    long millisUntilOriginDeparture = 0L;
                    if (stations != null && stations.length() > 0) {
                        JSONObject firstStation = stations.getJSONObject(0);
                        String firstCode = firstStation.optString("stationCode", "");
                        if (firstCode.equalsIgnoreCase(stationCode)) {
                            isOriginStation = true;
                        }
                        String firstStatus = firstStation.optString("status", "").toLowerCase();
                        String firstActualDep = firstStation.optString("actualDeparture", "");
                        String runStatus = data.optString("runStatus", data.optString("status", "")).toLowerCase();

                        boolean originDeparted = firstStatus.equals("departed") || firstStatus.equals("passed") || (!firstActualDep.isEmpty() && !firstActualDep.equalsIgnoreCase("null"));
                        boolean unstarted = runStatus.equals("not-started") || runStatus.equals("scheduled") || runStatus.equals("yet_to_start");
                        if (unstarted && !originDeparted) {
                            hasDepartedOrigin = false;
                            String originDepartureStr = firstStation.optString("scheduledDeparture",
                                    firstStation.optString("departureTime",
                                    firstStation.optString("expectedDeparture",
                                    data.optString("originDepartureTime", ""))));
                            if (!originDepartureStr.isEmpty()) {
                                long originDepMillis = AdaptiveAlarmManager.parseTimeWithJourneyDateToMillis(originDepartureStr, journeyDate, 0);
                                if (originDepMillis <= 0L) {
                                    originDepMillis = AdaptiveAlarmManager.calculateTriggerMillis(originDepartureStr, 0);
                                }
                                millisUntilOriginDeparture = originDepMillis - System.currentTimeMillis();
                            }
                        }
                    }

                    boolean isSequenceReached = (currentSeq > 0 && targetSeq > 0 && currentSeq >= targetSeq);
                    boolean isMilestoneDistanceReached = (targetDistanceKm > 0 && currentDist > 0 && currentDist >= (targetDistanceKm - 1.0));

                    if (isAtStation || isMilestoneDistanceReached || isSequenceReached) {
                        if (!isOriginStation && !hasDepartedOrigin) {
                            Log.d(TAG, "Train " + trainNumber + " has not yet departed origin station! Delaying downline alarm.");
                            continue;
                        }
                        Log.d(TAG, "Train " + trainNumber + " reached landmark milestone " + stationCode
                                + " (isAtStation=" + isAtStation + ", isSequenceReached=" + isSequenceReached + ", currentDist=" + currentDist + "km, target=" + targetDistanceKm + "km)! Firing alarm immediately.");
                        triggerAlarmNow(stationName, trainNumber, stationCode, livePlatform, triggerMinutes);
                        return;
                    }

                    // Far-distance + approach cadence (scales 60m -> 45m -> 20m -> 10m -> 5m -> 3m -> 2m -> 1m -> 45s -> 30s)
                    double remainingKmForCadence = (hasDepartedOrigin && targetDistanceKm > 0 && currentDist > 0 && targetDistanceKm >= currentDist)
                            ? (targetDistanceKm - currentDist)
                            : -1.0;

                    long newTargetMillis = 0L;
                    long expectedArrivalMillis = 0L;
                    if (stationFound || (!scheduledTime.isEmpty() && !scheduledTime.equalsIgnoreCase("null"))) {
                        expectedArrivalMillis = AdaptiveAlarmManager.resolveExpectedArrivalMillis(
                                stationFound ? liveArrival : null,
                                scheduledTime,
                                currentDelay,
                                journeyDate,
                                arrivalDayOffset
                        );
                        if (expectedArrivalMillis > 0) {
                            newTargetMillis = expectedArrivalMillis - (triggerMinutes * 60 * 1000L);
                        }
                    }

                    long effectiveTargetMillisForCadence = newTargetMillis > 0 ? newTargetMillis : currentTargetMillis;
                    long remainingToTargetForCadence = effectiveTargetMillisForCadence > 0
                            ? (effectiveTargetMillisForCadence - System.currentTimeMillis())
                            : (60 * 60 * 1000L);

                    long alarmIntervalMs;
                    if (!isOriginStation && !hasDepartedOrigin && millisUntilOriginDeparture > (60 * 60 * 1000L)) {
                        alarmIntervalMs = AdaptiveAlarmManager.computeOriginWaitDelayMillis(millisUntilOriginDeparture);
                        Log.d(TAG, "Train " + trainNumber + " unstarted from origin. Service polling relaxed to " + (alarmIntervalMs / 60000) + "m.");
                    } else {
                        alarmIntervalMs = AdaptiveAlarmManager.computeAdaptivePollIntervalMillis(
                                remainingToTargetForCadence,
                                remainingKmForCadence,
                                triggerMinutes == 0 && remainingToTargetForCadence <= 0
                        );
                    }
                    minIntervalAcrossAlarms = Math.min(minIntervalAcrossAlarms, alarmIntervalMs);

                    // Keep hardware RTC_WAKEUP (AdaptiveSyncReceiver) on the SAME shared multi-user wall-clock grid
                    // whenever cadence shortens (e.g. 10m -> 5m -> 2m inside 12 km) so screen-off Doze never misses a slot.
                    // The service Handler keeps its +20s stagger so AdaptiveSyncReceiver leads and tryReserveSyncSlot deduplicates.
                    long alarmAlignedDelay = alarmIntervalMs >= (2 * 60 * 1000L)
                            ? AdaptiveAlarmManager.alignDelayToSharedClockGrid(this, System.currentTimeMillis(), alarmIntervalMs)
                            : alarmIntervalMs;
                    AdaptiveAlarmManager.getInstance().scheduleNextSync(this, trainNumber, stationCode, alarmAlignedDelay, true);

                    boolean isLandmarkPastClockEta = (triggerMinutes == 0 && newTargetMillis > 0 && newTargetMillis <= System.currentTimeMillis()
                            && (remainingKmForCadence < 0 || remainingKmForCadence > 1.0));

                    if (newTargetMillis > 0) {
                        long shiftDelta = Math.abs(newTargetMillis - currentTargetMillis);
                        long remainingToNewTarget = newTargetMillis - System.currentTimeMillis();

                        // 2. Train running early: Target time reached or passed! Fire alarm now!
                        if (!isLandmarkPastClockEta && remainingToNewTarget <= 0) {
                            if (!isOriginStation && !hasDepartedOrigin) {
                                Log.d(TAG, "Train " + trainNumber + " has not yet departed origin station! Delaying downline alarm.");
                                continue;
                            }

                            // Landmark Alarms purely consider distance:
                            // Trigger ONLY IF physical distance condition is met!
                            if (triggerMinutes == 0) {
                                double remainingDist = (targetDistanceKm > 0 && currentDist > 0) ? Math.max(0.0, targetDistanceKm - currentDist) : -1.0;
                                if (isAtStation || isMilestoneDistanceReached || isSequenceReached || (remainingDist >= 0.0 && remainingDist <= 1.0)) {
                                    Log.d(TAG, "Shifted time passed and train physically arrived/within 1.0km of " + stationCode + "! Firing landmark alarm now.");
                                    triggerAlarmNow(stationName, trainNumber, stationCode, livePlatform, triggerMinutes);
                                    return;
                                }
                                long distPollMs = AdaptiveAlarmManager.computeAdaptivePollIntervalMillis(0L, remainingDist, true);
                                Log.d(TAG, "Target time passed for landmark alarm, train is " + remainingDist + "km away. Using distance cadence " + (distPollMs / 1000) + "s.");
                                minIntervalAcrossAlarms = Math.min(minIntervalAcrossAlarms, distPollMs);
                            } else {
                                Log.d(TAG, "Train running early or target reached! Firing alarm now!");
                                triggerAlarmNow(stationName, trainNumber, stationCode, livePlatform, triggerMinutes);
                                return;
                            }
                        }

                        // 3. Significant shift detected (>= 3 minutes): Reschedule system AlarmClock only if target is in the future!
                        if (isLandmarkPastClockEta) {
                            long backupTarget = System.currentTimeMillis() + Math.max(5 * 60 * 1000L, AdaptiveAlarmManager.estimateDynamicEtaMillis(remainingKmForCadence));
                            if (Math.abs(backupTarget - currentTargetMillis) >= (3 * 60 * 1000L)) {
                                synchronized (AdaptiveAlarmManager.SYNC_COORD_LOCK) {
                                    JSONObject freshMap = AdaptiveAlarmManager.getAlarmsMap(prefs);
                                    JSONObject freshAlarm = freshMap.optJSONObject(alarmId);
                                    if (freshAlarm != null) {
                                        freshAlarm.put("targetTriggerMillis", backupTarget);
                                        freshAlarm.put("platform", livePlatform);
                                        freshAlarm.put("lastSyncMillis", System.currentTimeMillis());
                                        freshMap.put(alarmId, freshAlarm);
                                        prefs.edit().putString(AdaptiveAlarmManager.PREF_ALARMS_MAP, freshMap.toString()).apply();
                                    }
                                }

                                AdaptiveAlarmManager.getInstance().scheduleAlarmClock(
                                        this,
                                        backupTarget,
                                        trainNumber,
                                        trainName,
                                        stationCode,
                                        stationName,
                                        livePlatform,
                                        triggerMinutes
                                );
                            }
                        } else if (shiftDelta >= (3 * 60 * 1000L)) {
                            Log.d(TAG, "Schedule shift detected for [" + alarmId + "] (" + (shiftDelta / 60000) + "m). Updating AlarmClock from "
                                    + currentTargetMillis + " to " + newTargetMillis);

                            synchronized (AdaptiveAlarmManager.SYNC_COORD_LOCK) {
                                JSONObject freshMap = AdaptiveAlarmManager.getAlarmsMap(prefs);
                                JSONObject freshAlarm = freshMap.optJSONObject(alarmId);
                                if (freshAlarm != null) {
                                    freshAlarm.put("targetTriggerMillis", newTargetMillis);
                                    if (liveArrival != null && !liveArrival.isEmpty() && !liveArrival.equalsIgnoreCase("null")) {
                                        freshAlarm.put("expectedArrival", liveArrival);
                                    }
                                    freshAlarm.put("platform", livePlatform);
                                    freshAlarm.put("lastSyncMillis", System.currentTimeMillis());
                                    freshMap.put(alarmId, freshAlarm);
                                    prefs.edit().putString(AdaptiveAlarmManager.PREF_ALARMS_MAP, freshMap.toString()).apply();
                                }
                            }

                            AdaptiveAlarmManager.getInstance().scheduleAlarmClock(
                                    this,
                                    newTargetMillis,
                                    trainNumber,
                                    trainName,
                                    stationCode,
                                    stationName,
                                    livePlatform,
                                    triggerMinutes
                            );

                            double remainingDist = (targetDistanceKm > 0 && currentDist > 0) ? Math.max(0.0, targetDistanceKm - currentDist) : -1.0;
                            AdaptiveAlarmManager.getInstance().postScheduleShiftNotification(
                                    this,
                                    trainNumber,
                                    stationName,
                                    newTargetMillis,
                                    currentDelay,
                                    remainingDist,
                                    triggerMinutes
                            );
                        }

                        long displayTargetMillis = isLandmarkPastClockEta
                                ? (System.currentTimeMillis() + AdaptiveAlarmManager.estimateDynamicEtaMillis(remainingKmForCadence))
                                : (shiftDelta >= (3 * 60 * 1000L) ? newTargetMillis : currentTargetMillis);
                        double remainingDistInfo = (targetDistanceKm > 0 && currentDist > 0) ? Math.max(0.0, targetDistanceKm - currentDist) : -1.0;
                        AdaptiveAlarmManager.getInstance().postTelemetryStatusNotification(
                                this,
                                trainNumber,
                                stationName,
                                stationCode,
                                currentDelay,
                                expectedArrivalMillis > 0 ? AdaptiveAlarmManager.formatTargetDateTime(expectedArrivalMillis) : liveArrival,
                                displayTargetMillis > 0 ? displayTargetMillis : newTargetMillis,
                                System.currentTimeMillis() + minIntervalAcrossAlarms,
                                remainingDistInfo,
                                triggerMinutes
                        );
                        if (displayTargetMillis > 0) {
                            updateNotification(trainNumber, stationName, triggerMinutes, displayTargetMillis, remainingDistInfo);
                        }
                    }
                }
                long nowAfterEval = System.currentTimeMillis();
                long alignedPollDelay = minIntervalAcrossAlarms >= (2 * 60 * 1000L)
                        ? AdaptiveAlarmManager.alignDelayToSharedClockGrid(this, nowAfterEval, minIntervalAcrossAlarms) + 20_000L
                        : minIntervalAcrossAlarms;
                currentPollIntervalMs = alignedPollDelay;
            } catch (Exception e) {
                Log.w(TAG, "Background telemetry check exception: " + e.getMessage());
                currentPollIntervalMs = Math.min(currentPollIntervalMs, 2 * 60 * 1000L);
            } finally {
                handler.post(() -> {
                    if (isTracking) {
                        handler.removeCallbacks(pollTask);
                        handler.postDelayed(pollTask, currentPollIntervalMs);
                    }
                });
            }
        });
    }

    private void triggerAlarmNow(String stationName, String trainNumber, String stationCode, String platform, int triggerMinutes) {
        if (isRingingAlarm) return;
        isRingingAlarm = true;
        isTracking = false;
        handler.removeCallbacks(pollTask);
        stopOnboardGpsListener();

        String cleanPlatform = (platform != null && !platform.equalsIgnoreCase("null") && !platform.equalsIgnoreCase("undefined")) ? platform : "";
        String alarmId = AdaptiveAlarmManager.buildAlarmId(trainNumber, stationCode);
        String title = triggerMinutes == 0
                ? ("🔔 Reached " + stationName)
                : ("🔔 " + stationName + " in " + triggerMinutes + " mins");
        String body = "Train " + trainNumber + " is near " + stationName + ". Tap to open or stop alarm.";

        // Dismiss stale progress notification so user never sees old distance (e.g. 5.9km away) while ringing
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            try {
                nm.cancel(AdaptiveAlarmManager.getNotificationId(trainNumber, stationCode));
            } catch (Exception ignored) {}
        }

        // Persist ringing state and dispatch approaching backup email if configured
        SharedPreferences ringPrefs = getSharedPreferences(AdaptiveAlarmManager.PREFS_NAME, Context.MODE_PRIVATE);
        ringPrefs.edit()
                .putString("ringing_alarm_id", alarmId)
                .putString("ringing_train_number", trainNumber)
                .putString("ringing_station_code", stationCode)
                .putString("ringing_station_name", stationName)
                .putString("ringing_platform", cleanPlatform)
                .putInt("ringing_trigger_minutes", triggerMinutes)
                .apply();
        JSONObject ringAlarm = AdaptiveAlarmManager.getAlarmsMap(ringPrefs).optJSONObject(alarmId);
        if (ringAlarm != null) {
            String backupEmail = ringAlarm.optString("backupEmail", "");
            if (backupEmail.contains("@")) {
                AdaptiveAlarmManager.dispatchBackupEmailAsync(
                        ringAlarm.optString("backendUrl", ""),
                        backupEmail,
                        trainNumber,
                        ringAlarm.optString("trainName", "Train " + trainNumber),
                        stationCode,
                        stationName,
                        cleanPlatform,
                        triggerMinutes,
                        null
                );
            }
        }

        // Post full-screen CATEGORY_ALARM notification with STOP ALARM action directly from this active FGS
        if (nm != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel ch = new NotificationChannel(
                        AlarmForegroundService.CHANNEL_ID,
                        AlarmForegroundService.CHANNEL_NAME,
                        NotificationManager.IMPORTANCE_HIGH
                );
                ch.setDescription("Continuous foreground departure alarms");
                ch.enableVibration(true);
                ch.setVibrationPattern(new long[]{0, 500, 250, 500, 250, 1000});
                ch.setSound(null, null);
                ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                ch.setBypassDnd(true);
                nm.createNotificationChannel(ch);
            }

            Intent mainIntent = new Intent(this, MainActivity.class);
            mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            mainIntent.putExtra("from_alarm", true);
            PendingIntent fullPi = PendingIntent.getActivity(
                    this, 1001, mainIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            Intent stopIntent = new Intent(this, StopAlarmReceiver.class);
            stopIntent.setAction(StopAlarmReceiver.ACTION_STOP_ALARM);
            PendingIntent stopPi = PendingIntent.getBroadcast(
                    this, 1002, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            Notification alarmNotif = new NotificationCompat.Builder(this, AlarmForegroundService.CHANNEL_ID)
                    .setSmallIcon(getApplicationInfo().icon != 0 ? getApplicationInfo().icon : android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle(title)
                    .setContentText(body)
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

            nm.notify(AlarmForegroundService.NOTIFICATION_ID, alarmNotif);
        }

        // Play continuous STREAM_ALARM audio + looping vibration DIRECTLY inside this active foreground service
        // (avoids Android 14–16 background FGS-to-FGS mediaPlayback ForegroundServiceStartNotAllowedException
        // and keeps WakeLock + foreground priority alive until user presses STOP ALARM).
        AlarmSoundPlayer.getInstance().startAlarm(this);

        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            android.app.KeyguardManager km = (android.app.KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            boolean isScreenOn = pm != null && pm.isInteractive();
            boolean isLocked = km != null && km.isKeyguardLocked();
            if (!isScreenOn || isLocked) {
                Intent mainIntent = new Intent(this, MainActivity.class);
                mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                mainIntent.putExtra("from_alarm", true);
                startActivity(mainIntent);
            }
        } catch (Exception ex) {
            Log.w(TAG, "Could not launch MainActivity over lock screen: " + ex.getMessage());
        }
    }

    private Notification buildGuardianNotification(String trainNumber, String stationName, int triggerMinutes, int totalAlarms) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm != null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Background monitor ensuring you wake up even if your train is early or delayed");
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
        }

        Intent mainIntent = new Intent(this, MainActivity.class);
        mainIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 1003, mainIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent stopIntent = new Intent(this, StopAlarmReceiver.class);
        stopIntent.setAction(StopAlarmReceiver.ACTION_STOP_ALARM);
        PendingIntent stopPi = PendingIntent.getBroadcast(this, 1004, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String title = "🚆 Train " + trainNumber + " alarm is on";
        String body = "Watching train to " + stationName + (triggerMinutes == 0 ? " (rings at station)." : " (" + triggerMinutes + " mins before arrival).");
        if (totalAlarms > 1) {
            body = totalAlarms + " station alarms are on. Watching your train live.";
        }

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(title)
                .setContentText(body)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setOngoing(true)
                .setContentIntent(pi)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Turn Off", stopPi)
                .build();
    }

    private void updateNotification(String trainNumber, String stationName, int triggerMinutes, long targetMillis, double remainingKm) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        SimpleDateFormat sdf = new SimpleDateFormat("hh:mm a", Locale.getDefault());
        sdf.setTimeZone(AdaptiveAlarmManager.IST_TZ);
        String formatted = sdf.format(new Date(targetMillis));

        String title = "🚆 Train " + trainNumber + " alarm is on";
        String body = (triggerMinutes == 0 && remainingKm > 0)
                ? String.format(Locale.getDefault(), "%.1f km left to %s (reaching ~%s).", remainingKm, stationName, formatted)
                : ("Time changed for delay: alarm rings at " + formatted + " for " + stationName + ".");

        Intent mainIntent = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 1003, mainIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle(title)
                .setContentText(body)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setOngoing(true)
                .setContentIntent(pi)
                .build();

        nm.notify(NOTIFICATION_ID, notification);
    }

    public void stopTracking() {
        isTracking = false;
        isRingingAlarm = false;
        handler.removeCallbacks(pollTask);
        stopOnboardGpsListener();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(NOTIFICATION_ID);
        }

        if (wakeLock != null && wakeLock.isHeld()) {
            try {
                wakeLock.release();
            } catch (Exception ignored) {}
        }

        stopSelf();
        Log.d(TAG, "AdaptiveTrackingService stopped cleanly.");
    }

    @Override
    public void onDestroy() {
        stopTracking();
        executor.shutdownNow();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
