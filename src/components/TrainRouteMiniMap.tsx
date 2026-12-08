import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Crosshair, Maximize2, Minimize2, Satellite } from 'lucide-react';
import {
  computeTrackBearing,
  type EnrichedRouteStation,
  type GpsRouteSnapResult,
} from '../utils/offlineGpsTrainTracker';

interface TrainRouteMiniMapProps {
  trainNumber: string;
  trainName?: string;
  stations: EnrichedRouteStation[];
  bubbleStationCode?: string | null;
  liveStatus?: any | null;
  gpsSnap?: GpsRouteSnapResult | null;
  onboardGpsActive: boolean;
  armedAlarmCodes?: string[];
  onClose?: () => void;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const TrainRouteMiniMap: React.FC<TrainRouteMiniMapProps> = ({
  trainNumber,
  trainName,
  stations,
  bubbleStationCode,
  liveStatus,
  gpsSnap,
  onboardGpsActive,
  armedAlarmCodes = [],
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const trackLayerRef = useRef<L.LayerGroup | null>(null);
  const labelsLayerRef = useRef<L.LayerGroup | null>(null);
  const liveLayerRef = useRef<L.LayerGroup | null>(null);
  const liveMarkerRef = useRef<L.Marker | null>(null);
  const liveRawPinRef = useRef<L.CircleMarker | null>(null);
  const liveAnimRef = useRef<number | null>(null);
  const livePosRef = useRef<{ lat: number; lng: number; bearingDeg: number } | null>(null);
  const didInitialFitRef = useRef<string>('');

  const [expanded, setExpanded] = useState(false);

  const validStations = useMemo(
    () =>
      stations.filter(
        (s) =>
          typeof s.latitude === 'number' &&
          typeof s.longitude === 'number' &&
          (Math.abs(s.latitude) > 0.001 || Math.abs(s.longitude) > 0.001)
      ),
    [stations]
  );

  // Determine active train position (Onboard GPS snap takes priority when active)
  const trainPoint = useMemo(() => {
    if (onboardGpsActive && gpsSnap) {
      return {
        lat: gpsSnap.snappedLat,
        lng: gpsSnap.snappedLng,
        bearingDeg: gpsSnap.bearingDeg,
        speedKmph: gpsSnap.speedKmph,
        label: `${trainNumber} • ${gpsSnap.speedKmph} km/h (GPS)`,
        isGps: true,
      };
    }

    const activeIdx = bubbleStationCode
      ? validStations.findIndex(
          (s) => s.stationCode?.toUpperCase() === bubbleStationCode.toUpperCase()
        )
      : -1;

    if (
      liveStatus &&
      typeof liveStatus.latitude === 'number' &&
      typeof liveStatus.longitude === 'number' &&
      (Math.abs(liveStatus.latitude) > 0.001 || Math.abs(liveStatus.longitude) > 0.001)
    ) {
      let deg = 0;
      if (activeIdx >= 0 && activeIdx < validStations.length - 1) {
        const a = validStations[activeIdx];
        const b = validStations[activeIdx + 1];
        deg = computeTrackBearing(
          a.latitude as number,
          a.longitude as number,
          b.latitude as number,
          b.longitude as number
        );
      }
      return {
        lat: liveStatus.latitude as number,
        lng: liveStatus.longitude as number,
        bearingDeg: deg,
        speedKmph: Number(liveStatus.speed ?? 0),
        label: `${trainNumber} • ${liveStatus.speed ?? 0} km/h`,
        isGps: false,
      };
    }

    if (activeIdx >= 0) {
      const cur = validStations[activeIdx];
      const next = validStations[Math.min(validStations.length - 1, activeIdx + 1)];
      const deg =
        activeIdx < validStations.length - 1
          ? computeTrackBearing(
              cur.latitude as number,
              cur.longitude as number,
              next.latitude as number,
              next.longitude as number
            )
          : 0;
      return {
        lat: cur.latitude as number,
        lng: cur.longitude as number,
        bearingDeg: deg,
        speedKmph: Number(liveStatus?.speed ?? 0),
        label: `${cur.stationCode} • ${liveStatus?.speed ?? 0} km/h`,
        isGps: false,
      };
    }
    return null;
  }, [onboardGpsActive, gpsSnap, validStations, bubbleStationCode, liveStatus, trainNumber]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [21.1458, 79.0882],
      zoom: 6,
      minZoom: 4,
      maxZoom: 16,
      zoomControl: true,
    });

    // Dark OSM tiles (silently degrades to dark slate vector canvas when 100% offline)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    trackLayerRef.current = L.layerGroup().addTo(map);
    labelsLayerRef.current = L.layerGroup().addTo(map);
    liveLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      if (liveAnimRef.current !== null) cancelAnimationFrame(liveAnimRef.current);
      map.remove();
      mapRef.current = null;
      trackLayerRef.current = null;
      labelsLayerRef.current = null;
      liveLayerRef.current = null;
      liveMarkerRef.current = null;
      liveRawPinRef.current = null;
      livePosRef.current = null;
    };
  }, []);

  // Recompute map container size when expanded/collapsed
  useEffect(() => {
    const t = window.setTimeout(() => {
      mapRef.current?.invalidateSize({ animate: true });
    }, 220);
    return () => window.clearTimeout(t);
  }, [expanded]);

  // Render glowing train corridor, directional chevrons, stations, and frosted labels
  useEffect(() => {
    const map = mapRef.current;
    const trackLayer = trackLayerRef.current;
    const labelsLayer = labelsLayerRef.current;
    if (!map || !trackLayer || !labelsLayer) return;

    trackLayer.clearLayers();
    labelsLayer.clearLayers();

    if (validStations.length === 0) return;

    const activeCode =
      (onboardGpsActive && gpsSnap?.currentStation?.stationCode) ||
      bubbleStationCode?.toUpperCase() ||
      '';
    const activeIdx = activeCode
      ? validStations.findIndex((s) => s.stationCode?.toUpperCase() === activeCode)
      : -1;
    const alarmSet = new Set(armedAlarmCodes.map((c) => c.toUpperCase()));

    const allPts: [number, number][] = validStations.map((s) => [
      s.latitude as number,
      s.longitude as number,
    ]);

    // Split passed vs remaining corridor when live index known
    if (activeIdx > 0 && activeIdx < allPts.length - 1) {
      const passedPts = allPts.slice(0, activeIdx + 1);
      const aheadPts = allPts.slice(activeIdx);

      // Passed stretch: subtle emerald glass glow
      L.polyline(passedPts, {
        color: '#10b981',
        weight: 8,
        opacity: 0.2,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(trackLayer);
      L.polyline(passedPts, {
        color: '#34d399',
        weight: 3.2,
        opacity: 0.72,
        lineCap: 'round',
      }).addTo(trackLayer);

      // Upcoming corridor: 3-layer luminous glowing sky beam + animated flow
      L.polyline(aheadPts, {
        color: '#38bdf8',
        weight: 16,
        opacity: 0.22,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(trackLayer);
      L.polyline(aheadPts, {
        color: '#0ea5e9',
        weight: 6.5,
        opacity: 0.72,
        lineCap: 'round',
      }).addTo(trackLayer);
      L.polyline(aheadPts, {
        color: '#f0f9ff',
        weight: 2.2,
        opacity: 0.92,
        dashArray: '10 14',
        className: 'metro-glow-flow',
        lineCap: 'round',
      }).addTo(trackLayer);
    } else if (allPts.length > 1) {
      L.polyline(allPts, {
        color: '#38bdf8',
        weight: 14,
        opacity: 0.2,
        lineCap: 'round',
      }).addTo(trackLayer);
      L.polyline(allPts, {
        color: '#0ea5e9',
        weight: 5.5,
        opacity: 0.72,
        lineCap: 'round',
      }).addTo(trackLayer);
      L.polyline(allPts, {
        color: '#f0f9ff',
        weight: 2,
        opacity: 0.88,
        dashArray: '10 14',
        className: 'metro-glow-flow',
        lineCap: 'round',
      }).addTo(trackLayer);
    }

    // Glowing directional chevrons along route
    if (allPts.length > 1) {
      const step = Math.max(1, Math.floor((allPts.length - 1) / 5));
      for (let i = 0; i < allPts.length - 1; i += step) {
        const pA = allPts[i];
        const pB = allPts[i + 1];
        const deg = computeTrackBearing(pA[0], pA[1], pB[0], pB[1]);
        const chevron = L.divIcon({
          className: 'route-direction-arrow-icon',
          iconSize: [22, 22],
          iconAnchor: [11, 11],
          html: `<div style="
            width:22px;height:22px;border-radius:9999px;
            background:rgba(14,165,233,0.34);
            backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
            border:1px solid rgba(255,255,255,0.45);
            box-shadow:0 0 10px rgba(56,189,248,0.85), inset 0 1px 0 rgba(255,255,255,0.38);
            display:flex;align-items:center;justify-content:center;
          ">
            <div style="transform:rotate(${Math.round(deg)}deg);display:flex;align-items:center;justify-content:center;">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="#ffffff" stroke="#0284c7" stroke-width="1.5">
                <polygon points="12,2 21,20 12,15.5 3,20" />
              </svg>
            </div>
          </div>`,
        });
        L.marker([(pA[0] + pB[0]) / 2, (pA[1] + pB[1]) / 2], {
          icon: chevron,
          interactive: false,
          zIndexOffset: 550,
        }).addTo(trackLayer);
      }
    }

    // Station nodes
    validStations.forEach((st, idx) => {
      const code = (st.stationCode || '').toUpperCase();
      const isOrigin = idx === 0;
      const isDest = idx === validStations.length - 1;
      const isCurrent = code === activeCode;
      const isAlarm = alarmSet.has(code);
      const isHalt = st.isHalt !== false;

      if (isCurrent || isAlarm || isOrigin || isDest) {
        const ringColor = isCurrent
          ? '#38bdf8'
          : isAlarm
          ? '#fbbf24'
          : isOrigin
          ? '#34d399'
          : '#fb7185';
        L.circleMarker([st.latitude as number, st.longitude as number], {
          radius: isCurrent ? 12 : 10,
          color: ringColor,
          weight: 1.4,
          opacity: 0.55,
          fillColor: ringColor,
          fillOpacity: 0.2,
        }).addTo(trackLayer);
      }

      if (!isHalt && !isCurrent && !isAlarm && validStations.length > 30) {
        return;
      }

      const dot = L.circleMarker([st.latitude as number, st.longitude as number], {
        radius: isCurrent || isAlarm ? 6.5 : isOrigin || isDest ? 6 : isHalt ? 4 : 2.5,
        color: isAlarm
          ? '#fde68a'
          : isOrigin
          ? '#6ee7b7'
          : isDest
          ? '#fda4af'
          : isCurrent
          ? '#bae6fd'
          : 'rgba(248,250,252,0.8)',
        weight: isCurrent || isAlarm ? 2 : 1.3,
        fillColor: isAlarm
          ? '#f59e0b'
          : isOrigin
          ? '#10b981'
          : isDest
          ? '#f43f5e'
          : isCurrent
          ? '#0ea5e9'
          : '#0f172a',
        fillOpacity: 0.92,
      });

      dot.bindTooltip(
        `<div style="font-size:11px;line-height:1.3">
          <strong>${escapeHtml(st.stationName)}</strong> (${escapeHtml(code)})
          ${st.distance ? `<br/><span style="color:#94a3b8">${st.distance} km</span>` : ''}
          ${isAlarm ? '<br/><span style="color:#fde68a;font-weight:700">Wake-up Alarm Armed</span>' : ''}
        </div>`,
        { direction: 'top' }
      );
      dot.addTo(trackLayer);
    });

    // Fit bounds on initial train load
    if (didInitialFitRef.current !== trainNumber && allPts.length > 1) {
      didInitialFitRef.current = trainNumber;
      map.fitBounds(L.latLngBounds(allPts), { padding: [30, 30], maxZoom: 10 });
    }

    // Priority frosted labels beside key/halt stations with collision culling
    const renderLabels = () => {
      labelsLayer.clearLayers();
      const bounds = map.getBounds();
      const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];

      const prioritized = validStations
        .map((st, idx) => {
          const code = (st.stationCode || '').toUpperCase();
          let pri = st.isHalt !== false ? 2 : 1;
          if (idx === 0 || idx === validStations.length - 1) pri = 5;
          if (alarmSet.has(code)) pri = 6;
          if (code === activeCode) pri = 7;
          return { st, idx, code, pri };
        })
        .filter((x) => x.pri >= 2)
        .sort((a, b) => b.pri - a.pri);

      for (const { st, idx, code, pri } of prioritized) {
        const isCurrent = code === activeCode;
        const isAlarm = alarmSet.has(code);
        const isOrigin = idx === 0;
        const isDest = idx === validStations.length - 1;
        const mustShow = pri >= 5;

        if (!bounds.contains([st.latitude as number, st.longitude as number]) && !mustShow) {
          continue;
        }

        const pt = map.latLngToContainerPoint([st.latitude as number, st.longitude as number]);
        const nameText = `${st.stationCode}`;
        const box = {
          x1: pt.x + 8,
          y1: pt.y - 10,
          x2: pt.x + 8 + Math.max(46, nameText.length * 7 + 20),
          y2: pt.y + 10,
        };
        if (!mustShow && placedBoxes.some((b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2))) {
          continue;
        }
        placedBoxes.push(box);

        const accent = isCurrent
          ? '#38bdf8'
          : isAlarm
          ? '#fbbf24'
          : isOrigin
          ? '#34d399'
          : isDest
          ? '#fb7185'
          : '#64748b';
        const tag = isCurrent ? 'NOW · ' : isAlarm ? 'ALARM · ' : isOrigin ? 'START · ' : isDest ? 'END · ' : '';

        const icon = L.divIcon({
          className: 'metro-station-label-icon',
          iconSize: [0, 0],
          iconAnchor: [0, 0],
          html: `<div style="
            transform:translate(9px,-50%);
            display:inline-flex;align-items:center;
            background:rgba(15,23,42,0.58);
            backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
            border:1px solid ${mustShow ? accent : 'rgba(255,255,255,0.2)'};
            border-left:3px solid ${accent};
            color:#f8fafc;border-radius:7px;padding:1.5px 6px;
            font-size:10px;font-weight:${mustShow ? '700' : '600'};white-space:nowrap;
            box-shadow:0 4px 10px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.2);
          ">${tag}${escapeHtml(st.stationName)} (${escapeHtml(code)})</div>`,
        });

        L.marker([st.latitude as number, st.longitude as number], {
          icon,
          interactive: false,
          zIndexOffset: pri * 100,
        }).addTo(labelsLayer);
      }
    };

    renderLabels();
    map.on('zoomend moveend', renderLabels);
    return () => {
      map.off('zoomend moveend', renderLabels);
    };
  }, [validStations, bubbleStationCode, gpsSnap, onboardGpsActive, armedAlarmCodes, trainNumber]);

  // Render live moving directional train arrow smoothly without marker recreate jump
  useEffect(() => {
    const map = mapRef.current;
    const liveLayer = liveLayerRef.current;
    if (!map || !liveLayer) return;

    if (!trainPoint) {
      if (liveAnimRef.current !== null) {
        cancelAnimationFrame(liveAnimRef.current);
        liveAnimRef.current = null;
      }
      liveLayer.clearLayers();
      liveMarkerRef.current = null;
      liveRawPinRef.current = null;
      livePosRef.current = null;
      return;
    }

    const ringColor = trainPoint.isGps ? '#10b981' : '#38bdf8';
    const borderCol = trainPoint.isGps ? '#6ee7b7' : '#fde047';

    // Raw user GPS pin if slightly off track
    if (onboardGpsActive && gpsSnap && gpsSnap.distanceFromTrackKm > 0.25) {
      if (!liveRawPinRef.current) {
        liveRawPinRef.current = L.circleMarker([gpsSnap.rawUserLat, gpsSnap.rawUserLng], {
          radius: 5.5,
          color: '#ffffff',
          weight: 1.8,
          fillColor: '#10b981',
          fillOpacity: 0.95,
        })
          .bindTooltip(`Your Phone GPS (${gpsSnap.distanceFromTrackKm} km from track)`)
          .addTo(liveLayer);
      } else {
        liveRawPinRef.current.setLatLng([gpsSnap.rawUserLat, gpsSnap.rawUserLng]);
        liveRawPinRef.current.setTooltipContent(`Your Phone GPS (${gpsSnap.distanceFromTrackKm} km from track)`);
      }
    } else if (liveRawPinRef.current) {
      liveLayer.removeLayer(liveRawPinRef.current);
      liveRawPinRef.current = null;
    }

    const buildArrowHtml = (bearing: number) => `<div style="
      width:40px;height:40px;border-radius:9999px;
      background:rgba(15,23,42,0.52);
      backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
      border:2px solid ${borderCol};
      box-shadow:0 0 20px ${ringColor}, inset 0 1px 0 rgba(255,255,255,0.4);
      display:flex;align-items:center;justify-content:center;
    ">
      <div class="mini-map-arrow-rotator" style="transform:rotate(${Math.round(bearing)}deg);display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 0 7px ${ringColor});">
        <svg width="21" height="21" viewBox="0 0 24 24" fill="${ringColor}" stroke="#ffffff" stroke-width="1.6">
          <polygon points="12,2 21,21 12,16.5 3,21" />
        </svg>
      </div>
    </div>`;

    if (!liveMarkerRef.current) {
      const icon = L.divIcon({
        className: 'live-metro-rider-arrow',
        iconSize: [40, 40],
        iconAnchor: [20, 20],
        html: buildArrowHtml(trainPoint.bearingDeg),
      });
      liveMarkerRef.current = L.marker([trainPoint.lat, trainPoint.lng], { icon, zIndexOffset: 1000 })
        .bindTooltip(`<strong>${escapeHtml(trainPoint.label)}</strong>`, {
          direction: 'top',
          offset: [0, -18],
        })
        .addTo(liveLayer);
      livePosRef.current = { lat: trainPoint.lat, lng: trainPoint.lng, bearingDeg: trainPoint.bearingDeg };
      return;
    }

    const marker = liveMarkerRef.current;
    marker.setTooltipContent(`<strong>${escapeHtml(trainPoint.label)}</strong>`);

    const startPos = livePosRef.current || { lat: trainPoint.lat, lng: trainPoint.lng, bearingDeg: trainPoint.bearingDeg };
    const bearingDelta = ((trainPoint.bearingDeg - startPos.bearingDeg + 540) % 360) - 180;
    const distDelta = Math.abs(trainPoint.lat - startPos.lat) + Math.abs(trainPoint.lng - startPos.lng);

    if (liveAnimRef.current !== null) {
      cancelAnimationFrame(liveAnimRef.current);
      liveAnimRef.current = null;
    }

    if (distDelta < 1e-6 && Math.abs(bearingDelta) < 1) {
      marker.setLatLng([trainPoint.lat, trainPoint.lng]);
      const el = marker.getElement()?.querySelector('.mini-map-arrow-rotator') as HTMLElement | null;
      if (el) el.style.transform = `rotate(${Math.round(trainPoint.bearingDeg)}deg)`;
      livePosRef.current = { lat: trainPoint.lat, lng: trainPoint.lng, bearingDeg: trainPoint.bearingDeg };
      return;
    }

    const startTime = performance.now();
    const durationMs = 700;
    const step = (now: number) => {
      const rawT = Math.min(1, (now - startTime) / durationMs);
      const ease = 1 - Math.pow(1 - rawT, 3);
      const curLat = startPos.lat + (trainPoint.lat - startPos.lat) * ease;
      const curLng = startPos.lng + (trainPoint.lng - startPos.lng) * ease;
      const curBearing = (startPos.bearingDeg + bearingDelta * ease + 360) % 360;

      marker.setLatLng([curLat, curLng]);
      const el = marker.getElement()?.querySelector('.mini-map-arrow-rotator') as HTMLElement | null;
      if (el) el.style.transform = `rotate(${Math.round(curBearing)}deg)`;
      livePosRef.current = { lat: curLat, lng: curLng, bearingDeg: curBearing };

      if (rawT < 1) {
        liveAnimRef.current = requestAnimationFrame(step);
      } else {
        liveAnimRef.current = null;
      }
    };
    liveAnimRef.current = requestAnimationFrame(step);
  }, [trainPoint, onboardGpsActive, gpsSnap]);

  const centerOnTrain = () => {
    const map = mapRef.current;
    if (!map) return;
    if (trainPoint) {
      map.flyTo([trainPoint.lat, trainPoint.lng], Math.max(map.getZoom(), 9), {
        duration: 0.7,
      });
    } else if (validStations.length > 1) {
      const pts = validStations.map((s) => [s.latitude as number, s.longitude as number] as [number, number]);
      map.fitBounds(L.latLngBounds(pts), { padding: [25, 25], maxZoom: 10 });
    }
  };

  if (validStations.length === 0) return null;

  return (
    <div
      className={`liquid-glass isolate relative z-10 w-full rounded-2xl overflow-hidden transition-all duration-300 ${
        expanded ? 'h-[56vh] min-h-[340px]' : 'h-60 sm:h-72'
      }`}
    >
      <div ref={containerRef} className="radar-dark-map w-full h-full z-0" />

      {/* Top-Left Live Source Pill */}
      <div className="liquid-glass-pill absolute top-2.5 left-2.5 z-[400] px-2.5 py-1 rounded-xl flex items-center gap-1.5 text-[10px] font-bold text-slate-100 pointer-events-none">
        {onboardGpsActive ? (
          <>
            <Satellite className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
            <span className="text-emerald-200">
              GPS Offline Track • {trainNumber} {trainName ? `(${trainName})` : ''}
            </span>
          </>
        ) : (
          <>
            <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse shadow-[0_0_8px_#38bdf8]" />
            <span>
              Live Route Mini-Map • {validStations.length} stations plotted
            </span>
          </>
        )}
      </div>

      {/* Bottom-Left Controls: Center on Train & Expand */}
      <div className="absolute bottom-2.5 left-2.5 z-[400] flex items-center gap-1.5">
        <button
          type="button"
          onClick={centerOnTrain}
          className="liquid-glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-sky-200 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
          title="Center map on train location"
        >
          <Crosshair className="w-3.5 h-3.5 text-sky-300" />
          <span>Locate Train</span>
        </button>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="liquid-glass-pill p-1.5 rounded-xl text-slate-200 hover:text-white cursor-pointer"
          title={expanded ? 'Compact Mini-Map' : 'Expand Mini-Map'}
        >
          {expanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
};

export default TrainRouteMiniMap;
