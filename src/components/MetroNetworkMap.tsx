import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MetroCitySystem } from '../data/metroSystemsData';
import type { MetroRouteOption, NearestMetroStationHit } from '../utils/metroRouter';
import { buildGoogleMapsDirectionsUrl } from '../utils/googleMapsLinks';

export interface LiveMetroRiderMarker {
  lat: number;
  lng: number;
  bearingDeg: number;
  label: string;
  colorHex: string;
}

interface MetroNetworkMapProps {
  city: MetroCitySystem;
  userGps?: { lat: number; lng: number } | null;
  nearestStations: NearestMetroStationHit[];
  selectedSource: string;
  selectedDest: string;
  activeRoute?: MetroRouteOption | null;
  liveRider?: LiveMetroRiderMarker | null;
  compact?: boolean;
  nearbyConnections?: {
    railStations: {
      code: string;
      name: string;
      lat: number;
      lng: number;
      distanceM: number;
      metroStop: string;
    }[];
    busStops: {
      id: string;
      name: string;
      lat: number;
      lng: number;
      distanceM: number;
      metroStop: string;
    }[];
  } | null;
  onSelectRailStation?: (stationCode: string) => void;
  onSelectStation: (stationName: string) => void;
}

interface UniqueMapStop {
  name: string;
  lat: number;
  lng: number;
  colorHex: string;
  isInterchange: boolean;
  isTerminal: boolean;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function computeSegmentBearing(a: [number, number], b: [number, number]): number {
  const lat1 = (a[0] * Math.PI) / 180;
  const lat2 = (b[0] * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const MetroNetworkMap: React.FC<MetroNetworkMapProps> = ({
  city,
  userGps,
  nearestStations,
  selectedSource,
  selectedDest,
  activeRoute,
  liveRider,
  compact = false,
  nearbyConnections = null,
  onSelectRailStation,
  onSelectStation,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const connectionsLayerRef = useRef<L.LayerGroup | null>(null);
  const labelsLayerRef = useRef<L.LayerGroup | null>(null);
  const riderLayerRef = useRef<L.LayerGroup | null>(null);
  const riderMarkerRef = useRef<L.Marker | null>(null);
  const riderAnimRef = useRef<number | null>(null);
  const riderPosRef = useRef<{ lat: number; lng: number; bearingDeg: number } | null>(null);
  const hasLiveRider = Boolean(liveRider);
  const lastCityIdRef = useRef<string>('');
  const onSelectRef = useRef(onSelectStation);
  onSelectRef.current = onSelectStation;
  const onSelectRailRef = useRef(onSelectRailStation);
  onSelectRailRef.current = onSelectRailStation;

  const [showAllLabels, setShowAllLabels] = useState<boolean>(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [city.centerLat || 17.425, city.centerLng || 78.465],
      zoom: 12,
      minZoom: 10,
      maxZoom: 18,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    const connectionsLayer = L.layerGroup().addTo(map);
    const labelsLayer = L.layerGroup().addTo(map);
    const riderLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;
    connectionsLayerRef.current = connectionsLayer;
    labelsLayerRef.current = labelsLayer;
    riderLayerRef.current = riderLayer;

    return () => {
      if (riderAnimRef.current !== null) cancelAnimationFrame(riderAnimRef.current);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
      connectionsLayerRef.current = null;
      labelsLayerRef.current = null;
      riderLayerRef.current = null;
      riderMarkerRef.current = null;
      riderPosRef.current = null;
    };
  }, []);

  // Re-render metro lines, glowing highlighted corridors + directional arrows, and liquid-glass station labels
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    const labelsLayer = labelsLayerRef.current;
    if (!map || !layer || !labelsLayer) return;

    layer.clearLayers();
    labelsLayer.clearLayers();

    const coordsByStation = new Map<string, [number, number]>();
    const allCoords: [number, number][] = [];

    // 1. Draw all metro lines with liquid-glass translucent neon tube layers
    city.lines.forEach((line) => {
      const pts: [number, number][] = [];
      line.stops.forEach((stop) => {
        if (typeof stop.lat === 'number' && typeof stop.lng === 'number') {
          const pt: [number, number] = [stop.lat, stop.lng];
          pts.push(pt);
          allCoords.push(pt);
          coordsByStation.set(stop.name.trim().toLowerCase(), pt);
        }
      });

      if (pts.length > 1) {
        // Outer translucent neon glow
        L.polyline(pts, {
          color: line.colorHex,
          weight: activeRoute ? 7 : 10,
          opacity: activeRoute ? 0.14 : 0.24,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(layer);
        // Inner translucent glass core
        L.polyline(pts, {
          color: line.colorHex,
          weight: activeRoute ? 2.5 : 3.8,
          opacity: activeRoute ? 0.42 : 0.78,
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(layer);
      }
    });

    // 2. Highlight active route legs with 3-layer glowing beams + directional glowing arrows
    const activeStopsSet = new Set<string>();
    const transferStopsSet = new Set<string>();
    if (activeRoute) {
      activeRoute.legs.forEach((leg, idx) => {
        const legPts: [number, number][] = [];
        leg.stopNames.forEach((s) => {
          activeStopsSet.add(s.toLowerCase());
          const c = coordsByStation.get(s.toLowerCase());
          if (c) legPts.push(c);
        });
        if (legPts.length > 1) {
          // Outer ambient neon aura
          L.polyline(legPts, {
            color: leg.colorHex,
            weight: 18,
            opacity: 0.24,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(layer);
          // Luminous frosted tube halo
          L.polyline(legPts, {
            color: leg.colorHex,
            weight: 8,
            opacity: 0.68,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(layer);
          // Animated glowing flow filament inside the highlighted corridor
          L.polyline(legPts, {
            color: '#f8fafc',
            weight: 2.4,
            opacity: 0.9,
            dashArray: '10 14',
            className: 'metro-glow-flow',
            lineCap: 'round',
          }).addTo(layer);

          // Glowing directional chevrons pointing along the active journey leg
          const step = Math.max(1, Math.floor((legPts.length - 1) / 4));
          for (let i = 0; i < legPts.length - 1; i += step) {
            const pA = legPts[i];
            const pB = legPts[i + 1];
            const midLat = (pA[0] + pB[0]) / 2;
            const midLng = (pA[1] + pB[1]) / 2;
            const deg = computeSegmentBearing(pA, pB);

            const dirIcon = L.divIcon({
              className: 'route-direction-arrow-icon',
              iconSize: [24, 24],
              iconAnchor: [12, 12],
              html: `<div style="
                width:24px;height:24px;border-radius:9999px;
                background:${hexToRgba(leg.colorHex, 0.34)};
                backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
                border:1px solid rgba(255,255,255,0.45);
                box-shadow:0 0 12px ${leg.colorHex}, inset 0 1px 0 rgba(255,255,255,0.4);
                display:flex;align-items:center;justify-content:center;
              ">
                <div style="transform:rotate(${Math.round(deg)}deg);display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 0 5px ${leg.colorHex});">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="#ffffff" stroke="${leg.colorHex}" stroke-width="1.6">
                    <polygon points="12,2 21,20 12,15.5 3,20" />
                  </svg>
                </div>
              </div>`,
            });
            L.marker([midLat, midLng], {
              icon: dirIcon,
              interactive: false,
              zIndexOffset: 650,
            }).addTo(layer);
          }
        }
        if (idx < activeRoute.legs.length - 1) {
          transferStopsSet.add(leg.alightAt.toLowerCase());
        }
      });
    }

    const nearestNames = new Set(nearestStations.map((n) => n.stop.name.toLowerCase()));
    const srcLower = selectedSource.trim().toLowerCase();
    const dstLower = selectedDest.trim().toLowerCase();

    const uniqueStopsByName = new Map<string, UniqueMapStop>();

    // 3. Draw glowing translucent station dots
    const drawnCoords = new Set<string>();
    city.lines.forEach((line) => {
      line.stops.forEach((stop, stopIdx) => {
        if (typeof stop.lat !== 'number' || typeof stop.lng !== 'number') return;
        const stopLower = stop.name.trim().toLowerCase();
        const isTerminal = stopIdx === 0 || stopIdx === line.stops.length - 1;

        const existingUnique = uniqueStopsByName.get(stopLower);
        if (!existingUnique) {
          uniqueStopsByName.set(stopLower, {
            name: stop.name,
            lat: stop.lat,
            lng: stop.lng,
            colorHex: line.colorHex,
            isInterchange: Boolean(stop.isInterchange),
            isTerminal,
          });
        } else {
          existingUnique.isInterchange = existingUnique.isInterchange || Boolean(stop.isInterchange);
          existingUnique.isTerminal = existingUnique.isTerminal || isTerminal;
        }

        const dedupKey = `${stopLower}:${line.id}`;
        if (drawnCoords.has(dedupKey)) return;
        drawnCoords.add(dedupKey);

        const isSource = stopLower === srcLower;
        const isDest = stopLower === dstLower;
        const isNear = nearestNames.has(stopLower);
        const isTransfer = transferStopsSet.has(stopLower);
        const onActiveRoute = activeStopsSet.has(stopLower);

        // Glowing ambient ring around key/near/highlighted stops
        if (isSource || isDest || isTransfer || isNear) {
          const haloColor = isSource
            ? '#34d399'
            : isDest
            ? '#fb7185'
            : isTransfer
            ? '#fbbf24'
            : '#34d399';
          L.circleMarker([stop.lat, stop.lng], {
            radius: isSource || isDest ? 15 : 13,
            color: haloColor,
            weight: 1.5,
            opacity: 0.55,
            fillColor: haloColor,
            fillOpacity: 0.2,
          }).addTo(layer);
        }

        const marker = L.circleMarker([stop.lat, stop.lng], {
          radius: isSource || isDest ? 8.5 : isTransfer ? 7.5 : isNear || stop.isInterchange ? 6 : onActiveRoute ? 5 : 4,
          color: isSource
            ? '#6ee7b7'
            : isDest
            ? '#fda4af'
            : isTransfer
            ? '#fde68a'
            : isNear
            ? '#a7f3d0'
            : 'rgba(248, 250, 252, 0.78)',
          weight: isSource || isDest || isTransfer ? 2.5 : 1.4,
          fillColor: isSource
            ? '#10b981'
            : isDest
            ? '#f43f5e'
            : isTransfer
            ? '#f59e0b'
            : line.colorHex,
          fillOpacity: isSource || isDest || isTransfer || onActiveRoute ? 0.92 : 0.78,
        });

        const safeStop = escapeHtml(stop.name);
        const nearHit = nearestStations.find((n) => n.stop.name.toLowerCase() === stopLower);
        const nearMapsUrl = nearHit
          ? escapeHtml(
              buildGoogleMapsDirectionsUrl({
                originLat: userGps?.lat,
                originLng: userGps?.lng,
                destLat: stop.lat,
                destLng: stop.lng,
                destLabel: `${stop.name} Metro Station, ${city.city}`,
              })
            )
          : '';
        marker.bindTooltip(
          `<div style="font-size:11px;line-height:1.35">
            <strong>${safeStop}</strong> <span style="opacity:0.75">(${escapeHtml(line.name)})</span>
            ${isSource ? '<br/><span style="color:#6ee7b7;font-weight:700">Selected Origin • tap again to deselect</span>' : ''}
            ${isDest ? '<br/><span style="color:#fda4af;font-weight:700">Selected Destination • tap again to deselect</span>' : ''}
            ${isTransfer ? '<br/><span style="color:#fde68a;font-weight:700">Interchange Station</span>' : ''}
            ${nearHit ? `<br/><span style="color:#6ee7b7">${nearHit.distanceKm} km away (~${nearHit.walkMinutes} min walk)</span>` : ''}
          </div>`,
          { direction: 'top' }
        );
        if (nearHit) {
          marker.bindPopup(
            `<div style="font-size:12px;line-height:1.45;min-width:165px">
              <strong>${safeStop}</strong><br/>
              <span style="color:#059669;font-weight:700">${nearHit.distanceKm} km away (~${nearHit.walkMinutes} min walk)</span><br/>
              <a href="${nearMapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;padding:4px 8px;border-radius:6px;background:#059669;color:#ffffff;font-weight:700;text-decoration:none;font-size:11px">Open in Google Maps</a>
            </div>`
          );
        }

        marker.on('click', () => {
          onSelectRef.current(stop.name);
        });

        marker.addTo(layer);
      });
    });

    // 4. Plot User GPS Location dot if detected and not overridden by moving arrow
    if (userGps && !liveRider) {
      L.circleMarker([userGps.lat, userGps.lng], {
        radius: 15,
        color: '#38bdf8',
        weight: 1.5,
        opacity: 0.55,
        fillColor: '#0ea5e9',
        fillOpacity: 0.2,
      }).addTo(layer);
      L.circleMarker([userGps.lat, userGps.lng], {
        radius: 7.5,
        color: '#ffffff',
        weight: 2.2,
        fillColor: '#0ea5e9',
        fillOpacity: 0.92,
      })
        .bindTooltip('Your GPS Location')
        .addTo(layer);
    }

    if (lastCityIdRef.current !== city.id) {
      lastCityIdRef.current = city.id;
      if (allCoords.length > 1) {
        map.fitBounds(L.latLngBounds(allCoords), { padding: [25, 25], maxZoom: 13 });
      } else if (city.centerLat && city.centerLng) {
        map.setView([city.centerLat, city.centerLng], 12);
      }
    } else if (activeRoute && !liveRider) {
      const routePts: [number, number][] = [];
      activeRoute.legs.forEach((leg) =>
        leg.stopNames.forEach((s) => {
          const c = coordsByStation.get(s.toLowerCase());
          if (c) routePts.push(c);
        })
      );
      if (routePts.length > 1) {
        map.fitBounds(L.latLngBounds(routePts), { padding: [35, 35], maxZoom: 14 });
      }
    }

    // 5. Render frosted Liquid-Glass station name pills right beside nodes
    const uniqueList = Array.from(uniqueStopsByName.values()).sort((a, b) => {
      const priority = (st: UniqueMapStop) => {
        const low = st.name.toLowerCase();
        if (low === srcLower || low === dstLower) return 6;
        if (transferStopsSet.has(low)) return 5;
        if (nearestNames.has(low)) return 4;
        if (activeStopsSet.has(low)) return 3;
        if (st.isInterchange || st.isTerminal) return 2;
        return 1;
      };
      return priority(b) - priority(a);
    });

    const renderLabels = () => {
      labelsLayer.clearLayers();
      const bounds = map.getBounds();
      const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];

      for (const st of uniqueList) {
        const stopLower = st.name.toLowerCase();
        const isSource = stopLower === srcLower;
        const isDest = stopLower === dstLower;
        const isTransfer = transferStopsSet.has(stopLower);
        const isNear = nearestNames.has(stopLower);
        const onActive = activeStopsSet.has(stopLower);
        const alwaysPin = isSource || isDest || isTransfer;

        if (!bounds.contains([st.lat, st.lng]) && !alwaysPin) continue;

        const pt = map.latLngToContainerPoint([st.lat, st.lng]);
        const estWidth = Math.min(180, Math.max(52, st.name.length * 6.3 + 18));
        const estHeight = 20;
        const box = {
          x1: pt.x + 8,
          y1: pt.y - estHeight / 2,
          x2: pt.x + 8 + estWidth,
          y2: pt.y + estHeight / 2,
        };

        if (!showAllLabels && !alwaysPin) {
          const collides = placedBoxes.some(
            (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
          );
          if (collides) continue;
        }
        placedBoxes.push(box);

        const bg = isSource
          ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.42), rgba(6, 78, 59, 0.56))'
          : isDest
          ? 'linear-gradient(135deg, rgba(244, 63, 94, 0.42), rgba(136, 19, 55, 0.56))'
          : isTransfer
          ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.44), rgba(120, 53, 15, 0.58))'
          : 'linear-gradient(135deg, rgba(30, 41, 59, 0.54), rgba(15, 23, 42, 0.42))';
        const border = isSource
          ? 'rgba(110, 231, 183, 0.72)'
          : isDest
          ? 'rgba(253, 164, 175, 0.72)'
          : isTransfer
          ? 'rgba(253, 224, 71, 0.78)'
          : isNear
          ? 'rgba(110, 231, 183, 0.58)'
          : onActive
          ? hexToRgba(st.colorHex, 0.7)
          : 'rgba(255, 255, 255, 0.22)';
        const glowShadow = alwaysPin
          ? `0 0 14px ${isSource ? 'rgba(16,185,129,0.55)' : isDest ? 'rgba(244,63,94,0.55)' : 'rgba(245,158,11,0.55)'}`
          : onActive
          ? `0 0 10px ${hexToRgba(st.colorHex, 0.45)}`
          : '0 4px 12px rgba(0,0,0,0.5)';
        const textColor = isSource
          ? '#d1fae5'
          : isDest
          ? '#ffe4e6'
          : isTransfer
          ? '#fef3c7'
          : '#f8fafc';
        const tag = isSource ? 'FROM · ' : isDest ? 'TO · ' : isTransfer ? 'CHANGE · ' : '';

        const labelIcon = L.divIcon({
          className: 'metro-station-label-icon',
          iconSize: [0, 0],
          iconAnchor: [0, 0],
          html: `<div style="
            transform: translate(11px, -50%);
            display: inline-flex;
            align-items: center;
            gap: 4px;
            background: ${bg};
            backdrop-filter: blur(12px) saturate(180%);
            -webkit-backdrop-filter: blur(12px) saturate(180%);
            color: ${textColor};
            border: 1px solid ${border};
            border-left: 3px solid ${st.colorHex};
            border-radius: 8px;
            padding: 2px 7px;
            font-size: ${alwaysPin ? '11px' : '10px'};
            font-weight: ${alwaysPin || st.isInterchange ? '700' : '600'};
            line-height: 1.15;
            white-space: nowrap;
            text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
            box-shadow: ${glowShadow}, inset 0 1px 0 rgba(255, 255, 255, 0.26);
            cursor: pointer;
            pointer-events: auto;
          ">${tag}${escapeHtml(st.name)}</div>`,
        });

        const labelMarker = L.marker([st.lat, st.lng], {
          icon: labelIcon,
          zIndexOffset: alwaysPin ? 900 : st.isInterchange ? 450 : 200,
        });
        labelMarker.on('click', () => {
          onSelectRef.current(st.name);
        });
        labelMarker.addTo(labelsLayer);
      }
    };

    renderLabels();
    map.on('zoomend moveend', renderLabels);

    return () => {
      map.off('zoomend moveend', renderLabels);
    };
  }, [city, userGps, nearestStations, selectedSource, selectedDest, activeRoute, hasLiveRider, showAllLabels]);

  // Render nearby Indian Railway stations & Bus Stops beside Metro stations without redrawing corridor
  useEffect(() => {
    const connLayer = connectionsLayerRef.current;
    if (!connLayer) return;
    connLayer.clearLayers();
    if (!nearbyConnections) return;

    for (const bus of nearbyConnections.busStops) {
      const busIcon = L.divIcon({
        className: 'metro-nearby-bus-pin',
        iconSize: [20, 20],
        iconAnchor: [10, 10],
        html: `<div style="
          width:20px;height:20px;border-radius:6px;
          background:#f59e0b;color:#0f172a;
          border:1.5px solid #fef3c7;
          font-size:10px;font-weight:900;
          display:flex;align-items:center;justify-content:center;
          box-shadow:0 2px 6px rgba(0,0,0,0.45);
        ">B</div>`,
      });
      const busMapsUrl = escapeHtml(
        buildGoogleMapsDirectionsUrl({
          originLat: userGps?.lat,
          originLng: userGps?.lng,
          destLat: bus.lat,
          destLng: bus.lng,
          destLabel: `${bus.name} Bus Stop, ${city.city}`,
        })
      );
      L.marker([bus.lat, bus.lng], { icon: busIcon, zIndexOffset: 520 })
        .bindTooltip(
          `<div style="font-size:11px;line-height:1.35">
            <strong>Bus Stop: ${escapeHtml(bus.name)}</strong><br/>
            <span style="color:#fde68a">${bus.distanceM}m from ${escapeHtml(bus.metroStop)} • Tap for Maps</span>
          </div>`,
          { direction: 'top' }
        )
        .bindPopup(
          `<div style="font-size:12px;line-height:1.45;min-width:165px">
            <strong>Bus Stop: ${escapeHtml(bus.name)}</strong><br/>
            <span style="color:#475569">${bus.distanceM}m from ${escapeHtml(bus.metroStop)}</span><br/>
            <a href="${busMapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;padding:4px 8px;border-radius:6px;background:#d97706;color:#ffffff;font-weight:700;text-decoration:none;font-size:11px">Directions in Google Maps</a>
          </div>`
        )
        .addTo(connLayer);
    }

    for (const rail of nearbyConnections.railStations) {
      const railIcon = L.divIcon({
        className: 'metro-nearby-rail-pin',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
        html: `<div style="
          width:22px;height:22px;border-radius:7px;
          background:#0284c7;color:#ffffff;
          border:1.5px solid #bae6fd;
          font-size:10px;font-weight:900;
          display:flex;align-items:center;justify-content:center;
          box-shadow:0 2px 8px rgba(14,165,233,0.65);
        ">R</div>`,
      });
      const railMapsUrl = escapeHtml(
        buildGoogleMapsDirectionsUrl({
          originLat: userGps?.lat,
          originLng: userGps?.lng,
          destLat: rail.lat,
          destLng: rail.lng,
          destLabel: `${rail.name} Railway Station (${rail.code})`,
        })
      );
      const marker = L.marker([rail.lat, rail.lng], { icon: railIcon, zIndexOffset: 540 });
      marker.bindTooltip(
        `<div style="font-size:11px;line-height:1.35">
          <strong>Railway Station: ${escapeHtml(rail.name)} (${escapeHtml(rail.code)})</strong><br/>
          <span style="color:#bae6fd">${rail.distanceM}m from ${escapeHtml(rail.metroStop)} • Tap for Maps &amp; Trains</span>
        </div>`,
        { direction: 'top' }
      );
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.45;min-width:175px">
          <strong>${escapeHtml(rail.name)} (${escapeHtml(rail.code)})</strong><br/>
          <span style="color:#475569">${rail.distanceM}m from ${escapeHtml(rail.metroStop)}</span><br/>
          <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap">
            <a href="${railMapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:4px 8px;border-radius:6px;background:#059669;color:#ffffff;font-weight:700;text-decoration:none;font-size:11px">Google Maps</a>
            <button type="button" data-rail-code="${escapeHtml(rail.code)}" style="padding:4px 8px;border-radius:6px;background:#0284c7;color:#ffffff;font-weight:700;border:none;cursor:pointer;font-size:11px">View Trains</button>
          </div>
        </div>`
      );
      marker.on('popupopen', (e) => {
        const el = e.popup.getElement()?.querySelector('[data-rail-code]') as HTMLButtonElement | null;
        if (el) {
          el.onclick = () => {
            if (onSelectRailRef.current) onSelectRailRef.current(rail.code);
          };
        }
      });
      marker.addTo(connLayer);
    }
  }, [nearbyConnections, userGps, city.city]);

  // Smoothly gliding persistent Live Metro Rider Arrow (interpolates frames without recreating marker)
  useEffect(() => {
    const map = mapRef.current;
    const riderLayer = riderLayerRef.current;
    if (!map || !riderLayer) return;

    if (!liveRider) {
      if (riderAnimRef.current !== null) {
        cancelAnimationFrame(riderAnimRef.current);
        riderAnimRef.current = null;
      }
      riderLayer.clearLayers();
      riderMarkerRef.current = null;
      riderPosRef.current = null;
      return;
    }

    const createRiderHtml = (bearing: number, colorHex: string) => `
      <div style="
        width:42px;height:42px;border-radius:9999px;
        background:${hexToRgba(colorHex, 0.34)};
        backdrop-filter:blur(14px) saturate(185%);
        -webkit-backdrop-filter:blur(14px) saturate(185%);
        border:2px solid rgba(253,224,71,0.92);
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 0 22px ${colorHex}, inset 0 1px 0 rgba(255,255,255,0.45);
      ">
        <div class="metro-rider-rotator" style="
          transform: rotate(${Math.round(bearing)}deg);
          display:flex;align-items:center;justify-content:center;
          filter: drop-shadow(0 0 8px #fde047);
        ">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="${colorHex}" stroke="#ffffff" stroke-width="1.8">
            <polygon points="12,2 21,21 12,16.5 3,21" />
          </svg>
        </div>
      </div>
    `;

    if (!riderMarkerRef.current) {
      const arrowIcon = L.divIcon({
        className: 'live-metro-rider-arrow',
        iconSize: [42, 42],
        iconAnchor: [21, 21],
        html: createRiderHtml(liveRider.bearingDeg, liveRider.colorHex),
      });
      const marker = L.marker([liveRider.lat, liveRider.lng], { icon: arrowIcon, zIndexOffset: 1000 })
        .bindTooltip(`<strong>${escapeHtml(liveRider.label)}</strong>`, {
          permanent: true,
          direction: 'top',
          offset: [0, -20],
        })
        .addTo(riderLayer);
      riderMarkerRef.current = marker;
      riderPosRef.current = { lat: liveRider.lat, lng: liveRider.lng, bearingDeg: liveRider.bearingDeg };
      map.setView([liveRider.lat, liveRider.lng], Math.max(map.getZoom(), 14), { animate: true });
      return;
    }

    const marker = riderMarkerRef.current;
    marker.setTooltipContent(`<strong>${escapeHtml(liveRider.label)}</strong>`);

    const startPos = riderPosRef.current || { lat: liveRider.lat, lng: liveRider.lng, bearingDeg: liveRider.bearingDeg };
    const targetLat = liveRider.lat;
    const targetLng = liveRider.lng;
    const targetBearing = liveRider.bearingDeg;

    let bearingDelta = ((targetBearing - startPos.bearingDeg + 540) % 360) - 180;
    const distDelta = Math.abs(targetLat - startPos.lat) + Math.abs(targetLng - startPos.lng);

    if (riderAnimRef.current !== null) {
      cancelAnimationFrame(riderAnimRef.current);
      riderAnimRef.current = null;
    }

    if (distDelta < 1e-6 && Math.abs(bearingDelta) < 1) {
      marker.setLatLng([targetLat, targetLng]);
      const el = marker.getElement()?.querySelector('.metro-rider-rotator') as HTMLElement | null;
      if (el) el.style.transform = `rotate(${Math.round(targetBearing)}deg)`;
      riderPosRef.current = { lat: targetLat, lng: targetLng, bearingDeg: targetBearing };
      return;
    }

    const durationMs = 700;
    const startTime = performance.now();

    const step = (now: number) => {
      const rawT = Math.min(1, (now - startTime) / durationMs);
      const ease = 1 - Math.pow(1 - rawT, 3);
      const curLat = startPos.lat + (targetLat - startPos.lat) * ease;
      const curLng = startPos.lng + (targetLng - startPos.lng) * ease;
      const curBearing = (startPos.bearingDeg + bearingDelta * ease + 360) % 360;

      marker.setLatLng([curLat, curLng]);
      const el = marker.getElement()?.querySelector('.metro-rider-rotator') as HTMLElement | null;
      if (el) el.style.transform = `rotate(${Math.round(curBearing)}deg)`;
      riderPosRef.current = { lat: curLat, lng: curLng, bearingDeg: curBearing };

      if (rawT < 1) {
        riderAnimRef.current = requestAnimationFrame(step);
      } else {
        riderAnimRef.current = null;
      }
    };

    riderAnimRef.current = requestAnimationFrame(step);
    map.panTo([targetLat, targetLng], { animate: true, duration: 0.7 });
  }, [liveRider]);

  return (
    <div className={`relative w-full ${compact ? 'h-56 sm:h-64' : 'h-72 sm:h-96'} rounded-2xl overflow-hidden border border-white/15 bg-slate-950 shadow-2xl`}>
      <div ref={containerRef} className="radar-dark-map w-full h-full z-0" />
      <button
        type="button"
        onClick={() => setShowAllLabels((v) => !v)}
        className={`absolute top-2.5 right-2.5 z-[400] px-3 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
          showAllLabels
            ? 'bg-amber-400/80 backdrop-blur-md text-slate-950 border border-amber-200/80 shadow-[0_0_16px_rgba(251,191,36,0.5)]'
            : 'liquid-glass-pill text-slate-100 hover:border-white/40'
        }`}
        title="Switch between auto-spaced labels and showing every station name at once"
      >
        {showAllLabels ? 'Names: All On' : 'Names: Smart (Zoom for more)'}
      </button>
      <div className="liquid-glass-pill absolute bottom-2 left-2 z-[400] px-3 py-1 rounded-xl text-[10px] text-slate-100 flex flex-wrap items-center gap-2.5 pointer-events-none">
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" /> Origin (tap to clear)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_6px_#fbbf24]" /> Interchange
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_6px_#fb7185]" /> Destination
        </span>
      </div>
    </div>
  );
};

export default MetroNetworkMap;
