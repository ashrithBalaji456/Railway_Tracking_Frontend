export type NormalizedClass =
  | '1A'
  | 'HA'
  | '2A'
  | '3A'
  | '3E'
  | 'SL'
  | '2S'
  | 'CC'
  | 'EC'
  | 'EV'
  | 'EA'
  | 'GEN'
  | 'PC'
  | 'EOG'
  | 'SLRD'
  | 'LOCO'
  | 'OTHER';

export interface CoachItemShape {
  position?: number | null;
  code: string;
  classType?: string | null;
  className?: string | null;
  category?: string | null;
  coachBuildType?: string | null;
  totalBerths?: number | null;
  hasSeats?: boolean | null;
  rakeCompatibility?: string | null;
}

export interface BerthUnit {
  seat: number;
  label: 'LB' | 'MB' | 'UB' | 'SL' | 'SU' | 'SM' | 'W' | 'M' | 'A';
  posText: string;
  sectionTag?: string;
}

export interface BayGroup {
  title: string;
  subtitle?: string;
  kind:
    | 'FULL_8'
    | 'TWO_TIER_6'
    | 'TWO_TIER_4'
    | 'FIRST_CABIN_4'
    | 'FIRST_COUPE_2'
    | 'ECONOMY_EXTRA_3'
    | 'ROW';
  mainLeft?: BerthUnit[];
  mainRight?: BerthUnit[];
  side?: BerthUnit[];
  rowLeft?: BerthUnit[];
  rowRight?: BerthUnit[];
}

export interface DoorRouteInfo {
  shortestDoor: 'FRONT' | 'BACK';
  doorLabel: string;
  stepsFromFront: number; // 0-based count of bays/rows from front door (1-based display = +1)
  stepsFromBack: number;  // 0-based count of bays/rows from back door
  targetIndex: number;
  totalUnits: number;     // total bays or rows
  progressFraction: number; // 0..1 along coach length (Front=0, Back=1)
  summaryText: string;
  unitLabel: string;      // "bay" | "cabin" | "row"
}

export function normalizeCoachClass(coach: CoachItemShape): NormalizedClass {
  const code = (coach.code || '').trim().toUpperCase();
  const cType = (coach.classType || '').trim().toUpperCase();
  const cName = (coach.className || '').trim().toUpperCase();
  const cat = (coach.category || '').trim().toLowerCase();

  if (code === 'ENG' || code === 'LOCO' || code === 'DTC' || cType === 'LOCO' || cat === 'loco') return 'LOCO';
  if (code === 'PC' || cType === 'PC' || cName.includes('PANTRY')) return 'PC';
  if (code === 'EOG' || code === 'LPR' || code === 'LWLRRM' || code === 'WLRRM' || cType === 'EOG') return 'EOG';
  if (
    code === 'SLR' ||
    code === 'SLRD' ||
    code === 'LSLRD' ||
    code === 'DL1' ||
    code === 'DL2' ||
    code === 'VP' ||
    cType === 'SLRD' ||
    cType === 'SLR'
  ) {
    return 'SLRD';
  }
  if (
    code.startsWith('GEN') ||
    code.startsWith('GS') ||
    code === 'UR' ||
    code === 'DE' ||
    cType === 'GN' ||
    cType === 'GEN' ||
    cType === 'GS'
  ) {
    return 'GEN';
  }

  if (code.startsWith('HA') || cType === 'HA') return 'HA';
  if (code.startsWith('EV') || code.startsWith('V') || cType === 'EV' || cName.includes('VISTADOME')) return 'EV';
  if (code.startsWith('EA') || cType === 'EA' || cName.includes('ANUBHUTI')) return 'EA';
  if (code.startsWith('EC') || cType === 'EC' || (code.startsWith('E') && !code.startsWith('EOG') && !code.startsWith('ENG'))) {
    return 'EC';
  }
  if (code.startsWith('H') || cType === '1A' || cName.includes('FIRST AC')) return '1A';
  if (code.startsWith('A') || cType === '2A' || cName.includes('2 TIER')) return '2A';
  if (code.startsWith('M') || cType === '3E' || cName.includes('ECONOMY')) return '3E';
  if (code.startsWith('G') && /^G\d+$/.test(code)) return '3A';
  if (code.startsWith('B') || cType === '3A' || cName.includes('3 TIER')) return '3A';
  if (code.startsWith('S') || cType === 'SL' || cName.includes('SLEEPER')) return 'SL';
  if (code.startsWith('C') || cType === 'CC' || cName.includes('CHAIR CAR')) return 'CC';
  if (code.startsWith('D') || cType === '2S' || cName.includes('SECOND SITTING')) return '2S';

  return 'OTHER';
}

export function getEffectiveCapacity(
  cls: NormalizedClass,
  isLhb: boolean,
  isVandeBharat: boolean,
  isGaribRath: boolean,
  coach?: CoachItemShape | null,
  coachIndex = 2,
  totalCoachesCount = 20
): number {
  const upstream = coach?.totalBerths;
  if (upstream && upstream > 0) {
    return upstream;
  }
  switch (cls) {
    case '1A':
      return isLhb ? 24 : 18;
    case 'HA':
      return 30;
    case '2A':
      return isLhb ? 52 : 46;
    case '3A':
      return isLhb ? 72 : 64;
    case '3E':
      return 80;
    case 'SL':
      return isLhb ? 80 : 72;
    case '2S':
      return 108;
    case 'CC':
      if (isGaribRath) return 102;
      if (isVandeBharat) {
        const isEndCar = coachIndex <= 1 || coachIndex >= totalCoachesCount - 2;
        return isEndCar ? 44 : 78;
      }
      return isLhb ? 78 : 73;
    case 'EC':
      if (isVandeBharat) return 52;
      return isLhb ? 56 : 46;
    case 'EV':
      return 44;
    case 'EA':
      return 56;
    default:
      return 0;
  }
}

export function buildSleepingBays(cls: NormalizedClass, capacity: number): BayGroup[] {
  const bays: BayGroup[] = [];

  if (cls === '1A') {
    const numCabins = capacity >= 26 ? 5 : capacity >= 24 ? 4 : 3;
    const remaining = Math.max(0, capacity - numCabins * 4);
    const numCoupes = Math.max(0, Math.floor(remaining / 2));
    let seat = 1;
    let roomLetter = 65;
    for (let i = 0; i < numCabins; i++) {
      const code = String.fromCharCode(roomLetter++);
      bays.push({
        title: `Cabin ${code} (4 Berths)`,
        subtitle: 'Private Lockable Cabin',
        kind: 'FIRST_CABIN_4',
        mainLeft: [
          { seat: seat++, label: 'LB', posText: 'Lower Berth' },
          { seat: seat++, label: 'UB', posText: 'Upper Berth' },
        ],
        mainRight: [
          { seat: seat++, label: 'LB', posText: 'Lower Berth' },
          { seat: seat++, label: 'UB', posText: 'Upper Berth' },
        ],
      });
    }
    for (let i = 0; i < numCoupes; i++) {
      const code = String.fromCharCode(roomLetter++);
      bays.push({
        title: `Coupe ${code} (2 Berths)`,
        subtitle: 'Private 2-Berth Coupe',
        kind: 'FIRST_COUPE_2',
        mainLeft: [
          { seat: seat++, label: 'LB', posText: 'Lower Berth' },
          { seat: seat++, label: 'UB', posText: 'Upper Berth' },
        ],
      });
    }
    return bays;
  }

  if (cls === 'HA') {
    let seat = 1;
    bays.push({
      title: 'Cabin A • 1A Section',
      subtitle: 'First AC Lockable Cabin (Berths 1–4)',
      kind: 'FIRST_CABIN_4',
      mainLeft: [
        { seat: seat++, label: 'LB', posText: '1A Lower Berth', sectionTag: '1A' },
        { seat: seat++, label: 'UB', posText: '1A Upper Berth', sectionTag: '1A' },
      ],
      mainRight: [
        { seat: seat++, label: 'LB', posText: '1A Lower Berth', sectionTag: '1A' },
        { seat: seat++, label: 'UB', posText: '1A Upper Berth', sectionTag: '1A' },
      ],
    });
    bays.push({
      title: 'Cabin B • 1A Section',
      subtitle: 'First AC Lockable Cabin (Berths 5–8)',
      kind: 'FIRST_CABIN_4',
      mainLeft: [
        { seat: seat++, label: 'LB', posText: '1A Lower Berth', sectionTag: '1A' },
        { seat: seat++, label: 'UB', posText: '1A Upper Berth', sectionTag: '1A' },
      ],
      mainRight: [
        { seat: seat++, label: 'LB', posText: '1A Lower Berth', sectionTag: '1A' },
        { seat: seat++, label: 'UB', posText: '1A Upper Berth', sectionTag: '1A' },
      ],
    });
    bays.push({
      title: 'Coupe C • 1A Section',
      subtitle: 'First AC Coupe (Berths 9–10)',
      kind: 'FIRST_COUPE_2',
      mainLeft: [
        { seat: seat++, label: 'LB', posText: '1A Lower Berth', sectionTag: '1A' },
        { seat: seat++, label: 'UB', posText: '1A Upper Berth', sectionTag: '1A' },
      ],
    });
    for (let b = 0; b < 3; b++) {
      bays.push({
        title: `2A Bay ${b + 1}`,
        subtitle: 'AC 2-Tier Section',
        kind: 'TWO_TIER_6',
        mainLeft: [
          { seat: seat++, label: 'LB', posText: '2A Lower Berth', sectionTag: '2A' },
          { seat: seat++, label: 'UB', posText: '2A Upper Berth', sectionTag: '2A' },
        ],
        mainRight: [
          { seat: seat++, label: 'LB', posText: '2A Lower Berth', sectionTag: '2A' },
          { seat: seat++, label: 'UB', posText: '2A Upper Berth', sectionTag: '2A' },
        ],
        side: [
          { seat: seat++, label: 'SL', posText: '2A Side Lower', sectionTag: '2A' },
          { seat: seat++, label: 'SU', posText: '2A Side Upper', sectionTag: '2A' },
        ],
      });
    }
    bays.push({
      title: '2A End Side Bay',
      subtitle: 'AC 2-Tier End (Berths 29–30)',
      kind: 'TWO_TIER_4',
      side: [
        { seat: seat++, label: 'SL', posText: '2A Side Lower', sectionTag: '2A' },
        { seat: seat++, label: 'SU', posText: '2A Side Upper', sectionTag: '2A' },
      ],
    });
    return bays;
  }

  if (cls === '2A') {
    const fullBays = Math.floor((capacity - 4) / 6);
    let seat = 1;
    for (let b = 0; b < fullBays; b++) {
      bays.push({
        title: `Bay ${b + 1}`,
        kind: 'TWO_TIER_6',
        mainLeft: [
          { seat: seat++, label: 'LB', posText: 'Lower Berth' },
          { seat: seat++, label: 'UB', posText: 'Upper Berth' },
        ],
        mainRight: [
          { seat: seat++, label: 'LB', posText: 'Lower Berth' },
          { seat: seat++, label: 'UB', posText: 'Upper Berth' },
        ],
        side: [
          { seat: seat++, label: 'SL', posText: 'Side Lower' },
          { seat: seat++, label: 'SU', posText: 'Side Upper' },
        ],
      });
    }
    const rem = capacity - seat + 1;
    if (rem >= 6) {
      bays.push({
        title: `Bay ${fullBays + 1}`,
        kind: 'TWO_TIER_6',
        mainLeft: [
          { seat: seat++, label: 'LB', posText: 'Lower Berth' },
          { seat: seat++, label: 'UB', posText: 'Upper Berth' },
        ],
        mainRight: [
          { seat: seat++, label: 'LB', posText: 'Lower Berth' },
          { seat: seat++, label: 'UB', posText: 'Upper Berth' },
        ],
        side: [
          { seat: seat++, label: 'SL', posText: 'Side Lower' },
          { seat: seat++, label: 'SU', posText: 'Side Upper' },
        ],
      });
    } else if (rem > 0) {
      const sideEnd: BerthUnit[] = [];
      const mainEnd: BerthUnit[] = [];
      if (rem >= 2) {
        mainEnd.push({ seat: seat++, label: 'LB', posText: 'Lower Berth' });
        mainEnd.push({ seat: seat++, label: 'UB', posText: 'Upper Berth' });
      }
      if (rem >= 4) {
        sideEnd.push({ seat: seat++, label: 'SL', posText: 'Side Lower' });
        sideEnd.push({ seat: seat++, label: 'SU', posText: 'Side Upper' });
      }
      bays.push({
        title: `End Bay ${fullBays + 1} (${rem} Berths)`,
        kind: 'TWO_TIER_4',
        mainLeft: mainEnd,
        side: sideEnd,
      });
    }
    return bays;
  }

  const fullBays = Math.floor(capacity / 8);
  let seat = 1;
  for (let b = 0; b < fullBays; b++) {
    bays.push({
      title: `Bay ${b + 1}`,
      kind: 'FULL_8',
      mainLeft: [
        { seat: seat++, label: 'LB', posText: 'Lower Berth' },
        { seat: seat++, label: 'MB', posText: 'Middle Berth' },
        { seat: seat++, label: 'UB', posText: 'Upper Berth' },
      ],
      mainRight: [
        { seat: seat++, label: 'LB', posText: 'Lower Berth' },
        { seat: seat++, label: 'MB', posText: 'Middle Berth' },
        { seat: seat++, label: 'UB', posText: 'Upper Berth' },
      ],
      side: [
        { seat: seat++, label: 'SL', posText: 'Side Lower' },
        { seat: seat++, label: 'SU', posText: 'Side Upper' },
      ],
    });
  }
  const leftover = capacity - fullBays * 8;
  if (leftover >= 3) {
    bays.push({
      title: `End Bay ${fullBays + 1} (3E Extra)`,
      subtitle: 'Early-batch 83-berth 3E end bay',
      kind: 'ECONOMY_EXTRA_3',
      mainLeft: [
        { seat: seat++, label: 'LB', posText: 'Lower Berth' },
        { seat: seat++, label: 'MB', posText: 'Middle Berth' },
        { seat: seat++, label: 'UB', posText: 'Upper Berth' },
      ],
    });
  }
  return bays;
}

export function buildSeatingRows(
  cls: NormalizedClass,
  capacity: number,
  isVandeBharat: boolean
): BayGroup[] {
  const rows: BayGroup[] = [];
  let seat = 1;

  if (cls === '2S') {
    const totalRows = Math.ceil(capacity / 6);
    for (let r = 0; r < totalRows; r++) {
      const left: BerthUnit[] = ([
        { seat: seat++, label: 'W', posText: 'Window Seat' },
        { seat: seat++, label: 'M', posText: 'Middle Seat' },
        { seat: seat++, label: 'A', posText: 'Aisle Seat' },
      ] as BerthUnit[]).filter((u) => u.seat <= capacity);
      const right: BerthUnit[] = ([
        { seat: seat++, label: 'A', posText: 'Aisle Seat' },
        { seat: seat++, label: 'M', posText: 'Middle Seat' },
        { seat: seat++, label: 'W', posText: 'Window Seat' },
      ] as BerthUnit[]).filter((u) => u.seat <= capacity);
      rows.push({ title: `Row ${r + 1}`, kind: 'ROW', rowLeft: left, rowRight: right });
    }
    return rows;
  }

  if (cls === 'EC' || cls === 'EV' || cls === 'EA') {
    const totalRows = Math.ceil(capacity / 4);
    for (let r = 0; r < totalRows; r++) {
      const left: BerthUnit[] = ([
        { seat: seat++, label: 'W', posText: 'Window Seat' },
        { seat: seat++, label: 'A', posText: 'Aisle Seat' },
      ] as BerthUnit[]).filter((u) => u.seat <= capacity);
      const right: BerthUnit[] = ([
        { seat: seat++, label: 'A', posText: 'Aisle Seat' },
        { seat: seat++, label: 'W', posText: 'Window Seat' },
      ] as BerthUnit[]).filter((u) => u.seat <= capacity);
      rows.push({ title: `Row ${r + 1}`, kind: 'ROW', rowLeft: left, rowRight: right });
    }
    return rows;
  }

  if (isVandeBharat && capacity === 44) {
    const rowPattern: Array<[number, number]> = [
      [2, 2], [2, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [3, 2], [2, 1],
    ];
    rowPattern.forEach(([lCount, rCount], rIdx) => {
      const left: BerthUnit[] = [];
      for (let i = 0; i < lCount && seat <= capacity; i++) {
        const lbl = i === 0 ? 'W' : i === lCount - 1 ? 'A' : 'M';
        left.push({
          seat: seat++,
          label: lbl,
          posText: lbl === 'W' ? 'Window Seat' : lbl === 'M' ? 'Middle Seat' : 'Aisle Seat',
        });
      }
      const right: BerthUnit[] = [];
      for (let i = 0; i < rCount && seat <= capacity; i++) {
        const lbl = i === 0 ? 'A' : 'W';
        right.push({
          seat: seat++,
          label: lbl,
          posText: lbl === 'W' ? 'Window Seat' : 'Aisle Seat',
        });
      }
      rows.push({ title: `Row ${rIdx + 1}`, kind: 'ROW', rowLeft: left, rowRight: right });
    });
    return rows;
  }

  const isSixPerRow = capacity >= 100;
  const perRow = isSixPerRow ? 6 : 5;
  const totalRows = Math.ceil(capacity / perRow);
  for (let r = 0; r < totalRows; r++) {
    const rem = capacity - seat + 1;
    const isEndDoor = !isSixPerRow && (r === 0 || rem <= 3);
    const leftCount = isSixPerRow ? 3 : (isEndDoor && rem <= 3 ? Math.min(2, rem) : 3);
    const rightCount = Math.max(0, Math.min(isSixPerRow ? 3 : 2, capacity - seat + 1 - leftCount));

    const left: BerthUnit[] = [];
    for (let i = 0; i < leftCount && seat <= capacity; i++) {
      const lbl = i === 0 ? 'W' : i === leftCount - 1 ? 'A' : 'M';
      left.push({
        seat: seat++,
        label: lbl,
        posText: lbl === 'W' ? 'Window Seat' : lbl === 'M' ? 'Middle Seat' : 'Aisle Seat',
      });
    }
    const right: BerthUnit[] = [];
    for (let i = 0; i < rightCount && seat <= capacity; i++) {
      const lbl = rightCount === 3 ? (i === 0 ? 'A' : i === 1 ? 'M' : 'W') : (i === 0 ? 'A' : 'W');
      right.push({
        seat: seat++,
        label: lbl,
        posText: lbl === 'W' ? 'Window Seat' : lbl === 'M' ? 'Middle Seat' : 'Aisle Seat',
      });
    }
    rows.push({ title: `Row ${r + 1}`, kind: 'ROW', rowLeft: left, rowRight: right });
  }
  return rows;
}

export function findSeatLocation(
  seatNum: number | null,
  containers: BayGroup[],
  isSeating: boolean
): { unit: BerthUnit; containerTitle: string; route: DoorRouteInfo } | null {
  if (seatNum === null || containers.length === 0) return null;
  for (let idx = 0; idx < containers.length; idx++) {
    const c = containers[idx];
    const all = [
      ...(c.mainLeft || []),
      ...(c.mainRight || []),
      ...(c.side || []),
      ...(c.rowLeft || []),
      ...(c.rowRight || []),
    ];
    const match = all.find((u) => u.seat === seatNum);
    if (match) {
      const route = computeShortestDoorRoute(containers.length, idx, isSeating, c.title, match);
      return { unit: match, containerTitle: c.title, route };
    }
  }
  return null;
}

export function computeShortestDoorRoute(
  totalUnits: number,
  targetIndex: number,
  isSeating: boolean,
  containerTitle: string,
  unit: BerthUnit
): DoorRouteInfo {
  const safeTotal = Math.max(1, totalUnits);
  const stepsFromFront = targetIndex;
  const stepsFromBack = Math.max(0, safeTotal - 1 - targetIndex);
  const shortestDoor: 'FRONT' | 'BACK' = stepsFromFront <= stepsFromBack ? 'FRONT' : 'BACK';
  const unitLabel = isSeating ? 'row' : containerTitle.toLowerCase().includes('cabin') || containerTitle.toLowerCase().includes('coupe') ? 'cabin' : 'bay';
  const count = shortestDoor === 'FRONT' ? stepsFromFront + 1 : stepsFromBack + 1;
  const doorLabel = shortestDoor === 'FRONT' ? 'Front Entry Door' : 'Back Entry Door';
  const dirVerb = shortestDoor === 'FRONT' ? 'forward into coach' : 'inward from back end';
  const progressFraction = safeTotal === 1 ? 0.5 : targetIndex / (safeTotal - 1);

  return {
    shortestDoor,
    doorLabel,
    stepsFromFront,
    stepsFromBack,
    targetIndex,
    totalUnits: safeTotal,
    progressFraction,
    unitLabel,
    summaryText: `Board from ${doorLabel} → Walk ${count} ${unitLabel}${count > 1 ? 's' : ''} ${dirVerb} → ${containerTitle} → ${unit.posText} (#${unit.seat})`,
  };
}
