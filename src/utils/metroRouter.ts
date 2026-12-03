import type { MetroCitySystem, MetroLineInfo, MetroStationStop } from '../data/metroSystemsData';

export interface NearestMetroStationHit {
  cityId: string;
  cityName: string;
  lineId: string;
  lineName: string;
  colorHex: string;
  stop: MetroStationStop;
  distanceKm: number;
  walkMinutes: number;
}

export interface MetroRouteLeg {
  lineId: string;
  lineName: string;
  colorHex: string;
  boardAt: string;
  alightAt: string;
  directionTerminal: string;
  boardPlatform: string;
  stopsCount: number;
  stopNames: string[];
  legMinutes: number;
  interchangeNext?: {
    stationName: string;
    fromLine: string;
    fromPlatform: string;
    toLine: string;
    toPlatform: string;
    toDirectionTerminal: string;
    walkMinutes: number;
    instruction: string;
  };
}

export interface MetroRouteOption {
  id: string;
  badge: 'Fewest Exchanges & Fastest' | 'Fewest Exchanges' | 'Fastest Route' | 'Alternate Route';
  totalMinutes: number;
  totalStops: number;
  exchanges: number;
  estimatedFareInr: number;
  legs: MetroRouteLeg[];
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestMetroStations(
  systems: MetroCitySystem[],
  userLat: number,
  userLng: number,
  maxDistanceKm = 50,
  limit = 4
): NearestMetroStationHit[] {
  const hits: NearestMetroStationHit[] = [];
  for (const sys of systems) {
    for (const line of sys.lines) {
      for (const stop of line.stops) {
        if (typeof stop.lat !== 'number' || typeof stop.lng !== 'number') continue;
        const d = haversineKm(userLat, userLng, stop.lat, stop.lng);
        if (d <= maxDistanceKm) {
          hits.push({
            cityId: sys.id,
            cityName: sys.city,
            lineId: line.id,
            lineName: line.name,
            colorHex: line.colorHex,
            stop,
            distanceKm: Math.round(d * 100) / 100,
            walkMinutes: Math.max(2, Math.round(d * 13)),
          });
        }
      }
    }
  }
  hits.sort((a, b) => a.distanceKm - b.distanceKm);
  // Deduplicate identical station+line pairs
  const seen = new Set<string>();
  const unique: NearestMetroStationHit[] = [];
  for (const h of hits) {
    const k = `${h.cityId}|${h.lineId}|${h.stop.name}`;
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(h);
    }
    if (unique.length >= limit) break;
  }
  return unique;
}

function resolveDirectionAndPlatform(
  line: MetroLineInfo,
  fromIdx: number,
  toIdx: number,
  stopIndexToInspect: number,
  isBoard: boolean
): { terminal: string; platformLabel: string } {
  const goingForward = toIdx >= fromIdx;
  const terminal = goingForward
    ? line.stops[line.stops.length - 1].name
    : line.stops[0].name;

  const stop = line.stops[stopIndexToInspect];
  if (stop?.platformByTerminal?.[terminal]) {
    return {
      terminal,
      platformLabel: `${stop.platformByTerminal[terminal]} (Towards ${terminal})`,
    };
  }
  if (!isBoard && stop?.isInterchange) {
    return {
      terminal,
      platformLabel: `${line.name} Arrival Platform (from ${terminal === line.stops[0].name ? line.stops[line.stops.length - 1].name : line.stops[0].name})`,
    };
  }
  return {
    terminal,
    platformLabel: `Platform ${goingForward ? '1' : '2'} • Towards ${terminal}`,
  };
}

interface SearchState {
  station: string;
  lineId: string;
  stopsTravelled: number;
  exchanges: number;
  legs: {
    line: MetroLineInfo;
    fromIdx: number;
    toIdx: number;
  }[];
  visitedLines: Set<string>;
}

/**
 * Computes multiple distinct route options (Fewest Exchanges, Fastest, and Alternate routes)
 * across the selected metro network with exact platform & terminal direction guidance.
 */
export function findMetroRoutes(
  city: MetroCitySystem,
  fromStation: string,
  toStation: string
): MetroRouteOption[] {
  const fromClean = fromStation.trim().toLowerCase();
  const toClean = toStation.trim().toLowerCase();
  if (!fromClean || !toClean || fromClean === toClean) return [];

  // Map stationName -> occurrences in lines
  const linesByStation = new Map<string, { line: MetroLineInfo; idx: number; canonicalName: string }[]>();
  for (const line of city.lines) {
    line.stops.forEach((stop, idx) => {
      const key = stop.name.trim().toLowerCase();
      const arr = linesByStation.get(key) || [];
      arr.push({ line, idx, canonicalName: stop.name });
      linesByStation.set(key, arr);
    });
  }

  const startLines = linesByStation.get(fromClean);
  const endLines = linesByStation.get(toClean);
  if (!startLines?.length || !endLines?.length) return [];

  const allCompleted: SearchState[] = [];
  const queue: SearchState[] = [];

  for (const startOcc of startLines) {
    queue.push({
      station: startOcc.canonicalName,
      lineId: startOcc.line.id,
      stopsTravelled: 0,
      exchanges: 0,
      legs: [],
      visitedLines: new Set([startOcc.line.id]),
    });
  }

  // BFS across line-hops (at most 3 transfers = 4 lines, covers any Indian metro cleanly)
  while (queue.length > 0 && allCompleted.length < 18) {
    const curr = queue.shift()!;
    const occs = linesByStation.get(curr.station.toLowerCase()) || [];
    const onThisLine = occs.find((o) => o.line.id === curr.lineId);
    if (!onThisLine) continue;

    const line = onThisLine.line;
    const fromIdx = onThisLine.idx;

    // 1. Can we reach destination directly along this line?
    const destOnLineIdx = line.stops.findIndex((s) => s.name.toLowerCase() === toClean);
    if (destOnLineIdx !== -1 && destOnLineIdx !== fromIdx) {
      const stopsDelta = Math.abs(destOnLineIdx - fromIdx);
      allCompleted.push({
        station: line.stops[destOnLineIdx].name,
        lineId: line.id,
        stopsTravelled: curr.stopsTravelled + stopsDelta,
        exchanges: curr.legs.length,
        legs: [...curr.legs, { line, fromIdx, toIdx: destOnLineIdx }],
        visitedLines: curr.visitedLines,
      });
    }

    // 2. Otherwise explore every interchange station along this line
    if (curr.legs.length >= 2) continue;
    line.stops.forEach((stop, stopIdx) => {
      if (stopIdx === fromIdx) return;
      const otherLines = (linesByStation.get(stop.name.toLowerCase()) || []).filter(
        (o) => !curr.visitedLines.has(o.line.id)
      );
      if (otherLines.length === 0) return;

      const stopsDelta = Math.abs(stopIdx - fromIdx);
      for (const nextOcc of otherLines) {
        const nextVisited = new Set(curr.visitedLines);
        nextVisited.add(nextOcc.line.id);
        queue.push({
          station: nextOcc.canonicalName,
          lineId: nextOcc.line.id,
          stopsTravelled: curr.stopsTravelled + stopsDelta,
          exchanges: curr.legs.length + 1,
          legs: [...curr.legs, { line, fromIdx, toIdx: stopIdx }],
          visitedLines: nextVisited,
        });
      }
    });
  }

  if (allCompleted.length === 0) return [];

  // Deduplicate by exact line-sequence signature keeping lowest stops for each corridor path
  const bySignature = new Map<string, SearchState>();
  for (const cand of allCompleted) {
    const sig = cand.legs
      .map((l) => `${l.line.id}:${l.line.stops[l.toIdx].name}`)
      .join('->');
    const prev = bySignature.get(sig);
    if (!prev || cand.stopsTravelled < prev.stopsTravelled) {
      bySignature.set(sig, cand);
    }
  }

  const uniquePaths = Array.from(bySignature.values());

  const buildOption = (
    st: SearchState,
    badge: MetroRouteOption['badge'],
    idx: number
  ): MetroRouteOption => {
    const legs: MetroRouteLeg[] = st.legs.map((leg, legIndex) => {
      const start = Math.min(leg.fromIdx, leg.toIdx);
      const end = Math.max(leg.fromIdx, leg.toIdx);
      const slice = leg.line.stops.slice(start, end + 1).map((s) => s.name);
      if (leg.toIdx < leg.fromIdx) slice.reverse();

      const boardDir = resolveDirectionAndPlatform(
        leg.line,
        leg.fromIdx,
        leg.toIdx,
        leg.fromIdx,
        true
      );
      const alightDir = resolveDirectionAndPlatform(
        leg.line,
        leg.fromIdx,
        leg.toIdx,
        leg.toIdx,
        false
      );
      const stopsCount = Math.abs(leg.toIdx - leg.fromIdx);
      const legMinutes = Math.max(3, Math.round(stopsCount * 2.2));

      let interchangeNext: MetroRouteLeg['interchangeNext'];
      const nextLeg = st.legs[legIndex + 1];
      if (nextLeg) {
        const nextBoard = resolveDirectionAndPlatform(
          nextLeg.line,
          nextLeg.fromIdx,
          nextLeg.toIdx,
          nextLeg.fromIdx,
          true
        );
        interchangeNext = {
          stationName: leg.line.stops[leg.toIdx].name,
          fromLine: leg.line.name,
          fromPlatform: alightDir.platformLabel,
          toLine: nextLeg.line.name,
          toPlatform: nextBoard.platformLabel,
          toDirectionTerminal: nextBoard.terminal,
          walkMinutes: 4,
          instruction: `Alight at ${leg.line.stops[leg.toIdx].name} (${leg.line.name} ${alightDir.platformLabel}) → Follow transfer signs via concourse/escalator to ${nextLeg.line.name} ${nextBoard.platformLabel}.`,
        };
      }

      return {
        lineId: leg.line.id,
        lineName: leg.line.name,
        colorHex: leg.line.colorHex,
        boardAt: leg.line.stops[leg.fromIdx].name,
        alightAt: leg.line.stops[leg.toIdx].name,
        directionTerminal: boardDir.terminal,
        boardPlatform: boardDir.platformLabel,
        stopsCount,
        stopNames: slice,
        legMinutes,
        interchangeNext,
      };
    });

    const totalMinutes =
      legs.reduce((sum, l) => sum + l.legMinutes, 0) + st.exchanges * 4;
    const estimatedFareInr = Math.min(60, Math.max(10, 10 + Math.floor(st.stopsTravelled / 3) * 5));

    return {
      id: `opt-${idx}-${badge.replace(/\s+/g, '-')}`,
      badge,
      totalMinutes,
      totalStops: st.stopsTravelled,
      exchanges: st.exchanges,
      estimatedFareInr,
      legs,
    };
  };

  // Pick Minimum Exchanges, Fastest Time (only if strictly faster), and distinct Alternate routes
  const estimatedMinutes = (s: SearchState) =>
    s.legs.reduce(
      (sum, l) => sum + Math.max(3, Math.round(Math.abs(l.toIdx - l.fromIdx) * 2.2)),
      0
    ) +
    s.exchanges * 4;

  const sortedByExchanges = [...uniquePaths].sort(
    (a, b) => a.exchanges - b.exchanges || estimatedMinutes(a) - estimatedMinutes(b)
  );
  const sortedByTime = [...uniquePaths].sort(
    (a, b) =>
      estimatedMinutes(a) - estimatedMinutes(b) ||
      a.exchanges - b.exchanges ||
      a.stopsTravelled - b.stopsTravelled
  );

  const chosen: MetroRouteOption[] = [];
  const usedSigs = new Set<string>();

  const sigOf = (s: SearchState) => s.legs.map((l) => `${l.line.id}:${l.toIdx}`).join('|');

  const fewest = sortedByExchanges[0];
  const fastest = sortedByTime[0];

  if (fewest) {
    const fewestIsAlsoFastest =
      !fastest || sigOf(fewest) === sigOf(fastest) || estimatedMinutes(fewest) <= estimatedMinutes(fastest);
    const opt = buildOption(
      fewest,
      fewestIsAlsoFastest ? 'Fewest Exchanges & Fastest' : 'Fewest Exchanges',
      0
    );
    chosen.push(opt);
    usedSigs.add(sigOf(fewest));

    if (!fewestIsAlsoFastest && fastest) {
      chosen.push(buildOption(fastest, 'Fastest Route', chosen.length));
      usedSigs.add(sigOf(fastest));
    }
  }

  for (const c of sortedByTime) {
    if (chosen.length >= 3) break;
    if (usedSigs.has(sigOf(c))) continue;
    chosen.push(buildOption(c, 'Alternate Route', chosen.length));
    usedSigs.add(sigOf(c));
  }

  return chosen;
}
