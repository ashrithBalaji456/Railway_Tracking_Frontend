import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  DoorOpen,
  Eye,
  Footprints,
  Layers,
  Search,
} from 'lucide-react';
import Coach3DViewer, { type CameraViewMode } from './Coach3DViewer';
import {
  buildSeatingRows,
  buildSleepingBays,
  findSeatLocation,
  type BayGroup,
  type BerthUnit,
  type NormalizedClass,
} from '../utils/coachSeatLayouts';

interface CoachCabinInteriorProps {
  coachLabel: string;
  classDisplayName?: string;
  normalizedClass: NormalizedClass;
  capacity: number;
  isLhb: boolean;
  isIcf: boolean;
  isVandeBharat: boolean;
  viewMode: '3D' | '2D';
  onToggleViewMode?: () => void;
  selectedSeat: number | null;
  onSelectSeat: (seat: number | null) => void;
  showInlineSeatSearch?: boolean;
  autoWalkNonce?: number;
}

const PASSENGER_SEATING_CLASSES: NormalizedClass[] = ['2S', 'CC', 'EC', 'EV', 'EA'];
const SLEEPER_OR_AC_CLASSES: NormalizedClass[] = ['1A', 'HA', '2A', '3A', '3E', 'SL'];

const CoachCabinInterior: React.FC<CoachCabinInteriorProps> = ({
  coachLabel,
  classDisplayName,
  normalizedClass,
  capacity,
  isLhb,
  isIcf,
  isVandeBharat,
  viewMode,
  onToggleViewMode,
  selectedSeat,
  onSelectSeat,
  showInlineSeatSearch = true,
  autoWalkNonce = 0,
}) => {
  const [seatSearchInput, setSeatSearchInput] = useState<string>('');
  const [walkingStage, setWalkingStage] = useState<'IDLE' | 'DOOR' | 'ARRIVED'>('IDLE');
  const [cameraMode, setCameraMode] = useState<CameraViewMode>('CUTAWAY');
  const [walkNonce, setWalkNonce] = useState<number>(0);

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const berthRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const frontDoorRef = useRef<HTMLDivElement | null>(null);
  const backDoorRef = useRef<HTMLDivElement | null>(null);
  const walkTimerRef = useRef<number | null>(null);

  const isPassengerSeating = PASSENGER_SEATING_CLASSES.includes(normalizedClass);
  const isSleeperOrAc = SLEEPER_OR_AC_CLASSES.includes(normalizedClass);

  const bays: BayGroup[] = useMemo(() => {
    if (!isSleeperOrAc || capacity <= 0) return [];
    return buildSleepingBays(normalizedClass, capacity);
  }, [isSleeperOrAc, normalizedClass, capacity]);

  const rows: BayGroup[] = useMemo(() => {
    if (!isPassengerSeating || capacity <= 0) return [];
    return buildSeatingRows(normalizedClass, capacity, isVandeBharat);
  }, [isPassengerSeating, normalizedClass, capacity, isVandeBharat]);

  const activeContainers = isPassengerSeating ? rows : bays;

  const selectedLocation = useMemo(
    () => findSeatLocation(selectedSeat, activeContainers, isPassengerSeating),
    [selectedSeat, activeContainers, isPassengerSeating]
  );

  useEffect(() => {
    if (selectedSeat !== null) {
      setSeatSearchInput(String(selectedSeat));
    }
  }, [selectedSeat]);

  useEffect(() => {
    setCameraMode('CUTAWAY');
  }, [coachLabel, normalizedClass, capacity]);

  useEffect(() => {
    return () => {
      if (walkTimerRef.current !== null) {
        window.clearTimeout(walkTimerRef.current);
      }
    };
  }, []);

  const runDoorToSeatWalk = (seatNum: number) => {
    const loc = findSeatLocation(seatNum, activeContainers, isPassengerSeating);
    if (!loc) return;
    if (walkTimerRef.current !== null) {
      window.clearTimeout(walkTimerRef.current);
    }

    if (viewMode === '3D') {
      setCameraMode('WALK');
      setWalkNonce((n) => n + 1);
      setWalkingStage('ARRIVED');
      stageWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    setWalkingStage('ARRIVED');
    const berthEl = berthRefs.current[seatNum];
    if (berthEl) {
      berthEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }
  };

  useEffect(() => {
    if (autoWalkNonce > 0 && selectedSeat !== null) {
      runDoorToSeatWalk(selectedSeat);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoWalkNonce]);

  const handleSeatSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(seatSearchInput.trim(), 10);
    if (!Number.isFinite(num) || num <= 0 || num > capacity) return;
    onSelectSeat(num);
    window.requestAnimationFrame(() => runDoorToSeatWalk(num));
  };

  const renderBerthButton = (u: BerthUnit) => {
    const isSel = selectedSeat === u.seat;
    const isWindowOrSide = u.label === 'W' || u.label === 'SL' || u.label === 'SU';
    return (
      <button
        key={u.seat}
        ref={(el) => {
          berthRefs.current[u.seat] = el;
        }}
        type="button"
        onClick={() => {
          onSelectSeat(u.seat);
          setWalkingStage('ARRIVED');
        }}
        className={`w-11 h-10 sm:w-12 sm:h-11 rounded-lg border flex flex-col items-center justify-center p-0.5 cursor-pointer transition-transform duration-150 will-change-transform ${
          isSel
            ? 'bg-gradient-to-b from-indigo-500 to-indigo-700 border-amber-300 text-white ring-2 ring-amber-400/80 scale-105'
            : isWindowOrSide
            ? 'bg-gradient-to-b from-slate-800 to-slate-900 border-sky-500/35 hover:border-sky-400 text-slate-100'
            : 'bg-gradient-to-b from-slate-850 to-slate-950 border-slate-700 hover:border-slate-500 text-slate-200'
        }`}
      >
        <span className="text-xs sm:text-sm font-black leading-none">{u.seat}</span>
        <span
          className={`text-[8px] font-extrabold uppercase tracking-tight mt-0.5 ${
            isSel ? 'text-amber-200' : isWindowOrSide ? 'text-sky-300' : 'text-slate-400'
          }`}
        >
          {u.label}
        </span>
      </button>
    );
  };

  const isContainerOnShortestPath = (idx: number) => {
    if (!selectedLocation) return false;
    const { shortestDoor, targetIndex } = selectedLocation.route;
    return shortestDoor === 'FRONT' ? idx <= targetIndex : idx >= targetIndex;
  };

  const renderDoorBanner = (door: 'FRONT' | 'BACK') => {
    const isBest = selectedLocation?.route.shortestDoor === door;
    const stepsCount = selectedLocation
      ? door === 'FRONT'
        ? selectedLocation.route.stepsFromFront + 1
        : selectedLocation.route.stepsFromBack + 1
      : null;
    const isRefFront = door === 'FRONT';

    return (
      <div
        ref={isRefFront ? frontDoorRef : backDoorRef}
        className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 transition-all duration-200 ${
          isBest
            ? 'bg-emerald-950/70 border-emerald-400/70 text-emerald-100 shadow-lg shadow-emerald-950/50'
            : 'bg-slate-950/80 border-slate-800 text-slate-400'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-extrabold tracking-wide uppercase">
          <DoorOpen className={`w-4 h-4 ${isBest ? 'text-emerald-300' : 'text-slate-500'}`} />
          <span>{isRefFront ? 'Front Entry Doors (Bay 1 End)' : 'Back Entry Doors (Last Bay End)'}</span>
        </div>

        <div className="flex items-center gap-2">
          {isBest ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black uppercase tracking-wider">
              <Footprints className="w-3 h-3" />
              Shortest Entry • {stepsCount} {selectedLocation?.route.unitLabel}
              {stepsCount && stepsCount > 1 ? 's' : ''}
            </span>
          ) : stepsCount !== null ? (
            <span className="text-[10px] font-semibold text-slate-500">
              Farther ({stepsCount} {selectedLocation?.route.unitLabel}s)
            </span>
          ) : (
            <span className="text-[10px] font-semibold text-slate-500">Entry / Exit</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Top Info + Seat Search Bar */}
      {showInlineSeatSearch && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/90 border border-slate-800 rounded-xl p-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-black text-white">{coachLabel}</span>
              <span className="px-2 py-0.5 rounded bg-indigo-950 border border-indigo-800 text-indigo-300 text-[11px] font-bold">
                {classDisplayName || normalizedClass}
              </span>
              {capacity > 0 && (
                <span className="px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/60 text-emerald-300 text-[11px] font-bold">
                  {capacity} {isPassengerSeating ? 'Seats' : 'Berths'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-amber-300/90 font-medium">
              Tap any seat/berth or enter your seat # to see the shortest door path.
            </p>
          </div>

          {capacity > 0 && (
            <form onSubmit={handleSeatSearch} className="flex items-center gap-1.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  min={1}
                  max={capacity}
                  value={seatSearchInput}
                  onChange={(e) => setSeatSearchInput(e.target.value)}
                  placeholder={`Seat 1-${capacity}`}
                  className="w-32 bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-2 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer transition"
              >
                Find
              </button>
              {onToggleViewMode && (
                <button
                  type="button"
                  onClick={onToggleViewMode}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer transition flex items-center gap-1"
                >
                  <Layers className="w-3.5 h-3.5 text-indigo-400" />
                  <span>{viewMode}</span>
                </button>
              )}
            </form>
          )}
        </div>
      )}

      {/* Vistadome Glass Roof & Observation Lounge Banner */}
      {normalizedClass === 'EV' && (
        <div className="bg-gradient-to-r from-sky-950/60 via-cyan-950/40 to-emerald-950/50 border border-sky-700/40 rounded-xl px-4 py-2.5 text-xs text-sky-200 flex items-center gap-2">
          <Eye className="w-4 h-4 text-sky-400 shrink-0" />
          <span>
            <strong>Vistadome Panoramic Coach:</strong> Glass ceiling + 180° rotatable seats
            {capacity === 44 ? ' + Rear Observation Lounge' : ''}.
          </span>
        </div>
      )}

      {/* Selected Berth + Shortest-Door Route Card */}
      {selectedLocation && (
        <div className="bg-gradient-to-r from-indigo-950/85 via-slate-900 to-emerald-950/40 border border-indigo-500/45 rounded-xl p-3.5 space-y-2.5 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white font-black text-base flex items-center justify-center shadow ring-2 ring-amber-400/70">
                {selectedLocation.unit.seat}
              </div>
              <div>
                <div className="text-sm font-extrabold text-white flex items-center gap-2 flex-wrap">
                  <span>
                    {coachLabel} • Seat / Berth {selectedLocation.unit.seat}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-black uppercase">
                    {selectedLocation.route.doorLabel}
                  </span>
                </div>
                <div className="text-xs text-indigo-200 font-semibold mt-0.5">
                  {selectedLocation.route.summaryText}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-950 border border-slate-700 text-slate-300">
                {isLhb ? 'LHB Layout' : isIcf ? 'ICF Layout' : 'Standard Layout'}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (viewMode === '2D' && onToggleViewMode) {
                    onToggleViewMode();
                  }
                  setCameraMode('WALK');
                  setWalkNonce((n) => n + 1);
                  stageWrapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black uppercase tracking-wide cursor-pointer transition shadow"
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>{walkingStage === 'DOOR' ? 'Walking...' : 'Walk in 3D'}</span>
              </button>
            </div>
          </div>

          {/* Mini Horizontal Position Gauge inside Coach (Front Door <---> Back Door) */}
          <div className="pt-1">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 mb-1">
              <span className={selectedLocation.route.shortestDoor === 'FRONT' ? 'text-emerald-300' : ''}>
                🚪 Front Door
              </span>
              <span className="text-amber-300">
                {selectedLocation.containerTitle} ({selectedLocation.route.targetIndex + 1}/{selectedLocation.route.totalUnits})
              </span>
              <span className={selectedLocation.route.shortestDoor === 'BACK' ? 'text-emerald-300' : ''}>
                Back Door 🚪
              </span>
            </div>
            <div className="relative h-2 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
              <div
                style={{
                  left:
                    selectedLocation.route.shortestDoor === 'FRONT'
                      ? '0%'
                      : `${selectedLocation.route.progressFraction * 100}%`,
                  width:
                    selectedLocation.route.shortestDoor === 'FRONT'
                      ? `${Math.max(4, selectedLocation.route.progressFraction * 100)}%`
                      : `${Math.max(4, (1 - selectedLocation.route.progressFraction) * 100)}%`,
                }}
                className="absolute top-0 bottom-0 bg-gradient-to-r from-emerald-400 to-indigo-400 rounded-full transition-all duration-300"
              />
              <div
                style={{ left: `calc(${selectedLocation.route.progressFraction * 100}% - 5px)` }}
                className="absolute top-0 bottom-0 w-2.5 bg-amber-400 rounded-full shadow"
              />
            </div>
          </div>
        </div>
      )}

      {/* Real WebGL 3D Architectural Coach Stage */}
      {viewMode === '3D' && (isSleeperOrAc || isPassengerSeating) && activeContainers.length > 0 && (
        <div ref={stageWrapRef}>
          <Coach3DViewer
            coachLabel={coachLabel}
            normalizedClass={normalizedClass}
            containers={activeContainers}
            isSeating={isPassengerSeating}
            isLhb={isLhb}
            isIcf={isIcf}
            isVandeBharat={isVandeBharat}
            capacity={capacity}
            selectedSeat={selectedSeat}
            selectedLocation={selectedLocation}
            onSelectSeat={(seat) => {
              onSelectSeat(seat);
              setWalkingStage('ARRIVED');
            }}
            cameraMode={cameraMode}
            onChangeCameraMode={setCameraMode}
            walkTriggerNonce={walkNonce}
          />
        </div>
      )}

      {/* 2D Blueprint Floorplan: Sleeper / AC Berth Stage */}
      {viewMode === '2D' && isSleeperOrAc && bays.length > 0 && (
        <div className="max-w-2xl mx-auto">
          <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-3 sm:p-5 shadow-2xl space-y-3">
            {renderDoorBanner('FRONT')}

            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400 px-1 pt-1">
              <span className="flex items-center gap-1 text-sky-400">
                <Compass className="w-3 h-3" /> Main Cabin Window Side
              </span>
              <span>Aisle</span>
              <span className="text-sky-400">Side Window</span>
            </div>

            {bays.map((bay, bayIdx) => {
              const onPath = isContainerOnShortestPath(bayIdx);
              const isTargetBay = selectedLocation?.route.targetIndex === bayIdx;
              const goingDown = selectedLocation?.route.shortestDoor === 'FRONT';

              return (
                <div
                  key={bayIdx}
                  className={`border rounded-xl p-3 space-y-2.5 transition-colors duration-200 ${
                    isTargetBay
                      ? 'bg-indigo-950/45 border-amber-400/70 shadow-lg shadow-indigo-950/50'
                      : onPath
                      ? 'bg-emerald-950/20 border-emerald-500/45'
                      : 'bg-gradient-to-b from-slate-950/90 to-slate-900/60 border-slate-800/90 shadow-inner'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-slate-800/70 pb-1.5">
                    <span className="text-[11px] font-extrabold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                      <span>{bay.title}</span>
                      {isTargetBay && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black">
                          YOUR BERTH HERE
                        </span>
                      )}
                    </span>
                    {bay.subtitle && <span className="text-[10px] font-semibold text-amber-300">{bay.subtitle}</span>}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {/* Left Main Column */}
                    <div className="flex items-center gap-2 sm:gap-3">
                      {bay.mainLeft && bay.mainLeft.length > 0 && (
                        <div className="flex flex-col gap-1.5">{bay.mainLeft.map(renderBerthButton)}</div>
                      )}
                      {bay.mainRight && bay.mainRight.length > 0 && (
                        <>
                          <div className="text-[10px] text-slate-600 font-bold select-none">↔</div>
                          <div className="flex flex-col gap-1.5">{bay.mainRight.map(renderBerthButton)}</div>
                        </>
                      )}
                    </div>

                    {/* Aisle (Lights up cleanly along shortest path!) */}
                    <div className="flex-1 flex flex-col items-center justify-center relative min-h-[4rem]">
                      {onPath ? (
                        <div className="flex flex-col items-center gap-0.5 text-emerald-400">
                          {isTargetBay ? (
                            <Footprints className="w-4 h-4 text-amber-300 animate-pulse" />
                          ) : goingDown ? (
                            <ChevronDown className="w-5 h-5 animate-bounce" />
                          ) : (
                            <ChevronUp className="w-5 h-5 animate-bounce" />
                          )}
                          <span className="text-[8px] font-black uppercase tracking-widest text-emerald-300">
                            {isTargetBay ? 'Arrive' : 'Walk'}
                          </span>
                        </div>
                      ) : (
                        <div className="h-16 w-1 rounded-full bg-slate-800/70" />
                      )}
                    </div>

                    {/* Side Berths */}
                    {bay.side && bay.side.length > 0 ? (
                      <div className="flex flex-col gap-1.5 pl-2 border-l border-dashed border-sky-500/25">
                        {bay.side.map(renderBerthButton)}
                      </div>
                    ) : (
                      <div className="text-[10px] font-semibold text-slate-500 italic pr-2">Corridor</div>
                    )}
                  </div>
                </div>
              );
            })}

            {renderDoorBanner('BACK')}
          </div>
        </div>
      )}

      {/* 2D Blueprint Floorplan: Passenger Seating (2S / CC / EC / EV / EA) Stage */}
      {viewMode === '2D' && isPassengerSeating && rows.length > 0 && (
        <div className="max-w-xl mx-auto">
          <div className="bg-slate-900/95 border border-slate-800 rounded-2xl p-3 sm:p-5 shadow-2xl space-y-2.5">
            {renderDoorBanner('FRONT')}

            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-sky-400 px-1 py-1 border-b border-slate-800">
              <span>🪟 Left Window</span>
              <span className="text-slate-500">Aisle</span>
              <span>Right Window 🪟</span>
            </div>

            {rows.map((row, rIdx) => {
              const onPath = isContainerOnShortestPath(rIdx);
              const isTargetRow = selectedLocation?.route.targetIndex === rIdx;
              const goingDown = selectedLocation?.route.shortestDoor === 'FRONT';

              return (
                <div
                  key={rIdx}
                  className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg transition-colors duration-150 ${
                    isTargetRow
                      ? 'bg-indigo-950/55 ring-1 ring-amber-400/70'
                      : onPath
                      ? 'bg-emerald-950/20'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-1.5">{(row.rowLeft || []).map(renderBerthButton)}</div>
                  <div className="flex flex-col items-center min-w-[3.2rem]">
                    {onPath && (
                      <span className="text-emerald-400 leading-none">
                        {isTargetRow ? (
                          <Footprints className="w-3.5 h-3.5 text-amber-300" />
                        ) : goingDown ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronUp className="w-3.5 h-3.5" />
                        )}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-bold select-none ${
                        isTargetRow ? 'text-amber-300' : onPath ? 'text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      {row.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">{(row.rowRight || []).map(renderBerthButton)}</div>
                </div>
              );
            })}

            {normalizedClass === 'EV' && capacity === 44 && (
              <div className="p-3 rounded-xl bg-gradient-to-r from-sky-950/60 to-emerald-950/50 border border-sky-700/40 text-center text-xs font-bold text-sky-200">
                🔭 Rear Panoramic Observation Lounge (Open Viewing Deck)
              </div>
            )}

            {renderDoorBanner('BACK')}
          </div>
        </div>
      )}

      {!isSleeperOrAc && !isPassengerSeating && (
        <div className="max-w-lg mx-auto text-center py-8 px-4 bg-slate-900/60 border border-slate-800 rounded-2xl space-y-2">
          <div className="text-3xl select-none">
            {normalizedClass === 'LOCO'
              ? '🚂'
              : normalizedClass === 'PC'
              ? '🍽️'
              : normalizedClass === 'EOG'
              ? '⚡'
              : normalizedClass === 'SLRD'
              ? '🛡️'
              : '💺'}
          </div>
          <h4 className="font-extrabold text-slate-200 text-sm">
            {normalizedClass === 'LOCO'
              ? isVandeBharat
                ? 'Vande Bharat Aerodynamic Driving Cab'
                : 'Locomotive Engine'
              : normalizedClass === 'PC'
              ? 'Pantry Car (Onboard Catering Kitchen)'
              : normalizedClass === 'EOG'
              ? 'LHB End-on-Generation Power Car'
              : normalizedClass === 'SLRD'
              ? 'Guard Brake, Luggage & Divyangjan Van'
              : 'General Unreserved Seating Coach'}
          </h4>
          <p className="text-xs text-slate-400">
            {normalizedClass === 'GEN'
              ? 'Unreserved general compartment — seating is first-come, first-served.'
              : 'Non-passenger operational coach — no reserved passenger berths.'}
          </p>
        </div>
      )}
    </div>
  );
};

export default CoachCabinInterior;
