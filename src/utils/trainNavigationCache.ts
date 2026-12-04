import type { TrainDelayReport, TrainException } from '../types';

export interface TrainReturnSnapshot {
  trainNumber: string;
  selectedJourneyDate: string;
  train: any;
  route: any;
  liveStatus: any;
  serverLiveStatus: any;
  showLive: boolean;
  delayReport: TrainDelayReport | null;
  dbDisruptionOnDate: TrainException | null;
  isFavorite: boolean;
  favoriteId: number | null;
  hasAlert: boolean;
  alertId: number | null;
  alertMinutes: number;
  scrollY: number;
  pendingReturnRestore: boolean;
}

const snapshotMap = new Map<string, TrainReturnSnapshot>();

/**
 * Stores the current TrainDetails session state right before navigating to Track Full Delay
 * so both the sub-page and the Back return transition avoid any duplicate API calls.
 */
export function saveTrainSnapshotForDelayView(
  snapshot: Omit<TrainReturnSnapshot, 'pendingReturnRestore'>
): void {
  if (!snapshot.trainNumber) return;
  snapshotMap.set(snapshot.trainNumber, {
    ...snapshot,
    pendingReturnRestore: true,
  });
}

export function getTrainSnapshotForDelayView(trainNumber: string): TrainReturnSnapshot | null {
  return snapshotMap.get(trainNumber) ?? null;
}

export function consumeTrainReturnSnapshot(trainNumber: string): TrainReturnSnapshot | null {
  const snap = snapshotMap.get(trainNumber);
  if (!snap || !snap.pendingReturnRestore) {
    return null;
  }
  snap.pendingReturnRestore = false;
  return snap;
}
