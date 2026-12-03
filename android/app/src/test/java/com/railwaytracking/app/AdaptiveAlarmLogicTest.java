package com.railwaytracking.app;

import static org.junit.Assert.*;

import org.junit.Test;

public class AdaptiveAlarmLogicTest {

    @Test
    public void landmarkPastClockEtaFollowsPhysicalDistanceCadence() {
        // At 10.4 km away past expected clock time, poll every 2 minutes instead of spinning at 30s
        assertEquals(2 * 60 * 1000L, AdaptiveAlarmManager.computeAdaptivePollIntervalMillis(0L, 10.4, true));
        // Inside 5 km escalates to 60s
        assertEquals(60 * 1000L, AdaptiveAlarmManager.computeAdaptivePollIntervalMillis(0L, 4.2, true));
        // Inside 2 km escalates to 30s
        assertEquals(30 * 1000L, AdaptiveAlarmManager.computeAdaptivePollIntervalMillis(0L, 1.5, true));
    }

    @Test
    public void estimateDynamicEtaScalesWithRemainingDistance() {
        long eta10Km = AdaptiveAlarmManager.estimateDynamicEtaMillis(10.4);
        assertTrue("Expected ~14m at 10.4km", eta10Km >= 12 * 60 * 1000L && eta10Km <= 16 * 60 * 1000L);
        assertEquals(2 * 60 * 1000L, AdaptiveAlarmManager.estimateDynamicEtaMillis(0.5));
    }
}
