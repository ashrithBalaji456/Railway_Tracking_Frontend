import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, AlertTriangle, TrendingUp } from 'lucide-react';
import api, { getTrainDelayReport } from '../services/api';
import type { StationDelayItem, TrainDelayReport } from '../types';
import { formatClock12hWithDelay, formatDelayInHours, getDelayTextColorClass } from '../utils/liveStatusUtils';
import { getTrainSnapshotForDelayView } from '../utils/trainNavigationCache';

interface FullDelayLocationState {
  delayReport?: TrainDelayReport | null;
  train?: any;
  route?: any;
}

export default function TrainFullDelay() {
  const { trainNumber } = useParams<{ trainNumber: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const locState = (location.state as FullDelayLocationState | null) || null;
  const cachedSnap = trainNumber ? getTrainSnapshotForDelayView(trainNumber) : null;

  const [delayReport, setDelayReport] = useState<TrainDelayReport | null>(
    locState?.delayReport ?? cachedSnap?.delayReport ?? null
  );
  const [train, setTrain] = useState<any>(locState?.train ?? cachedSnap?.train ?? null);
  const [route, setRoute] = useState<any>(locState?.route ?? cachedSnap?.route ?? null);
  const [loading, setLoading] = useState<boolean>(!(locState?.delayReport ?? cachedSnap?.delayReport));
  const [error, setError] = useState<string>('');

  const prevTrainNumRef = useMemo(() => ({ current: trainNumber }), []);
  // Only fetch if user opened /trains/:trainNumber/delay directly without cached session data
  useEffect(() => {
    if (!trainNumber) return;
    const isRouteSwitch = prevTrainNumRef.current !== trainNumber;
    prevTrainNumRef.current = trainNumber;

    const freshSnap = getTrainSnapshotForDelayView(trainNumber);
    const freshLoc = locState?.delayReport && (!isRouteSwitch || locState?.train?.trainNumber === trainNumber)
      ? locState
      : null;
    const nextDelay = freshLoc?.delayReport ?? freshSnap?.delayReport ?? null;
    const nextTrain = freshLoc?.train ?? freshSnap?.train ?? null;
    const nextRoute = freshLoc?.route ?? freshSnap?.route ?? null;

    if (isRouteSwitch) {
      setDelayReport(nextDelay);
      setTrain(nextTrain);
      setRoute(nextRoute);
      setError('');
    } else if (delayReport) {
      return;
    }

    if (nextDelay) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([
      getTrainDelayReport(trainNumber),
      nextRoute ? Promise.resolve({ data: nextRoute }) : api.get(`/api/v1/trains/${trainNumber}/route`).catch(() => null),
      nextTrain ? Promise.resolve({ data: nextTrain }) : api.get(`/api/v1/trains/${trainNumber}`).catch(() => null),
    ])
      .then(([delayRes, routeRes, trainRes]: any[]) => {
        if (cancelled) return;
        if (delayRes?.data) {
          setDelayReport(delayRes.data);
        } else {
          setError('Historical delay details are unavailable for this train.');
        }
        if (routeRes?.data && !nextRoute) setRoute(routeRes.data);
        if (trainRes?.data && !nextTrain) setTrain(trainRes.data);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setError(err?.message || 'Unable to load full delay profile.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [trainNumber]);

  const stationRows = useMemo(() => {
    const routeStations: any[] = route?.stations || [];
    const byCode = new Map<string, any>();
    routeStations.forEach((st: any) => {
      const code = (st?.stationCode || '').toUpperCase();
      if (code) byCode.set(code, st);
    });

    const rawList: StationDelayItem[] = delayReport?.stationDelays && delayReport.stationDelays.length > 0
      ? delayReport.stationDelays
      : routeStations
          .filter((st: any) => st?.isHalt !== false)
          .map((st: any) => ({
            stationCode: st.stationCode,
            stationName: st.stationName,
            averageArrivalDelayMinutes: delayReport?.avgArrivalDelayMinutes ?? null,
            averageDepartureDelayMinutes: delayReport?.avgDepartureDelayMinutes ?? null,
            onTimePercentage: delayReport?.ontimePercentage ?? delayReport?.onTimePercentage ?? null,
          }));

    return rawList.map((item, idx) => {
      const code = (item.stationCode || '').toUpperCase();
      const matched = byCode.get(code);
      const isSource = idx === 0 && !matched?.arrivalTime;
      const isDest = idx === rawList.length - 1 && !matched?.departureTime;
      return {
        stationCode: item.stationCode || matched?.stationCode || '---',
        stationName: item.stationName || matched?.stationName || item.stationCode || 'Unknown Station',
        scheduledArrival: isSource ? null : (matched?.arrivalTime || null),
        scheduledDeparture: isDest ? null : (matched?.departureTime || null),
        avgArrivalDelayMinutes: item.averageArrivalDelayMinutes ?? null,
        avgDepartureDelayMinutes: item.averageDepartureDelayMinutes ?? null,
        onTimePercentage: item.onTimePercentage ?? null,
        isSource,
        isDest,
      };
    });
  }, [delayReport, route]);

  const summaryStats = useMemo(() => {
    const rawPct = delayReport?.ontimePercentage ?? delayReport?.onTimePercentage;
    const pct = rawPct != null && Number.isFinite(Number(rawPct)) ? Math.round(Number(rawPct)) : null;

    const rawAvg = delayReport?.avgArrivalDelayMinutes ?? delayReport?.historicalAverageDelayMinutes ?? null;
    const avg = rawAvg != null && Number.isFinite(Number(rawAvg)) ? Number(rawAvg) : null;

    let maxDelay = delayReport?.maxArrivalDelayMinutes ?? null;
    let maxCode = delayReport?.maxDelayStationCode ?? null;
    let maxName = delayReport?.maxDelayStationName ?? null;

    if (maxDelay == null && stationRows.length > 0) {
      stationRows.forEach((row) => {
        const arrD = row.avgArrivalDelayMinutes;
        const depD = row.avgDepartureDelayMinutes;
        const peak = arrD != null && depD != null ? Math.max(arrD, depD) : (arrD ?? depD ?? null);
        if (peak != null && (maxDelay == null || peak > maxDelay)) {
          maxDelay = peak;
          maxCode = row.stationCode;
          maxName = row.stationName;
        }
      });
    }

    return { pct, avg, maxDelay, maxCode, maxName };
  }, [delayReport, stationRows]);

  const getSeverityColors = (delayMinutes: number | null) => {
    if (delayMinutes == null || delayMinutes <= 0) {
      return {
        dot: delayMinutes != null && delayMinutes < 0 ? 'bg-sky-500 border-sky-300/60' : 'bg-slate-400 border-slate-300/60',
        text: getDelayTextColorClass(delayMinutes),
      };
    }
    if (delayMinutes <= 20) {
      return {
        dot: 'bg-amber-400 border-amber-200/60',
        text: 'text-amber-400',
      };
    }
    return {
      dot: 'bg-rose-500 border-rose-300/60',
      text: 'text-rose-400',
    };
  };

  return (
    <div className="space-y-4 pb-8 w-full px-0 sm:px-2">
      {/* Top Header with Back Button */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 flex items-center justify-between gap-3 sticky top-16 z-30 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="p-2 rounded-lg bg-slate-950 hover:bg-slate-850 border border-slate-800 text-slate-200 transition cursor-pointer shrink-0"
            aria-label="Back to train tracking"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono font-extrabold text-indigo-300 bg-indigo-950/70 border border-indigo-800/60 px-2 py-0.5 rounded">
                {trainNumber}
              </span>
              <h1 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                {train?.trainName || delayReport?.trainName || `Train ${trainNumber}`}
              </h1>
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              Full Historical Delay Breakdown • All delays shown in hours
            </p>
          </div>
        </div>

        {delayReport?.punctualityGrade && (
          <span
            className={`px-2.5 py-1 rounded text-xs font-black uppercase shrink-0 ${
              delayReport.punctualityGrade === 'A' || delayReport.punctualityGrade === 'A+'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : delayReport.punctualityGrade === 'B'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                  : delayReport.punctualityGrade === 'C'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
            }`}
          >
            Grade {delayReport.punctualityGrade.replace(/^GRADE\s+/i, '')}
          </span>
        )}
      </div>

      {loading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 flex flex-col items-center justify-center gap-3 text-slate-400 text-sm">
          <Clock className="w-6 h-6 animate-spin text-indigo-400" />
          <span>Loading station-wise historical delay profile...</span>
        </div>
      ) : error ? (
        <div className="bg-red-950/40 border border-red-800/60 rounded-xl p-5 flex items-center gap-3 text-red-300 text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : (
        <>
          {/* Summary KPI Strip: Punctual | Average Delay (hours) | Most Delayed (hours) */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid grid-cols-3 divide-x divide-slate-800 shadow-lg">
            <div className="pr-2 sm:pr-4 text-center">
              <div className="text-[11px] text-slate-400 font-medium">Punctual</div>
              <div className="text-xl sm:text-2xl font-black text-slate-100 mt-1">
                {summaryStats.pct != null ? `${summaryStats.pct}%` : 'N/A'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">On-time rate</div>
            </div>

            <div className="px-2 sm:px-4 text-center">
              <div className="text-[11px] text-slate-400 font-medium">Average Delay</div>
              <div className="text-xl sm:text-2xl font-black text-amber-400 mt-1">
                {summaryStats.avg != null
                  ? formatDelayInHours(summaryStats.avg, { zeroText: '0h 0m' })
                  : 'N/A'}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Average arrival</div>
            </div>

            <div className="pl-2 sm:pl-4 text-center">
              <div className="text-[11px] text-slate-400 font-medium">Most Delayed</div>
              <div className="text-xl sm:text-2xl font-black text-rose-400 mt-1">
                {summaryStats.maxDelay != null
                  ? formatDelayInHours(summaryStats.maxDelay, { includeSign: true, zeroText: '0h 0m' })
                  : 'N/A'}
              </div>
              <div className="text-[10px] text-slate-400 font-mono mt-0.5 truncate">
                {summaryStats.maxCode || 'N/A'}
              </div>
            </div>
          </div>

          {/* Station-wise Historical Delay Timeline */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-400" />
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                  Station-Wise Average Delay
                </span>
              </div>
              <span className="text-xs text-slate-400 font-semibold">
                {stationRows.length} stops
              </span>
            </div>

            <div className="px-4 py-2 border-b border-slate-800/70 grid grid-cols-[78px_1fr_78px] sm:grid-cols-[100px_1fr_100px] text-[11px] font-semibold text-slate-400 bg-slate-950/30">
              <span>Arrival</span>
              <span className="text-center">Station</span>
              <span className="text-right">Departure</span>
            </div>

            {stationRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                {delayReport?.remarks || 'Per-station historical delay breakdown is unavailable for this train.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-800/60">
                {stationRows.map((row, index) => {
                  const arrDelay = row.avgArrivalDelayMinutes;
                  const depDelay = row.avgDepartureDelayMinutes;
                  const rowSeverityDelay = arrDelay ?? depDelay;
                  const sev = getSeverityColors(rowSeverityDelay);

                  const expArr = row.scheduledArrival
                    ? formatClock12hWithDelay(row.scheduledArrival, arrDelay)
                    : null;
                  const expDep = row.scheduledDeparture
                    ? formatClock12hWithDelay(row.scheduledDeparture, depDelay)
                    : null;

                  return (
                    <div
                      key={`${row.stationCode}-${index}`}
                      className="px-3.5 sm:px-4 py-3 grid grid-cols-[78px_1fr_78px] sm:grid-cols-[100px_1fr_100px] items-center gap-2 hover:bg-slate-800/30 transition"
                    >
                      {/* Arrival Column */}
                      <div className="text-left leading-tight">
                        {row.isSource ? (
                          <span className="text-xs text-slate-500 font-medium">Source</span>
                        ) : (
                          <>
                            {row.scheduledArrival && (
                              <div className="text-[11px] text-slate-400">
                                {formatClock12hWithDelay(row.scheduledArrival, 0)}
                              </div>
                            )}
                            {expArr && (
                              <div className={`text-xs font-extrabold ${arrDelay && arrDelay > 0 ? 'text-amber-300' : 'text-slate-200'}`}>
                                {expArr}
                              </div>
                            )}
                            <div className={`text-[11px] font-bold ${getSeverityColors(arrDelay).text}`}>
                              {arrDelay != null
                                ? formatDelayInHours(arrDelay, { includeSign: true, zeroText: '0h 0m' })
                                : '--'}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Station Column with Vertical Spine Indicator */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className={`w-3 h-3 rounded-full border shrink-0 ${sev.dot}`} />
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                            {row.stationName}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400 uppercase flex items-center gap-2">
                            <span>{row.stationCode}</span>
                            {row.onTimePercentage != null && (
                              <span className="text-slate-500">• {Math.round(row.onTimePercentage)}% on-time</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Departure Column */}
                      <div className="text-right leading-tight">
                        {row.isDest ? (
                          <span className="text-xs text-slate-500 font-medium">Dest</span>
                        ) : (
                          <>
                            {row.scheduledDeparture && (
                              <div className="text-[11px] text-slate-400">
                                {formatClock12hWithDelay(row.scheduledDeparture, 0)}
                              </div>
                            )}
                            {expDep && (
                              <div className={`text-xs font-extrabold ${depDelay && depDelay > 0 ? 'text-amber-300' : 'text-slate-200'}`}>
                                {expDep}
                              </div>
                            )}
                            <div className={`text-[11px] font-bold ${getSeverityColors(depDelay).text}`}>
                              {depDelay != null
                                ? formatDelayInHours(depDelay, { includeSign: true, zeroText: '0h 0m' })
                                : '--'}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
