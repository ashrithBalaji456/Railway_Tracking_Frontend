import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MetroCitySystem } from '../data/metroSystemsData';
import type { MetroRouteOption, NearestMetroStationHit } from '../utils/metroRouter';

interface MetroNetworkMapProps {
  city: MetroCitySystem;
  userGps?: { lat: number; lng: number } | null;
  nearestStations: NearestMetroStationHit[];
  selectedSource: string;
  selectedDest: string;
  activeRoute?: MetroRouteOption | null;
  onSelectStation: (stationName: string) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const MetroNetworkMap: React.FC<MetroNetworkMapProps> = ({
  city,
  userGps,
  nearestStations,
  selectedSource,
  selectedDest,
  activeRoute,
  onSelectStation,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const lastCityIdRef = useRef<string>('');

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [city.centerLat || 17.425, city.centerLng || 78.465],
      zoom: 12,
      minZoom: 10,
      maxZoom: 17,
      zoomControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Re-render metro lines, station pins, GPS highlights, and active route path
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    const coordsByStation = new Map<string, [number, number]>();
    const allCoords: [number, number][] = [];

    // 1. Draw all metro lines in city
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
        L.polyline(pts, {
          color: line.colorHex,
          weight: activeRoute ? 3 : 4.5,
          opacity: activeRoute ? 0.42 : 0.88,
        }).addTo(layer);
      }
    });

    // 2. Highlight active route legs & transfer points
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
          // Outer bright glow
          L.polyline(legPts, {
            color: '#f8fafc',
            weight: 8,
            opacity: 0.45,
          }).addTo(layer);
          // Crisp colored line
          L.polyline(legPts, {
            color: leg.colorHex,
            weight: 5,
            opacity: 1,
          }).addTo(layer);
        }
        if (idx < activeRoute.legs.length - 1) {
          transferStopsSet.add(leg.alightAt.toLowerCase());
        }
      });
    }

    const nearestNames = new Set(nearestStations.map((n) => n.stop.name.toLowerCase()));
    const srcLower = selectedSource.trim().toLowerCase();
    const dstLower = selectedDest.trim().toLowerCase();

    // 3. Draw every station dot cleanly
    const drawnCoords = new Set<string>();
    city.lines.forEach((line) => {
      line.stops.forEach((stop) => {
        if (typeof stop.lat !== 'number' || typeof stop.lng !== 'number') return;
        const stopLower = stop.name.trim().toLowerCase();
        const dedupKey = `${stopLower}:${line.id}`;
        if (drawnCoords.has(dedupKey)) return;
        drawnCoords.add(dedupKey);

        const isSource = stopLower === srcLower;
        const isDest = stopLower === dstLower;
        const isNear = nearestNames.has(stopLower);
        const isTransfer = transferStopsSet.has(stopLower);
        const onActiveRoute = activeStopsSet.has(stopLower);

        if (isNear && !isSource && !isDest) {
          L.circleMarker([stop.lat, stop.lng], {
            radius: 13,
            color: '#34d399',
            weight: 2,
            fillColor: '#10b981',
            fillOpacity: 0.22,
          }).addTo(layer);
        }

        const marker = L.circleMarker([stop.lat, stop.lng], {
          radius: isSource || isDest ? 9 : isTransfer ? 8 : isNear || stop.isInterchange ? 6.5 : onActiveRoute ? 5 : 4,
          color: isSource
            ? '#34d399'
            : isDest
            ? '#fb7185'
            : isTransfer
            ? '#fbbf24'
            : isNear
            ? '#6ee7b7'
            : '#f8fafc',
          weight: isSource || isDest || isTransfer ? 3 : 1.5,
          fillColor: isSource
            ? '#10b981'
            : isDest
            ? '#f43f5e'
            : isTransfer
            ? '#f59e0b'
            : line.colorHex,
          fillOpacity: 0.95,
        });

        const safeStop = escapeHtml(stop.name);
        const nearHit = nearestStations.find((n) => n.stop.name.toLowerCase() === stopLower);
        marker.bindTooltip(
          `<div style="font-size:11px;line-height:1.3">
            <strong>${safeStop}</strong> (${escapeHtml(line.name)})
            ${isSource ? '<br/><span style="color:#10b981;font-weight:700">Selected Origin</span>' : ''}
            ${isDest ? '<br/><span style="color:#f43f5e;font-weight:700">Selected Destination</span>' : ''}
            ${isTransfer ? '<br/><span style="color:#f59e0b;font-weight:700">Interchange Station</span>' : ''}
            ${nearHit ? `<br/><span style="color:#34d399">${nearHit.distanceKm} km away (~${nearHit.walkMinutes} min walk)</span>` : ''}
          </div>`,
          { direction: 'top' }
        );

        marker.on('click', () => {
          onSelectStation(stop.name);
        });

        marker.addTo(layer);
      });
    });

    // 4. Plot User GPS Location dot if detected
    if (userGps) {
      L.circleMarker([userGps.lat, userGps.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 2.5,
        fillColor: '#0ea5e9',
        fillOpacity: 1,
      })
        .bindTooltip('Your GPS Location')
        .addTo(layer);
    }

    // Fit bounds cleanly when switching cities or route changes
    if (lastCityIdRef.current !== city.id) {
      lastCityIdRef.current = city.id;
      if (allCoords.length > 1) {
        map.fitBounds(L.latLngBounds(allCoords), { padding: [25, 25], maxZoom: 13 });
      } else if (city.centerLat && city.centerLng) {
        map.setView([city.centerLat, city.centerLng], 12);
      }
    } else if (activeRoute) {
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
  }, [city, userGps, nearestStations, selectedSource, selectedDest, activeRoute, onSelectStation]);

  return (
    <div className="relative w-full h-72 sm:h-96 rounded-2xl overflow-hidden border border-slate-700/80 bg-slate-950 shadow-xl">
      <div ref={containerRef} className="radar-dark-map w-full h-full z-0" />
      <div className="absolute bottom-2 left-2 z-[400] bg-slate-900/90 backdrop-blur-md border border-slate-700 px-2.5 py-1 rounded-lg text-[10px] text-slate-300 flex items-center gap-2 pointer-events-none">
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-400" /> Near You / Origin
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-amber-400" /> Interchange
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-rose-400" /> Destination
        </span>
      </div>
    </div>
  );
};

export default MetroNetworkMap;
