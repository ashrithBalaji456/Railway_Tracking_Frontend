import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  AlertTriangle, 
  XCircle, 
  RefreshCw, 
  GitFork, 
  Clock, 
  Search, 
  ArrowRight, 
  Train as TrainIcon, 
  CheckCircle2,
  Calendar,
  Mail
} from 'lucide-react';
import {
  getDisruptions,
  getDisruptionsSummary,
  getDisruptionDates,
  getTrainsBetween,
  getCachedDisruptionsSnapshot,
  getCachedDisruptionsSummarySnapshot,
} from '../services/api';
import type { TrainException, TrainExceptionSummary, TrainBetweenStations } from '../types';
import DisruptionAlertModal from '../components/DisruptionAlertModal';
import { formatCleanDisruptionMessage } from '../utils/liveStatusUtils';
import CurvedSelect from '../components/CurvedSelect';
import { formatClock12hWithDelay, formatDelayInHours, formatDurationInHours } from '../utils/liveStatusUtils';
import { useModalBackGesture } from '../utils/modalBackGesture';

export default function DisruptionsPage() {
  const navigate = useNavigate();
  const cachedListInit = getCachedDisruptionsSnapshot('ALL');
  const cachedSummaryInit = getCachedDisruptionsSummarySnapshot();

  const [exceptions, setExceptions] = useState<TrainException[]>(() => cachedListInit?.data?.data || []);
  const [summary, setSummary] = useState<TrainExceptionSummary | null>(() => cachedSummaryInit?.data?.data || null);
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(() => !cachedListInit);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [archivedDates, setArchivedDates] = useState<string[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => cachedListInit?.fetchedAt || null);
  const [error, setError] = useState<string>('');

  // Modal for Alternative Trains
  const [altModalOpen, setAltModalOpen] = useState<boolean>(false);
  useModalBackGesture(altModalOpen, () => setAltModalOpen(false));
  const [altLoading, setAltLoading] = useState<boolean>(false);
  const [altError, setAltError] = useState<string>('');
  const [altTrains, setAltTrains] = useState<TrainBetweenStations[]>([]);
  const [activeException, setActiveException] = useState<TrainException | null>(null);

  // Modal for Disruption Email Alert
  const [alertModalOpen, setAlertModalOpen] = useState<boolean>(false);
  const [alertException, setAlertException] = useState<TrainException | null>(null);

  const getIstDateString = (offsetDays = 0) => {
    const d = new Date(Date.now() + offsetDays * 86400000);
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  };

  const formatRakeStartInfo = (rawStartDate?: string | null) => {
    if (!rawStartDate || typeof rawStartDate !== 'string') return null;
    const clean = rawStartDate.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;

    const todayStr = getIstDateString(0);
    const yesterdayStr = getIstDateString(-1);
    const tomorrowStr = getIstDateString(1);

    const parsed = new Date(`${clean}T00:00:00+05:30`);
    const shortDate = isNaN(parsed.getTime())
      ? clean
      : parsed.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' });

    if (clean === todayStr) {
      return {
        label: `Train started Today (${shortDate})`,
        isMultiDay: false,
        tone: 'today' as const,
      };
    }
    if (clean === yesterdayStr) {
      return {
        label: `Train started Yesterday (${shortDate})`,
        isMultiDay: true,
        tone: 'past' as const,
      };
    }
    if (clean === tomorrowStr) {
      return {
        label: `Starts Tomorrow (${shortDate})`,
        isMultiDay: true,
        tone: 'future' as const,
      };
    }

    const todayMidnight = new Date(`${todayStr}T00:00:00+05:30`).getTime();
    const startMidnight = parsed.getTime();
    const diffDays = Math.round((todayMidnight - startMidnight) / 86400000);

    if (diffDays > 1) {
      return {
        label: `Train started ${shortDate} (${diffDays} days ago)`,
        isMultiDay: true,
        tone: 'past' as const,
      };
    }
    return {
      label: `Train starts ${shortDate}`,
      isMultiDay: true,
      tone: 'future' as const,
    };
  };

  const handleOpenAlertModal = (ex: TrainException) => {
    setAlertException(ex);
    setAlertModalOpen(true);
  };

  useEffect(() => {
    const cachedList = getCachedDisruptionsSnapshot('ALL');
    const cachedSummary = getCachedDisruptionsSummarySnapshot();
    if (!cachedSummary) {
      fetchSummary(false);
    }
    if (!cachedList) {
      fetchExceptions(false);
    }
    getDisruptionDates()
      .then((res: any) => {
        if (Array.isArray(res?.data)) setArchivedDates(res.data);
      })
      .catch(() => {});
  }, []);

  const fetchSummary = async (forceRefresh = false) => {
    try {
      const res: any = await getDisruptionsSummary(forceRefresh);
      if (res && res.data) {
        setSummary(res.data);
      }
    } catch (err: any) {
      console.warn('Could not fetch disruptions summary:', err);
    }
  };

  const fetchExceptions = async (forceRefresh = false, dateOverride?: string) => {
    const targetDate = dateOverride !== undefined ? dateOverride : selectedDate;
    if (forceRefresh || exceptions.length === 0 || Boolean(dateOverride !== undefined)) {
      setLoading(true);
    }
    setError('');
    try {
      const res: any = await getDisruptions('ALL', forceRefresh, targetDate || undefined);
      const list = res?.data || [];
      setExceptions(list);
      const snap = getCachedDisruptionsSnapshot('ALL');
      setLastSyncedAt(snap?.fetchedAt || Date.now());
    } catch (err: any) {
      setError(err?.message || 'Failed to load train disruptions. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleFindAlternatives = async (exception: TrainException) => {
    setActiveException(exception);
    setAltModalOpen(true);
    setAltLoading(true);
    setAltError('');
    setAltTrains([]);

    const fromStation = exception.sourceStationCode || (exception.stationsAffected && exception.stationsAffected[0]) || '';
    const toStation = exception.destinationStationCode || (exception.stationsAffected && exception.stationsAffected[exception.stationsAffected.length - 1]) || '';

    if (!fromStation || !toStation || fromStation === '-' || toStation === '-') {
      setAltLoading(false);
      setAltError('Origin or destination station is not specified for this disrupted train.');
      return;
    }

    try {
      const res: any = await getTrainsBetween(fromStation, toStation);
      const list = res?.data || [];
      setAltTrains(list);
      if (list.length === 0) {
        setAltError(`No direct alternative trains found between ${fromStation} and ${toStation}.`);
      }
    } catch (err: any) {
      setAltError(err?.message || 'Could not fetch alternative trains at this time.');
    } finally {
      setAltLoading(false);
    }
  };

  const getExceptionClassification = (item: TrainException) => {
    const detailsText = (item.exceptions || [])
      .map((d) => `${d.type || ''} ${d.message || ''}`)
      .join(' ');
    const full = `${item.primaryType || ''} ${item.status || ''} ${item.type || ''} ${detailsText} ${item.message || ''} ${item.description || ''}`.toUpperCase();
    const isShortOriginated = full.includes('SHORT ORIGINAT') || full.includes('SHORT-ORIGINAT') || full.includes('PARTIAL_SOURCE') || full.includes('PARTIAL SOURCE');
    const isShortTerminated = full.includes('SHORT TERMINAT') || full.includes('SHORT-TERMINAT') || full.includes('PARTIAL_DESTINATION') || full.includes('PARTIAL DESTINATION');
    const isPartial = full.includes('PARTIAL') || isShortOriginated || isShortTerminated || full.includes('TRUNCATED');
    const isCancelled = !isPartial && full.includes('CANCEL');
    const isDiverted = full.includes('DIVERT');
    const isRescheduled = full.includes('RESCHED');
    return {
      isPartial,
      isShortOriginated,
      isShortTerminated,
      isCancelled,
      isDiverted,
      isRescheduled,
    };
  };

  // Derive counts directly from the active list so KPI cards always match both the displayed trains
  // and Today vs explicit today-date selection (only fall back to summary if list is empty).
  const useSummaryFallback = exceptions.length === 0 && !loading && !selectedDate && Boolean(summary);
  const partiallyCancelledCount = useSummaryFallback && summary?.partiallyCancelled != null
    ? summary.partiallyCancelled
    : exceptions.filter((e) => getExceptionClassification(e).isPartial).length;

  const cancelledCount = useSummaryFallback && summary?.cancelled != null
    ? summary.cancelled
    : exceptions.filter((e) => getExceptionClassification(e).isCancelled).length;

  const divertedCount = useSummaryFallback && summary?.diverted != null
    ? summary.diverted
    : exceptions.filter((e) => getExceptionClassification(e).isDiverted).length;

  const rescheduledCount = useSummaryFallback && summary?.rescheduled != null
    ? summary.rescheduled
    : exceptions.filter((e) => getExceptionClassification(e).isRescheduled).length;

  const totalCount = useSummaryFallback && summary?.total != null && summary.total > 0
    ? summary.total
    : exceptions.length;

  const filteredExceptions = exceptions.filter((item) => {
    // 1. Tab / Category Filter (handled instantaneously in-memory)
    if (selectedType !== 'ALL') {
      const cls = getExceptionClassification(item);
      if (selectedType === 'PARTIALLY_CANCELLED' && !cls.isPartial) return false;
      if (selectedType === 'CANCELLED' && !cls.isCancelled) return false;
      if (selectedType === 'DIVERTED' && !cls.isDiverted) return false;
      if (selectedType === 'RESCHEDULED' && !cls.isRescheduled) return false;
    }

    // 2. Search Query Filter
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.trainNumber?.toLowerCase().includes(q) ||
      item.trainName?.toLowerCase().includes(q) ||
      item.sourceStationName?.toLowerCase().includes(q) ||
      item.sourceStationCode?.toLowerCase().includes(q) ||
      item.destinationStationName?.toLowerCase().includes(q) ||
      item.destinationStationCode?.toLowerCase().includes(q) ||
      item.message?.toLowerCase().includes(q) ||
      item.description?.toLowerCase().includes(q)
    );
  });

  const toCleanTitleCase = (str: string) =>
    str
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase())
      .replace(/\bJct\b/g, 'Jn')
      .replace(/\bCsmt\b/g, 'CSMT')
      .replace(/\bNdls\b/g, 'NDLS')
      .trim();

  const formatStationTokensInText = (text: string) =>
    text.replace(/([A-Za-z][A-Za-z\s.&'-]*?)\s*\(([A-Z0-9]{1,6})\)/gi, (_, name, code) => {
      return `${toCleanTitleCase(name)} (${String(code).toUpperCase()})`;
    });

  const parseStationChip = (raw: string) => {
    const trimmed = raw.trim().replace(/[.,;]+$/, '');
    const m = trimmed.match(/^(.*?)\s*\(([A-Z0-9]{1,6})\)$/i);
    if (m) {
      return { name: toCleanTitleCase(m[1]), code: m[2].toUpperCase() };
    }
    return { name: toCleanTitleCase(trimmed), code: '' };
  };

  const formatDisruptionAdvisory = (rawMessage: string, rawType?: string) => {
    const cleaned = rawMessage
      .replace(/^\s*notice\s*:\s*/i, '')
      .replace(/\[|\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    const typeUpper = `${rawType || ''} ${cleaned}`.toUpperCase();
    const isPartial = typeUpper.includes('PARTIAL') || typeUpper.includes('SHORT');
    const isCancel = !isPartial && typeUpper.includes('CANCEL');
    const isDivert = typeUpper.includes('DIVERT');
    const isResched = typeUpper.includes('RESCHED');

    const tentative = /\(?\btentative\b\)?/i.test(cleaned);
    let bodyText = cleaned.replace(/\(?\btentative\b\)?/gi, '').replace(/\s+/g, ' ').trim();

    // Extract delay duration like (00:30 hrs. late) or (45 mins late)
    let delayChip: string | null = null;
    const hrsLateMatch = bodyText.match(/\(?\s*(\d{1,2}):(\d{2})\s*hrs?\.?\s*late\s*\)?/i);
    if (hrsLateMatch) {
      const totalMins = parseInt(hrsLateMatch[1], 10) * 60 + parseInt(hrsLateMatch[2], 10);
      if (totalMins > 0) {
        delayChip = `${formatDelayInHours(totalMins, { includeSign: true })} Late`;
      }
      bodyText = bodyText.replace(hrsLateMatch[0], '').trim();
    } else {
      const minsLateMatch = bodyText.match(/\(?\s*(\d+)\s*min(?:s|utes?)?\s*late\s*\)?/i);
      if (minsLateMatch) {
        const parsedM = parseInt(minsLateMatch[1], 10);
        delayChip = `${formatDelayInHours(parsedM, { includeSign: true })} Late`;
        bodyText = bodyText.replace(minsLateMatch[0], '').trim();
      }
    }

    // Parse "between: A to/and/- B" or "from: A to/and/- B"
    let fromChip: { name: string; code: string } | null = null;
    let toChip: { name: string; code: string } | null = null;
    const spanMatch = bodyText.match(/(?:between|from)\s*:?\s*([^(|;]+?(?:\([A-Z0-9]{1,6}\))?)\s+(?:to|-|and)\s+([^(|;]+?(?:\([A-Z0-9]{1,6}\))?)(?:\s+via\s+|\s*$|\.|,|\]|\|)/i);
    if (spanMatch) {
      fromChip = parseStationChip(spanMatch[1]);
      toChip = parseStationChip(spanMatch[2]);
    }

    // Extract inline "Skipped: A, B, C" text if provided directly inside advisory message
    const inlineSkipped: string[] = [];
    const skippedInlineMatch = bodyText.match(/\bskipped\s*:\s*([^|.\]]+)/i);
    if (skippedInlineMatch) {
      skippedInlineMatch[1]
        .split(',')
        .map((s) => formatStationTokensInText(s.trim()))
        .filter(Boolean)
        .forEach((s) => inlineSkipped.push(s));
      bodyText = bodyText.replace(skippedInlineMatch[0], '').trim();
    }

    // Clean noisy phrasing for rescheduled/diverted messages
    bodyText = bodyText
      .replace(/^train is rescheduled,?\s*now it will start from train source:\s*/i, 'Starts from ')
      .replace(/^train is rescheduled,?\s*/i, '')
      .replace(/^train is diverted\s*(?:between\s*:?)?\s*/i, 'Diverted between ')
      .replace(/\(\s*\)/g, '')
      .replace(/\s+,/g, ',')
      .replace(/[,;:\s]+$/, '')
      .trim();

    bodyText = formatStationTokensInText(bodyText);
    if (fromChip && toChip && isDivert && !/via\s+/i.test(bodyText) && !bodyText) {
      bodyText = `Train runs on a changed route between ${fromChip.name} and ${toChip.name}.`;
    } else if (bodyText.length > 0) {
      bodyText = bodyText.charAt(0).toUpperCase() + bodyText.slice(1);
    }

    const kind: 'CANCELLED' | 'PARTIAL' | 'DIVERTED' | 'RESCHEDULED' | 'OTHER' = isCancel
      ? 'CANCELLED'
      : isPartial
        ? 'PARTIAL'
        : isDivert
          ? 'DIVERTED'
          : isResched
            ? 'RESCHEDULED'
            : 'OTHER';

    const titleMap = {
      CANCELLED: 'Train is Cancelled',
      PARTIAL: 'Part of Route Cancelled',
      DIVERTED: 'Train Route Changed',
      RESCHEDULED: 'Departure Time Changed',
      OTHER: 'Train Notice',
    };

    return {
      kind,
      title: titleMap[kind],
      bodyText,
      fromChip,
      toChip,
      delayChip,
      tentative,
      inlineSkipped,
    };
  };

  const getBadge = (ex: TrainException) => {
    const cls = getExceptionClassification(ex);
    if (cls.isPartial) {
      const label = cls.isShortOriginated && !cls.isShortTerminated
        ? 'Starts Late'
        : cls.isShortTerminated && !cls.isShortOriginated
          ? 'Ends Early'
          : 'Partially Cancelled';
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-orange-500/20 text-orange-300 border border-orange-500/40 shadow-sm shadow-orange-950/40">
          <AlertTriangle className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          <span>{label}</span>
        </span>
      );
    }
    if (cls.isCancelled) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm shadow-rose-950/40">
          <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span>Cancelled</span>
        </span>
      );
    }
    if (cls.isDiverted) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-950/40">
          <GitFork className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Diverted</span>
        </span>
      );
    }
    if (cls.isRescheduled) {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40 shadow-sm shadow-sky-950/40">
          <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Rescheduled</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
        <AlertTriangle className="w-3.5 h-3.5 text-purple-400 shrink-0" />
        <span>{ex.primaryType || ex.status || 'Disrupted'}</span>
      </span>
    );
  };

  const INDIAN_TRAIN_REFERENCE_POOL = [
    '/images/trains/indian-lhb-superfast-wap7.jpg',
    '/images/trains/indian-rajdhani-wap5.jpg',
    '/images/trains/indian-tejas-wap5.jpg',
    '/images/trains/indian-lhb-wag12b-passenger.jpg',
    '/images/trains/indian-lhb-wdp4d-passenger.jpg',
    '/images/trains/indian-lhb-wdg4-passenger.jpg',
    '/images/trains/indian-icf-mail-passenger.jpg',
    '/images/trains/indian-icf-wap1-passenger.jpg',
    '/images/trains/indian-icf-wag7-passenger.jpg',
    '/images/trains/indian-icf-wag9-passenger.jpg',
    '/images/trains/indian-icf-wag5-passenger.jpg',
    '/images/trains/indian-icf-wdm3d-passenger.jpg',
    '/images/trains/indian-icf-wdm1-passenger.jpg',
    '/images/trains/indian-icf-wdm7-passenger.jpg',
    '/images/trains/indian-icf-wdp4b-passenger.jpg',
    '/images/trains/indian-icf-wdg3a-passenger.jpg',
    '/images/trains/indian-icf-wdg4d-passenger.jpg',
    '/images/trains/indian-icf-wds6-passenger.jpg',
  ];

  const hashTrainSeed = (num?: string) => {
    const str = (num || '0').trim();
    let sum = 0;
    for (let i = 0; i < str.length; i++) {
      sum = (sum * 31 + str.charCodeAt(i)) >>> 0;
    }
    return sum;
  };

  const getTrainImageUrl = (name?: string, type?: string, trainNumber?: string) => {
    const text = `${name || ''} ${type || ''}`.toUpperCase();
    const seed = hashTrainSeed(trainNumber || name);

    if (text.includes('AMRIT BHARAT') || text.includes('AMRITBHARAT')) {
      const amrit = [
        '/images/trains/indian-amrit-bharat-express.jpg',
        '/images/trains/indian-amrit-bharat-wap5.jpg',
      ];
      return amrit[seed % amrit.length];
    }
    if (text.includes('VANDE') || /\bVB\b/.test(text) || text.includes('NAMO BHARAT')) {
      const vb = [
        '/images/trains/indian-vande-bharat-orange.jpg',
        '/images/trains/indian-vande-bharat-blue.jpg',
      ];
      return vb[seed % vb.length];
    }
    if (text.includes('JAN SHATABDI') || text.includes('JANSHATABDI')) {
      const janShatabdi = [
        '/images/trains/indian-janshatabdi-wam4.jpg',
        '/images/trains/indian-janshatabdi-wdp4.jpg',
      ];
      return janShatabdi[seed % janShatabdi.length];
    }
    if (text.includes('SHATABDI')) {
      return '/images/trains/indian-shatabdi-wap5.jpg';
    }
    if (text.includes('GARIB RATH') || text.includes('GARIBRATH')) {
      const garibRath = [
        '/images/trains/indian-garib-rath-wap7.jpg',
        '/images/trains/indian-garib-rath-wap7-curve.jpg',
      ];
      return garibRath[seed % garibRath.length];
    }
    if (text.includes('DURONTO')) {
      return '/images/trains/indian-duronto-express.jpg';
    }
    if (text.includes('RAJDHANI')) {
      const rajdhani = [
        '/images/trains/indian-rajdhani-wap5.jpg',
        '/images/trains/indian-lhb-superfast-wap7.jpg',
        '/images/trains/indian-lhb-wdp4d-passenger.jpg',
      ];
      return rajdhani[seed % rajdhani.length];
    }
    if (text.includes('TEJAS') || text.includes('GATIMAAN')) {
      const tejas = [
        '/images/trains/indian-rajdhani-tejas-lhb.jpg',
        '/images/trains/indian-tejas-wap5.jpg',
      ];
      return tejas[seed % tejas.length];
    }
    if (text.includes('HUMSAFAR') || text.includes('ANTYODAYA')) {
      const humsafar = [
        '/images/trains/indian-humsafar-shatabdi-lhb.jpg',
        '/images/trains/indian-humsafar-station-wap7.jpg',
      ];
      return humsafar[seed % humsafar.length];
    }
    if (/\bDEMU\b/.test(text) || /\bDHMU\b/.test(text) || /\bDMU\b/.test(text)) {
      return '/images/trains/indian-demu-local.jpg';
    }
    if (text.includes('MEMU')) {
      return '/images/trains/indian-memu-local.jpg';
    }
    if (/\bEMU\b/.test(text) || text.includes('LOCAL') || text.includes('SUBURBAN') || text.includes('MMTS') || text.includes('MRTS')) {
      const emu = [
        '/images/trains/indian-emu-suburban-chennai.jpg',
        '/images/trains/indian-emu-suburban-mumbai.jpg',
        '/images/trains/indian-memu-local.jpg',
      ];
      return emu[seed % emu.length];
    }
    if (text.includes('SUPERFAST') || /\bSF\b/.test(text) || text.includes('SAMPARK') || text.includes('SWARNA')) {
      const sf = [
        '/images/trains/indian-lhb-superfast-wap7.jpg',
        '/images/trains/indian-rajdhani-wap5.jpg',
        '/images/trains/indian-tejas-wap5.jpg',
        '/images/trains/indian-lhb-wag12b-passenger.jpg',
        '/images/trains/indian-lhb-wdp4d-passenger.jpg',
        '/images/trains/indian-lhb-wdg4-passenger.jpg',
      ];
      return sf[seed % sf.length];
    }
    if (text.includes('EXPRESS') || /\bEXP\b/.test(text) || text.includes('PASSENGER') || text.includes('MAIL') || text.includes('SPECIAL') || /\bSPL\b/.test(text) || text.includes('INTERCITY')) {
      const icfExpress = [
        '/images/trains/indian-icf-mail-passenger.jpg',
        '/images/trains/indian-icf-wap1-passenger.jpg',
        '/images/trains/indian-icf-wag7-passenger.jpg',
        '/images/trains/indian-icf-wag9-passenger.jpg',
        '/images/trains/indian-icf-wag5-passenger.jpg',
        '/images/trains/indian-icf-wdm3d-passenger.jpg',
        '/images/trains/indian-icf-wdm1-passenger.jpg',
        '/images/trains/indian-icf-wdm7-passenger.jpg',
        '/images/trains/indian-icf-wdp4b-passenger.jpg',
        '/images/trains/indian-icf-wdg3a-passenger.jpg',
        '/images/trains/indian-icf-wdg4d-passenger.jpg',
        '/images/trains/indian-icf-wds6-passenger.jpg',
      ];
      return icfExpress[seed % icfExpress.length];
    }
    return INDIAN_TRAIN_REFERENCE_POOL[seed % INDIAN_TRAIN_REFERENCE_POOL.length];
  };

  const renderRunningDaysChips = (runningDays?: string) => {
    const daysMap = [
      { key: 'sun', label: 'Sun' },
      { key: 'mon', label: 'Mon' },
      { key: 'tue', label: 'Tue' },
      { key: 'wed', label: 'Wed' },
      { key: 'thu', label: 'Thu' },
      { key: 'fri', label: 'Fri' },
      { key: 'sat', label: 'Sat' },
    ];
    
    const str = (runningDays || 'Daily').toLowerCase();
    const isDaily = str.includes('daily') || str.includes('all') || str === '1111111' || str === '1,2,3,4,5,6,7';
    
    let activeCount = 7;
    if (!isDaily && runningDays) {
      activeCount = daysMap.filter(d => str.includes(d.key) || str.includes(d.label.toLowerCase())).length;
      if (activeCount === 0) activeCount = 7;
    }

    return (
      <div className="bg-slate-950/50 border border-slate-800/80 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-400 font-semibold flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-indigo-400" />
            Runs {isDaily || activeCount === 7 ? 'Daily' : `${activeCount} days/week`}
          </span>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-bold uppercase tracking-wider">
            {activeCount === 7 ? '7 Days / Week' : `${activeCount} Days`}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {daysMap.map((d, i) => {
            const isActive = isDaily || str.includes(d.key) || str.includes(d.label.toLowerCase()) || activeCount === 7;
            return (
              <span
                key={i}
                className={`py-1 rounded text-center text-[10px] font-bold border transition ${
                  isActive
                    ? 'bg-indigo-600/30 text-indigo-200 border-indigo-500/40 shadow-sm'
                    : 'bg-slate-900/40 text-slate-600 border-slate-800/60'
                }`}
              >
                {d.label}
              </span>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5 w-full px-0 sm:px-2">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shadow-md shadow-rose-950/30">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Train Disruptions & Alerts</h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">Live railway network exceptions, route cancellations, and schedule deviations</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {archivedDates.length > 0 && (
            <CurvedSelect
              value={selectedDate}
              onChange={(nextDate) => {
                setSelectedDate(nextDate);
                fetchExceptions(false, nextDate);
              }}
              icon={<Calendar className="w-3.5 h-3.5 text-rose-400" />}
              ariaLabel="Filter disruptions by archived date"
              options={[
                { value: '', label: 'Today (All Active Now)' },
                ...archivedDates.map((d) => {
                  const todayStr = getIstDateString(0);
                  const yesterdayStr = getIstDateString(-1);
                  const label =
                    d === todayStr
                      ? `${d} (Started Today)`
                      : d === yesterdayStr
                        ? `${d} (Started Yesterday)`
                        : d;
                  return { value: d, label };
                }),
              ]}
            />
          )}
          {lastSyncedAt && !loading && (
            <span className="text-[11px] text-slate-400 bg-slate-900/80 border border-slate-800 px-2.5 py-1.5 rounded-lg">
              Cached •{' '}
              {Math.max(1, Math.round((Date.now() - lastSyncedAt) / 60000)) <= 1
                ? 'Just updated'
                : `${formatDurationInHours(Math.round((Date.now() - lastSyncedAt) / 60000))} ago`}
            </span>
          )}
          <button
            onClick={() => {
              fetchSummary(true);
              fetchExceptions(true, selectedDate);
              getDisruptionDates()
                .then((res: any) => {
                  if (Array.isArray(res?.data)) setArchivedDates(res.data);
                })
                .catch(() => {});
            }}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 shadow-sm transition cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-rose-400' : 'text-slate-400'}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setSelectedType('ALL')}
          className={`text-left bg-slate-900/70 border p-4 rounded-2xl shadow-sm transition cursor-pointer ${
            selectedType === 'ALL' ? 'border-slate-500/80 ring-1 ring-slate-500/40' : 'border-slate-800/90 hover:border-slate-700'
          }`}
        >
          <div className="text-[11px] text-slate-400 uppercase tracking-wider font-bold">Total Disruptions</div>
          <div className="text-2xl sm:text-3xl font-black text-white mt-1">
            {loading ? '...' : totalCount}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSelectedType('CANCELLED')}
          className={`text-left bg-slate-900/70 border p-4 rounded-2xl shadow-sm transition cursor-pointer ${
            selectedType === 'CANCELLED' ? 'border-rose-500/80 ring-1 ring-rose-500/40' : 'border-rose-900/30 hover:border-rose-700/50'
          }`}
        >
          <div className="text-[11px] text-rose-400 uppercase tracking-wider font-bold">Cancelled Trains</div>
          <div className="text-2xl sm:text-3xl font-black text-rose-300 mt-1">
            {loading ? '...' : cancelledCount}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSelectedType('PARTIALLY_CANCELLED')}
          className={`text-left bg-slate-900/70 border p-4 rounded-2xl shadow-sm transition cursor-pointer ${
            selectedType === 'PARTIALLY_CANCELLED' ? 'border-orange-500/80 ring-1 ring-orange-500/40' : 'border-orange-900/35 hover:border-orange-700/50'
          }`}
        >
          <div className="text-[11px] text-orange-400 uppercase tracking-wider font-bold">Partially Cancelled</div>
          <div className="text-2xl sm:text-3xl font-black text-orange-300 mt-1">
            {loading ? '...' : partiallyCancelledCount}
          </div>
          {!loading && (() => {
            const startsLateCount = useSummaryFallback && summary?.partialSource != null
              ? summary.partialSource
              : exceptions.filter((e) => getExceptionClassification(e).isShortOriginated).length;
            const endsEarlyCount = useSummaryFallback && summary?.partialDestination != null
              ? summary.partialDestination
              : exceptions.filter((e) => getExceptionClassification(e).isShortTerminated).length;
            if (startsLateCount === 0 && endsEarlyCount === 0) return null;
            return (
              <div className="text-[10px] text-orange-300/75 font-semibold mt-0.5">
                {startsLateCount} Starts Late • {endsEarlyCount} Ends Early
              </div>
            );
          })()}
        </button>
        <button
          type="button"
          onClick={() => setSelectedType('DIVERTED')}
          className={`text-left bg-slate-900/70 border p-4 rounded-2xl shadow-sm transition cursor-pointer ${
            selectedType === 'DIVERTED' ? 'border-amber-500/80 ring-1 ring-amber-500/40' : 'border-amber-900/30 hover:border-amber-700/50'
          }`}
        >
          <div className="text-[11px] text-amber-400 uppercase tracking-wider font-bold">Diverted Routes</div>
          <div className="text-2xl sm:text-3xl font-black text-amber-300 mt-1">
            {loading ? '...' : divertedCount}
          </div>
        </button>
        <button
          type="button"
          onClick={() => setSelectedType('RESCHEDULED')}
          className={`text-left bg-slate-900/70 border p-4 rounded-2xl shadow-sm transition cursor-pointer col-span-2 sm:col-span-1 ${
            selectedType === 'RESCHEDULED' ? 'border-sky-500/80 ring-1 ring-sky-500/40' : 'border-sky-900/30 hover:border-sky-700/50'
          }`}
        >
          <div className="text-[11px] text-sky-400 uppercase tracking-wider font-bold">Rescheduled</div>
          <div className="text-2xl sm:text-3xl font-black text-sky-300 mt-1">
            {loading ? '...' : rescheduledCount}
          </div>
        </button>
      </div>

      {/* Controls & Search Filter */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        {/* Category Filter Chips */}
        <div className="flex flex-wrap gap-1.5 p-1 bg-slate-900 border border-slate-800 rounded-xl">
          {[
            { id: 'ALL', label: 'All' },
            { id: 'CANCELLED', label: 'Cancelled' },
            { id: 'PARTIALLY_CANCELLED', label: 'Partially Cancelled' },
            { id: 'DIVERTED', label: 'Diverted' },
            { id: 'RESCHEDULED', label: 'Rescheduled' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSelectedType(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                selectedType === tab.id
                  ? (tab.id === 'PARTIALLY_CANCELLED'
                      ? 'bg-orange-600 text-white shadow-md shadow-orange-950/50'
                      : 'bg-rose-600 text-white shadow-md shadow-rose-950/50')
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Live Search Input */}
        <div className="relative min-w-[260px] sm:min-w-[320px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search train name, number, or station..."
            className="w-full pl-10 pr-3.5 py-2.5 bg-slate-900 border border-slate-800 rounded-xl text-xs sm:text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-rose-500 transition"
          />
        </div>
      </div>

      {/* Content Area */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <RefreshCw className="w-9 h-9 text-rose-500 animate-spin mb-3.5" />
          <p className="text-slate-300 font-semibold text-base">Loading cancelled and delayed trains...</p>
          <p className="text-xs text-slate-500 mt-1">Checking official Indian Railways updates</p>
        </div>
      ) : error ? (
        <div className="p-8 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-center">
          <AlertTriangle className="w-9 h-9 mx-auto mb-2.5 text-rose-400" />
          <h3 className="font-bold text-lg text-white">Unable to load disruptions</h3>
          <p className="text-xs sm:text-sm text-rose-300/80 mt-1 max-w-md mx-auto">{error}</p>
          <button
            onClick={() => {
              fetchSummary(true);
              fetchExceptions(true);
            }}
            className="mt-4 px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition"
          >
            Retry Feed
          </button>
        </div>
      ) : filteredExceptions.length === 0 ? (
        <div className="p-14 text-center rounded-2xl bg-slate-900/40 border border-slate-800/80">
          <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-white">No active disruptions found</h3>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-md mx-auto">
            {searchQuery
              ? `No disruptions match your filter "${searchQuery}". Try a different keyword.`
              : 'Trains in this category are operating according to published timetables without reported exceptions.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredExceptions.map((ex, idx) => {
            const rawType = ex.primaryType || ex.status || ex.type || 'CANCELLED';
            const cls = getExceptionClassification(ex);
            const isCancelled = cls.isCancelled;
            const isPartiallyCancelled = cls.isPartial;
            const isDiverted = cls.isDiverted;
            const trainImg = getTrainImageUrl(ex.trainName, ex.trainType, ex.trainNumber);

            const src = ex.sourceStationName || ex.sourceStationCode || 'Source';
            const dst = ex.destinationStationName || ex.destinationStationCode || 'Destination';
            const message = formatCleanDisruptionMessage(ex.message || ex.description);

            return (
              <div
                key={`${ex.trainNumber}-${idx}`}
                className="bg-slate-900/80 border border-slate-800 hover:border-slate-700 rounded-2xl overflow-hidden flex flex-col justify-between transition-all duration-300 shadow-md group"
              >
                <div>
                  {/* Top Train Visual Header & Image Tag */}
                  <div className="relative h-32 w-full overflow-hidden bg-slate-950">
                    <img
                      src={trainImg}
                      alt={ex.trainName || `Train ${ex.trainNumber}`}
                      className="w-full h-full object-cover object-center opacity-55 group-hover:opacity-70 group-hover:scale-105 transition-all duration-500"
                      onError={(e) => {
                        const img = e.target as HTMLImageElement;
                        if (!img.dataset.fallbackApplied) {
                          img.dataset.fallbackApplied = '1';
                          img.src = '/images/trains/indian-lhb-superfast-wap7.jpg';
                        } else {
                          img.style.display = 'none';
                        }
                      }}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/60 to-transparent" />

                    {/* Top Tag Badges over Image */}
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2.5 py-0.5 rounded-lg bg-slate-950/80 border border-slate-700/80 text-rose-400 font-black text-xs tracking-wider shadow">
                          #{ex.trainNumber}
                        </span>
                        {ex.trainType && (
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-950/80 border border-indigo-700/60 text-indigo-300 font-bold text-[10px] uppercase tracking-wide">
                            {ex.trainType}
                          </span>
                        )}
                      </div>
                      <div>{getBadge(ex)}</div>
                    </div>

                    {/* Train Name at bottom of Image Banner */}
                    <div className="absolute bottom-2.5 left-3.5 right-3.5">
                      <h3 className="text-base sm:text-lg font-extrabold text-white leading-tight drop-shadow-md">
                        {ex.trainName || `Train ${ex.trainNumber}`}
                      </h3>
                      <div className="text-[11px] text-slate-300 flex items-center gap-2 mt-0.5">
                        <span className="font-semibold">{ex.trainType || 'Indian Railways'}</span>
                        {ex.distance && (
                          <>
                            <span>•</span>
                            <span>{ex.distance} km</span>
                          </>
                        )}
                        {ex.duration && (
                          <>
                            <span>•</span>
                            <span>{Math.floor(ex.duration / 60)}h {ex.duration % 60}m</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Body Content */}
                  <div className="p-4 space-y-3.5">
                    {(() => {
                      const rakeInfo = formatRakeStartInfo(ex.startDate);
                      if (!rakeInfo) return null;
                      const pillStyle =
                        rakeInfo.tone === 'past'
                          ? 'bg-amber-950/60 border-amber-500/45 text-amber-200'
                          : rakeInfo.tone === 'future'
                            ? 'bg-sky-950/60 border-sky-500/40 text-sky-200'
                            : 'bg-slate-800/80 border-slate-700/80 text-slate-200';
                      return (
                        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${pillStyle}`}>
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          <span>{rakeInfo.label}</span>
                        </div>
                      );
                    })()}

                    {/* Origin to Destination Route Banner */}
                    <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 flex items-center justify-between text-xs">
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Origin</div>
                        <div className="font-bold text-slate-200 truncate mt-0.5">
                          {src}
                        </div>
                        {ex.sourceStationCode && ex.sourceStationCode !== '-' && (
                          <div className="text-[10px] text-slate-400 font-mono">{ex.sourceStationCode}</div>
                        )}
                      </div>

                      <div className="px-3 flex flex-col items-center">
                        <ArrowRight className="w-4 h-4 text-indigo-400" />
                        <span className="text-[9px] text-slate-500 font-semibold mt-0.5">Direct Route</span>
                      </div>

                      <div className="flex-1 min-w-0 text-right">
                        <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Destination</div>
                        <div className="font-bold text-slate-200 truncate mt-0.5">
                          {dst}
                        </div>
                        {ex.destinationStationCode && ex.destinationStationCode !== '-' && (
                          <div className="text-[10px] text-slate-400 font-mono">{ex.destinationStationCode}</div>
                        )}
                      </div>
                    </div>

                    {/* How Many Days It Will Run: 7-Day Scheduler Component */}
                    {renderRunningDaysChips(ex.runningDays)}

                    {/* Glowing Formatted Disruption Advisory */}
                    {message && (() => {
                      const adv = formatDisruptionAdvisory(message, rawType);
                      const styles = {
                        CANCELLED: {
                          wrap: 'bg-gradient-to-br from-rose-950/65 via-slate-900/90 to-rose-900/20 border-rose-500/45 shadow-[0_0_24px_-6px_rgba(244,63,94,0.45)]',
                          accent: 'from-rose-400 via-rose-500 to-pink-500',
                          iconBg: 'bg-rose-500/20 border-rose-400/40 text-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.35)]',
                          title: 'text-rose-200',
                          chip: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
                          dot: 'bg-rose-400',
                          stationCard: 'bg-rose-950/50 border-rose-500/30',
                          arrow: 'text-rose-400',
                        },
                        PARTIAL: {
                          wrap: 'bg-gradient-to-br from-orange-950/60 via-slate-900/90 to-rose-950/25 border-orange-500/45 shadow-[0_0_24px_-6px_rgba(249,115,22,0.42)]',
                          accent: 'from-orange-400 via-amber-500 to-rose-500',
                          iconBg: 'bg-orange-500/20 border-orange-400/40 text-orange-300 shadow-[0_0_12px_rgba(249,115,22,0.35)]',
                          title: 'text-orange-200',
                          chip: 'bg-orange-500/20 border-orange-400/40 text-orange-200',
                          dot: 'bg-orange-400',
                          stationCard: 'bg-orange-950/50 border-orange-500/30',
                          arrow: 'text-orange-400',
                        },
                        DIVERTED: {
                          wrap: 'bg-gradient-to-br from-amber-950/55 via-slate-900/90 to-amber-900/20 border-amber-500/45 shadow-[0_0_24px_-6px_rgba(245,158,11,0.42)]',
                          accent: 'from-amber-300 via-amber-500 to-orange-500',
                          iconBg: 'bg-amber-500/20 border-amber-400/40 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.35)]',
                          title: 'text-amber-200',
                          chip: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
                          dot: 'bg-amber-400',
                          stationCard: 'bg-slate-950/75 border-amber-500/35',
                          arrow: 'text-amber-400',
                        },
                        RESCHEDULED: {
                          wrap: 'bg-gradient-to-br from-sky-950/55 via-slate-900/90 to-indigo-950/30 border-sky-400/45 shadow-[0_0_24px_-6px_rgba(56,189,248,0.42)]',
                          accent: 'from-sky-300 via-cyan-400 to-indigo-500',
                          iconBg: 'bg-sky-500/20 border-sky-400/40 text-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.35)]',
                          title: 'text-sky-200',
                          chip: 'bg-sky-500/20 border-sky-400/40 text-sky-200',
                          dot: 'bg-sky-400',
                          stationCard: 'bg-slate-950/75 border-sky-500/35',
                          arrow: 'text-sky-400',
                        },
                        OTHER: {
                          wrap: 'bg-gradient-to-br from-indigo-950/55 via-slate-900/90 to-purple-950/25 border-indigo-400/45 shadow-[0_0_24px_-6px_rgba(129,140,248,0.4)]',
                          accent: 'from-indigo-400 via-sky-400 to-purple-500',
                          iconBg: 'bg-indigo-500/20 border-indigo-400/40 text-indigo-300 shadow-[0_0_12px_rgba(129,140,248,0.35)]',
                          title: 'text-indigo-200',
                          chip: 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200',
                          dot: 'bg-indigo-400',
                          stationCard: 'bg-slate-950/75 border-indigo-500/35',
                          arrow: 'text-indigo-400',
                        },
                      }[adv.kind];

                      return (
                        <div className={`relative overflow-hidden rounded-xl border p-3.5 backdrop-blur-md transition-all ${styles.wrap}`}>
                          {/* Left glowing accent bar */}
                          <div className={`absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b ${styles.accent}`} />

                          {/* Advisory Header */}
                          <div className="flex items-center justify-between gap-2 pl-1.5">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${styles.iconBg}`}>
                                {adv.kind === 'CANCELLED' ? (
                                  <XCircle className="w-3.5 h-3.5" />
                                ) : adv.kind === 'DIVERTED' ? (
                                  <GitFork className="w-3.5 h-3.5" />
                                ) : adv.kind === 'RESCHEDULED' ? (
                                  <Clock className="w-3.5 h-3.5" />
                                ) : (
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                )}
                              </span>
                              <span className={`text-[11px] font-extrabold uppercase tracking-wider truncate ${styles.title}`}>
                                {adv.title}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {adv.delayChip && (
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${styles.chip}`}>
                                  {adv.delayChip}
                                </span>
                              )}
                              {adv.tentative && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800/90 border border-slate-600/60 text-slate-300">
                                  May Change
                                </span>
                              )}
                              <span className={`h-2 w-2 rounded-full animate-pulse ${styles.dot}`} />
                            </div>
                          </div>

                          {/* Optional From -> To Station Sector Chips (Diverted / Partial) */}
                          {adv.fromChip && adv.toChip && (
                            <div className={`mt-2.5 ml-1.5 rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 ${styles.stationCard}`}>
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-white truncate">{adv.fromChip.name}</div>
                                {adv.fromChip.code && (
                                  <div className="text-[10px] font-mono font-bold text-slate-400">{adv.fromChip.code}</div>
                                )}
                              </div>
                              <ArrowRight className={`w-4 h-4 shrink-0 ${styles.arrow}`} />
                              <div className="min-w-0 text-right">
                                <div className="text-xs font-extrabold text-white truncate">{adv.toChip.name}</div>
                                {adv.toChip.code && (
                                  <div className="text-[10px] font-mono font-bold text-slate-400">{adv.toChip.code}</div>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Clean Readable Advisory Text */}
                          {adv.bodyText && (
                            <p className="mt-2 pl-1.5 text-xs leading-relaxed text-slate-200/95 font-medium">
                              {adv.bodyText}
                            </p>
                          )}

                          {/* Skipped Stops Line for Diverted Trains */}
                          {(() => {
                            const skippedStops =
                              Array.isArray(ex.skippedStations) && ex.skippedStations.length > 0
                                ? ex.skippedStations
                                : adv.inlineSkipped;
                            if (!skippedStops || skippedStops.length === 0) return null;
                            return (
                              <p className="mt-1.5 pl-1.5 text-[11px] leading-snug text-amber-300/95 font-semibold">
                                <span className="text-amber-400 font-bold">Skipped:</span> {skippedStops.join(', ')}
                              </p>
                            );
                          })()}
                        </div>
                      );
                    })()}

                    {/* Schedule Date & Route Deviations */}
                    <div className="space-y-1 text-xs text-slate-400 pt-1">
                      {ex.startDate && (
                        <div className="flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>
                            Effective Date: <span className="text-slate-300 font-semibold">{ex.startDate}</span>
                          </span>
                        </div>
                      )}

                      {ex.alternativeRoute && (
                        <div className="flex items-start gap-2">
                          <GitFork className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                          <span>
                            Diverted Via: <span className="text-amber-300 font-medium">{ex.alternativeRoute}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Action Footer */}
                <div className="p-3 bg-slate-950/40 border-t border-slate-800/80 flex items-center gap-2">
                  <button
                    onClick={() =>
                      navigate(
                        `/trains/${ex.trainNumber}${ex.startDate ? `?journeyDate=${encodeURIComponent(ex.startDate)}` : ''}`,
                        { state: { disruptionException: ex } }
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-750 transition"
                  >
                    <TrainIcon className="w-3.5 h-3.5 text-slate-400" />
                    Live Train &amp; Route
                  </button>

                  <button
                    onClick={() => handleOpenAlertModal(ex)}
                    title="Email me disruption alerts & TDR refund advice for this train"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 transition cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Email Advisory</span>
                  </button>

                  {(isCancelled || isPartiallyCancelled || isDiverted) && (
                    <button
                      onClick={() => handleFindAlternatives(ex)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 transition"
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      Find Alternatives
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Alternative Trains Modal */}
      {altModalOpen && (
        <div
          data-modal-open="true"
          onClick={() => setAltModalOpen(false)}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border-0 sm:border border-slate-800 rounded-none sm:rounded-2xl w-full max-w-none sm:max-w-2xl h-[100dvh] sm:h-auto max-h-[100dvh] sm:max-h-[85vh] flex flex-col overflow-hidden shadow-2xl pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] sm:pt-0 sm:pb-0"
          >
            {/* Modal Header */}
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <TrainIcon className="w-5 h-5 text-rose-400" />
                  Active Alternative Trains
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Alternative train services for disrupted train #{activeException?.trainNumber} ({activeException?.trainName})
                </p>
              </div>
              <button
                onClick={() => setAltModalOpen(false)}
                data-modal-close="true"
                aria-label="Close"
                className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-4 overflow-y-auto space-y-3 flex-1">
              {altLoading ? (
                <div className="py-12 text-center">
                  <RefreshCw className="w-7 h-7 text-rose-500 animate-spin mx-auto mb-2" />
                  <p className="text-sm text-slate-400">Finding active running trains on this corridor...</p>
                </div>
              ) : altError ? (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center">
                  <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto mb-2" />
                  <p className="text-sm text-slate-300">{altError}</p>
                </div>
              ) : altTrains.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-sm">
                  No active running trains found for this route.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {altTrains.map((train) => (
                    <div
                      key={train.trainNumber}
                      className="bg-slate-950/80 border border-slate-800 hover:border-slate-700 rounded-xl p-3 flex items-center justify-between gap-4 transition"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm">
                            {train.trainName || `Train ${train.trainNumber}`}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                            #{train.trainNumber}
                          </span>
                          {train.trainType && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-bold uppercase">
                              {train.trainType}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-xs text-slate-400">
                          <div>
                            Dep: <span className="text-slate-200 font-semibold">{train.departureTime ? formatClock12hWithDelay(train.departureTime, 0) : '—'}</span> ({train.fromStationCode})
                          </div>
                          <div>→</div>
                          <div>
                            Arr: <span className="text-slate-200 font-semibold">{train.arrivalTime ? formatClock12hWithDelay(train.arrivalTime, 0) : '—'}</span> ({train.toStationCode})
                          </div>
                          {train.durationMinutes && (
                            <div className="text-slate-500">
                              ({formatDurationInHours(train.durationMinutes)})
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setAltModalOpen(false);
                          navigate(`/trains/${train.trainNumber}`);
                        }}
                        className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold whitespace-nowrap transition"
                      >
                        Track Train
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-slate-800 flex justify-end">
              <button
                onClick={() => setAltModalOpen(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Disruption Email Alert Subscription Modal */}
      {alertException && (
        <DisruptionAlertModal
          isOpen={alertModalOpen}
          onClose={() => {
            setAlertModalOpen(false);
            setAlertException(null);
          }}
          trainNumber={alertException.trainNumber}
          trainName={alertException.trainName}
          disruptionType={alertException.primaryType || alertException.status || alertException.type || 'DISRUPTED'}
          message={alertException.message || alertException.description}
          sourceStation={alertException.sourceStationName || alertException.sourceStationCode}
          destStation={alertException.destinationStationName || alertException.destinationStationCode}
          alternativeRoute={alertException.alternativeRoute}
          effectiveDate={alertException.startDate}
        />
      )}
    </div>
  );
}
