import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Armchair,
  ArrowLeft,
  DoorOpen,
  Footprints,
  Layers,
  Search,
} from 'lucide-react';
import CoachCabinInterior from '../components/CoachCabinInterior';
import {
  buildSeatingRows,
  buildSleepingBays,
  findSeatLocation,
  type NormalizedClass,
} from '../utils/coachSeatLayouts';

type CoachPresetKey =
  | 'SL'
  | '3A'
  | '3E'
  | '2A'
  | '1A'
  | 'HA'
  | '2S'
  | 'CC'
  | 'EC'
  | 'VB_CC'
  | 'VB_EC'
  | 'EV';

interface CoachPreset {
  key: CoachPresetKey;
  code: string;
  label: string;
  group: 'OVERNIGHT' | 'SEATING';
  normalizedClass: NormalizedClass;
  supportsLhb: boolean;
  supportsIcf: boolean;
  isTrainset?: boolean;
  lhbOptions: Array<{ label: string; capacity: number }>;
  icfOptions: Array<{ label: string; capacity: number }>;
}

const COACH_PRESETS: CoachPreset[] = [
  {
    key: 'SL',
    code: 'SL',
    label: 'Sleeper Class',
    group: 'OVERNIGHT',
    normalizedClass: 'SL',
    supportsLhb: true,
    supportsIcf: true,
    lhbOptions: [{ label: '80 Berths (10 bays)', capacity: 80 }],
    icfOptions: [{ label: '72 Berths (9 bays)', capacity: 72 }],
  },
  {
    key: '3A',
    code: '3A',
    label: 'AC 3 Tier',
    group: 'OVERNIGHT',
    normalizedClass: '3A',
    supportsLhb: true,
    supportsIcf: true,
    lhbOptions: [{ label: '72 Berths (9 bays)', capacity: 72 }],
    icfOptions: [{ label: '64 Berths (8 bays)', capacity: 64 }],
  },
  {
    key: '3E',
    code: '3E',
    label: 'AC 3 Economy (M)',
    group: 'OVERNIGHT',
    normalizedClass: '3E',
    supportsLhb: true,
    supportsIcf: false,
    lhbOptions: [
      { label: '80 Berths (10 bays)', capacity: 80 },
      { label: '83 Berths (Extra 3-bay)', capacity: 83 },
    ],
    icfOptions: [],
  },
  {
    key: '2A',
    code: '2A',
    label: 'AC 2 Tier',
    group: 'OVERNIGHT',
    normalizedClass: '2A',
    supportsLhb: true,
    supportsIcf: true,
    lhbOptions: [
      { label: '52 Berths (Standard)', capacity: 52 },
      { label: '54 Berths (Extended)', capacity: 54 },
    ],
    icfOptions: [{ label: '46 Berths (Standard)', capacity: 46 }],
  },
  {
    key: '1A',
    code: '1A',
    label: 'AC First Class',
    group: 'OVERNIGHT',
    normalizedClass: '1A',
    supportsLhb: true,
    supportsIcf: true,
    lhbOptions: [
      { label: '24 Berths', capacity: 24 },
      { label: '26 Berths', capacity: 26 },
    ],
    icfOptions: [{ label: '18 Berths', capacity: 18 }],
  },
  {
    key: 'HA',
    code: 'HA',
    label: '1A + 2A Hybrid',
    group: 'OVERNIGHT',
    normalizedClass: 'HA',
    supportsLhb: true,
    supportsIcf: true,
    lhbOptions: [{ label: '30 Berths (10 1A + 20 2A)', capacity: 30 }],
    icfOptions: [{ label: '30 Berths (10 1A + 20 2A)', capacity: 30 }],
  },
  {
    key: '2S',
    code: '2S',
    label: 'Second Sitting',
    group: 'SEATING',
    normalizedClass: '2S',
    supportsLhb: true,
    supportsIcf: true,
    lhbOptions: [{ label: '108 Seats (18×3+3)', capacity: 108 }],
    icfOptions: [{ label: '108 Seats (18×3+3)', capacity: 108 }],
  },
  {
    key: 'CC',
    code: 'CC',
    label: 'AC Chair Car',
    group: 'SEATING',
    normalizedClass: 'CC',
    supportsLhb: true,
    supportsIcf: true,
    lhbOptions: [
      { label: '78 Seats (3+2)', capacity: 78 },
      { label: '102 Seats (Garib Rath)', capacity: 102 },
    ],
    icfOptions: [
      { label: '73 Seats (3+2)', capacity: 73 },
      { label: '102 Seats (Garib Rath)', capacity: 102 },
    ],
  },
  {
    key: 'EC',
    code: 'EC',
    label: 'Executive Chair Car',
    group: 'SEATING',
    normalizedClass: 'EC',
    supportsLhb: true,
    supportsIcf: true,
    lhbOptions: [{ label: '56 Seats (2+2)', capacity: 56 }],
    icfOptions: [{ label: '46 Seats (2+2)', capacity: 46 }],
  },
  {
    key: 'VB_CC',
    code: 'VB CC',
    label: 'Vande Bharat Chair',
    group: 'SEATING',
    normalizedClass: 'CC',
    supportsLhb: true,
    supportsIcf: false,
    isTrainset: true,
    lhbOptions: [
      { label: '78 Seats (Middle Coach)', capacity: 78 },
      { label: '44 Seats (End Driver Car)', capacity: 44 },
    ],
    icfOptions: [],
  },
  {
    key: 'VB_EC',
    code: 'VB EC',
    label: 'Vande Bharat Exec',
    group: 'SEATING',
    normalizedClass: 'EC',
    supportsLhb: true,
    supportsIcf: false,
    isTrainset: true,
    lhbOptions: [{ label: '52 Rotating Seats (13×2+2)', capacity: 52 }],
    icfOptions: [],
  },
  {
    key: 'EV',
    code: 'EV',
    label: 'Vistadome AC',
    group: 'SEATING',
    normalizedClass: 'EV',
    supportsLhb: true,
    supportsIcf: false,
    lhbOptions: [
      { label: '44 Seats + Lounge', capacity: 44 },
      { label: '56 Seats (2+2)', capacity: 56 },
    ],
    icfOptions: [],
  },
];

export default function SeatFinderPage() {
  const navigate = useNavigate();
  const [selectedPresetKey, setSelectedPresetKey] = useState<CoachPresetKey>('SL');
  const [rakeType, setRakeType] = useState<'LHB' | 'ICF'>('LHB');
  const [variantIdx, setVariantIdx] = useState<number>(0);
  const [seatInput, setSeatInput] = useState<string>('');
  const [selectedSeat, setSelectedSeat] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<'3D' | '2D'>('3D');
  const [walkNonce, setWalkNonce] = useState<number>(0);

  const preset = useMemo(
    () => COACH_PRESETS.find((p) => p.key === selectedPresetKey) || COACH_PRESETS[0],
    [selectedPresetKey]
  );

  const effectiveRake: 'LHB' | 'ICF' = preset.supportsIcf ? rakeType : 'LHB';
  const variantOptions = effectiveRake === 'LHB' ? preset.lhbOptions : preset.icfOptions;
  const activeVariant = variantOptions[variantIdx] || variantOptions[0] || { label: '', capacity: 72 };
  const capacity = activeVariant.capacity;
  const isVandeBharat = Boolean(preset.isTrainset);
  const isSeating = preset.group === 'SEATING';

  const containers = useMemo(
    () =>
      isSeating
        ? buildSeatingRows(preset.normalizedClass, capacity, isVandeBharat)
        : buildSleepingBays(preset.normalizedClass, capacity),
    [isSeating, preset.normalizedClass, capacity, isVandeBharat]
  );

  const activeLocation = useMemo(
    () => findSeatLocation(selectedSeat, containers, isSeating),
    [selectedSeat, containers, isSeating]
  );

  const handleSelectPreset = (p: CoachPreset) => {
    setSelectedPresetKey(p.key);
    setVariantIdx(0);
    setSelectedSeat(null);
    setSeatInput('');
    if (!p.supportsIcf) setRakeType('LHB');
  };

  const handleSelectRake = (r: 'LHB' | 'ICF') => {
    setRakeType(r);
    setVariantIdx(0);
    setSelectedSeat((prev) => {
      const nextOpts = r === 'LHB' ? preset.lhbOptions : preset.icfOptions;
      const nextCap = nextOpts[0]?.capacity || 72;
      return prev && prev <= nextCap ? prev : null;
    });
  };

  const handleFindSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(seatInput.trim(), 10);
    if (!Number.isFinite(num) || num < 1 || num > capacity) return;
    setSelectedSeat(num);
    setViewMode('3D');
    setWalkNonce((n) => n + 1);
  };

  return (
    <div className="max-w-5xl mx-auto px-2 sm:px-4 py-3 sm:py-6 space-y-5 pb-20 sm:pb-10">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center space-x-2 text-slate-400 hover:text-slate-200 transition-colors text-xs sm:text-sm font-semibold cursor-pointer bg-slate-900/50 border border-slate-800 px-3 py-1.5 rounded-lg hover:bg-slate-900"
        >
          <ArrowLeft className="h-4 w-4 text-indigo-400" />
          <span>Back</span>
        </button>

        <span className="text-[11px] font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-800/50 px-2.5 py-1 rounded-full">
          Works Offline • 0 API Calls
        </span>
      </div>

      {/* Hero Header */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/50 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center">
                <Armchair className="w-5 h-5 text-indigo-400" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Where Is Your Seat?
              </h1>
              {isVandeBharat ? (
                <span className="px-2 py-0.5 rounded bg-orange-600 text-white text-[10px] font-black uppercase">
                  TRAINSET
                </span>
              ) : effectiveRake === 'LHB' ? (
                <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-black uppercase">
                  LHB
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] font-black uppercase">
                  ICF
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-400">
              Pick your coach type (`SL`, `3A`, `3E`, `2A`, `1A`, `CC`...) and `LHB` / `ICF` rake to preview the cabin and walk from the shortest entry door in 3D.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setViewMode(viewMode === '3D' ? '2D' : '3D')}
            className="self-start sm:self-center inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-xs font-extrabold text-slate-100 cursor-pointer transition shadow"
          >
            <Layers className="w-4 h-4 text-indigo-400" />
            <span>{viewMode === '3D' ? '3D Coach (Switch 2D)' : '2D Blueprint (Switch 3D)'}</span>
          </button>
        </div>

        {/* Step 1: Coach Type Picker */}
        <div className="space-y-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            1. Select Coach Class
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {COACH_PRESETS.map((p) => {
              const active = p.key === selectedPresetKey;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => handleSelectPreset(p)}
                  className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'bg-indigo-600/25 border-indigo-400 text-white shadow-md shadow-indigo-950/60'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700 text-slate-300'
                  }`}
                >
                  <div className="text-xs font-black tracking-wide">{p.code}</div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">{p.label}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Rake Type (LHB / ICF) + Seat Input */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
          <div className="md:col-span-4 space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              2. Rake Type
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSelectRake('LHB')}
                className={`flex-1 py-2 px-3 rounded-xl border text-xs font-black uppercase tracking-wider cursor-pointer transition ${
                  effectiveRake === 'LHB'
                    ? isVandeBharat
                      ? 'bg-orange-600 border-orange-400 text-white shadow'
                      : 'bg-red-600 border-red-400 text-white shadow'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {isVandeBharat ? 'Trainset' : 'LHB (Red)'}
              </button>
              <button
                type="button"
                disabled={!preset.supportsIcf}
                onClick={() => handleSelectRake('ICF')}
                className={`flex-1 py-2 px-3 rounded-xl border text-xs font-black uppercase tracking-wider transition ${
                  !preset.supportsIcf
                    ? 'bg-slate-950/40 border-slate-900 text-slate-600 cursor-not-allowed'
                    : effectiveRake === 'ICF'
                    ? 'bg-blue-600 border-blue-400 text-white shadow cursor-pointer'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white cursor-pointer'
                }`}
              >
                ICF (Blue)
              </button>
            </div>
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              Coach Variant
            </div>
            <select
              value={variantIdx}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setVariantIdx(idx);
                setSelectedSeat(null);
              }}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-bold text-slate-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
            >
              {variantOptions.map((opt, idx) => (
                <option key={idx} value={idx} className="bg-slate-950 text-slate-100">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleFindSubmit} className="md:col-span-4 space-y-1.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              3. Your Seat / Berth # (1–{capacity})
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  min={1}
                  max={capacity}
                  value={seatInput}
                  onChange={(e) => {
                    setSeatInput(e.target.value);
                    const n = parseInt(e.target.value, 10);
                    if (Number.isFinite(n) && n >= 1 && n <= capacity) {
                      setSelectedSeat(n);
                    }
                  }}
                  placeholder={`Enter 1-${capacity}`}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-xs font-bold text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wide cursor-pointer transition inline-flex items-center gap-1 shrink-0 shadow"
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>{viewMode === '3D' ? 'Guide 3D' : 'Locate'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Compact Shortest-Door Summary Strip (3D Exterior lives directly inside WebGL stage below) */}
        {activeLocation && (
          <div className="bg-slate-950/75 border border-emerald-500/35 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-emerald-300 flex items-center gap-1.5">
              <DoorOpen className="w-4 h-4" />
              Closest Door: {activeLocation.route.doorLabel} ({activeLocation.route.stepsFromFront + 1} bays from front • {activeLocation.route.stepsFromBack + 1} from back)
            </span>
            <span className="text-[11px] font-bold text-slate-300">
              {preset.code} • {effectiveRake} ({capacity} {isSeating ? 'Seats' : 'Berths'})
            </span>
          </div>
        )}
      </div>

      {/* Interior Interactive 3D / 2D Coach Layout */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-5 shadow-2xl">
        <CoachCabinInterior
          coachLabel={`${preset.code} Coach`}
          classDisplayName={`${preset.label} (${activeVariant.label})`}
          normalizedClass={preset.normalizedClass}
          capacity={capacity}
          isLhb={effectiveRake === 'LHB'}
          isIcf={effectiveRake === 'ICF'}
          isVandeBharat={isVandeBharat}
          viewMode={viewMode}
          onToggleViewMode={() => setViewMode(viewMode === '3D' ? '2D' : '3D')}
          selectedSeat={selectedSeat}
          onSelectSeat={(seat) => {
            setSelectedSeat(seat);
            if (seat !== null) setSeatInput(String(seat));
          }}
          showInlineSeatSearch={false}
          autoWalkNonce={walkNonce}
        />
      </div>
    </div>
  );
}
