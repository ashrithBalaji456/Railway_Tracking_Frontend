import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Menu, X, Train, LogOut, User as UserIcon, Heart, Globe, History, AlertTriangle, BookOpen, Ticket, Bell, Clock, Armchair, ChevronDown, Compass } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import NotificationPreferencesModal from './NotificationPreferencesModal';
import AlarmCockpitModal from './AlarmCockpitModal';
import CurvedSelect from './CurvedSelect';
import { useModalBackGesture } from '../utils/modalBackGesture';
import { clearSessionAndUserLocalData } from '../utils/userSessionCleanup';
import { getNativeRefreshToken, isNativeApp } from '../utils/nativeAlarmBridge';
import api from '../services/api';

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [isPrefsOpen, setIsPrefsOpen] = useState(false);
  const [isAlarmCockpitOpen, setIsAlarmCockpitOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { language, setLanguage, t } = useLanguage();

  useModalBackGesture(isOpen, () => setIsOpen(false));

  useEffect(() => {
    if (!isMoreOpen) return;
    const closeOutside = (e: MouseEvent | TouchEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    const closeEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMoreOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    document.addEventListener('touchstart', closeOutside);
    document.addEventListener('keydown', closeEsc);
    return () => {
      document.removeEventListener('mousedown', closeOutside);
      document.removeEventListener('touchstart', closeOutside);
      document.removeEventListener('keydown', closeEsc);
    };
  }, [isMoreOpen]);
  
  const token = localStorage.getItem('accessToken');
  const username = localStorage.getItem('username');

  const handleLogout = async () => {
    try {
      const nativeRefresh = isNativeApp() ? await getNativeRefreshToken() : null;
      await api.post('/api/v1/auth/logout', nativeRefresh ? { refreshToken: nativeRefresh } : {});
    } catch {
      // Proceed with local cleanup even if offline
    }
    clearSessionAndUserLocalData();
    navigate('/login');
  };

  const isActive = (path: string) => {
    return location.pathname === path
      ? 'text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 font-semibold'
      : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent transition-colors';
  };

  return (
    <>
    <nav className="bg-slate-900/95 backdrop-blur-md border-b border-slate-800 sticky top-0 z-50">
      <div className="w-full px-2.5 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-3">
          {/* Logo */}
          <div className="flex items-center shrink-0">
            <Link to="/" className="flex items-center space-x-2 text-indigo-400 hover:text-indigo-300 transition-colors whitespace-nowrap">
              <Train className="h-6 w-6 sm:h-7 sm:w-7 shrink-0" />
              <span className="font-bold text-base sm:text-xl tracking-wide text-slate-100 whitespace-nowrap">
                RailTrack <span className="text-indigo-400 font-medium">India</span>
              </span>
            </Link>
          </div>

          {/* Desktop Nav Links */}
          <div className="hidden lg:flex items-center gap-1 xl:gap-2 min-w-0">
            <Link to="/" className={`${isActive('/')} px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              {t('navHome')}
            </Link>
            <Link to="/stations" className={`${isActive('/stations')} px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              {t('navStations')}
            </Link>
            <Link to="/map" className={`${isActive('/map')} px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              {t('navLiveMap')}
            </Link>
            <Link to="/journey" className={`${isActive('/journey')} px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              {t('navPlanner')}
            </Link>
            <Link to="/pnr" className={`${isActive('/pnr')} flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              <Ticket className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>PNR</span>
            </Link>
            <Link to="/seat-finder" className={`${isActive('/seat-finder')} flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              <Armchair className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>Seat Layout</span>
            </Link>
            <Link to="/disruptions" className={`${isActive('/disruptions')} flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
              <span>Disruptions</span>
            </Link>

            {/* Shown inline only on ultra-wide PC screens (2xl+) */}
            <Link to="/blogs" className={`${isActive('/blogs')} hidden 2xl:flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              <BookOpen className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>Stories</span>
            </Link>
            <Link to="/history" className={`${isActive('/history')} hidden 2xl:flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
              <History className="h-3.5 w-3.5 shrink-0" />
              <span>{t('navHistory')}</span>
            </Link>
            {token && (
              <Link to="/favorites" className={`${isActive('/favorites')} hidden 2xl:flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[13px] whitespace-nowrap shrink-0`}>
                <Heart className="h-3.5 w-3.5 shrink-0" />
                <span>{t('navFavorites')}</span>
              </Link>
            )}

            {/* Curved "More" menu for Stories / History / Explore / Metro so desktop header never crowds */}
            <div ref={moreMenuRef} className="relative 2xl:hidden shrink-0">
              <button
                type="button"
                onClick={() => setIsMoreOpen((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[13px] font-semibold cursor-pointer transition whitespace-nowrap ${
                  isMoreOpen || ['/blogs', '/history', '/favorites', '/explore', '/local-metro'].includes(location.pathname)
                    ? 'text-indigo-300 bg-indigo-500/15 border border-indigo-500/30'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent'
                }`}
              >
                <span>More</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-150 ${isMoreOpen ? 'rotate-180' : ''}`} />
              </button>

              {isMoreOpen && (
                <div className="absolute right-0 top-full mt-2 w-52 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-slate-700/80 shadow-2xl shadow-black/75 p-1.5 space-y-0.5 z-50">
                  <Link
                    to="/blogs"
                    onClick={() => setIsMoreOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white"
                  >
                    <BookOpen className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span>Rail Stories</span>
                  </Link>
                  <Link
                    to="/history"
                    onClick={() => setIsMoreOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white"
                  >
                    <History className="h-4 w-4 text-indigo-400 shrink-0" />
                    <span>{t('navHistory')}</span>
                  </Link>
                  <Link
                    to="/local-metro"
                    onClick={() => setIsMoreOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white"
                  >
                    <Compass className="h-4 w-4 text-sky-400 shrink-0" />
                    <span>Metro &amp; Local</span>
                  </Link>
                  {token && (
                    <Link
                      to="/favorites"
                      onClick={() => setIsMoreOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white"
                    >
                      <Heart className="h-4 w-4 text-rose-400 shrink-0" />
                      <span>{t('navFavorites')}</span>
                    </Link>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Right Utilities */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {/* Language Selector */}
            <CurvedSelect
              value={language}
              onChange={(val) => setLanguage(val as any)}
              icon={<Globe className="h-3.5 w-3.5 text-indigo-400" />}
              size="sm"
              align="right"
              ariaLabel="Select app language"
              options={[
                { value: 'en', label: 'English 🇬🇧' },
                { value: 'hi', label: 'हिन्दी 🇮🇳' },
                { value: 'te', label: 'తెలుగు 🇮🇳' },
                { value: 'bn', label: 'বাংলা 🇮🇳' },
              ]}
            />

            {/* Alarms & Sound Center Button */}
            <button
              type="button"
              onClick={() => setIsAlarmCockpitOpen(true)}
              title="Train Alarms, Custom MP3 Ringtones & 2-Min Lock-Screen Tester"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:text-amber-200 hover:bg-amber-500/20 transition-all cursor-pointer text-xs font-bold whitespace-nowrap shrink-0"
            >
              <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>Alarms</span>
            </button>

            {/* Alerts & Preferences Button */}
            <button
              type="button"
              onClick={() => setIsPrefsOpen(true)}
              title="Alerts & Notification Preferences"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/75 border border-slate-800 text-slate-300 hover:text-indigo-400 hover:border-indigo-500/50 transition-all cursor-pointer text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Bell className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
              <span>Alerts</span>
            </button>

            {token ? (
              <div className="flex items-center gap-3 pl-2.5 border-l border-slate-800 shrink-0">
                <div className="flex items-center gap-1 text-slate-300 text-xs font-semibold whitespace-nowrap">
                  <UserIcon className="h-4 w-4 text-indigo-400 shrink-0" />
                  <span className="max-w-[90px] truncate">{username}</span>
                </div>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1 text-slate-400 hover:text-red-400 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('navLogout')}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 pl-2.5 border-l border-slate-800 shrink-0">
                <Link
                  to="/login"
                  className="text-slate-300 hover:text-indigo-400 text-xs font-semibold transition-colors whitespace-nowrap px-2 py-1"
                >
                  {t('navLogin')}
                </Link>
                <Link
                  to="/register"
                  className="bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-1.5 rounded-full text-xs font-bold transition-all shadow-md shadow-indigo-600/20 whitespace-nowrap"
                >
                  {t('navRegister')}
                </Link>
              </div>
            )}
          </div>

          {/* Mobile Menu Button (untouched on mobile screens) */}
          <div className="lg:hidden shrink-0">
            <button
              onClick={() => setIsOpen(!isOpen)}
              className="text-slate-400 hover:text-white p-2 rounded-md transition-colors focus:outline-none"
            >
              {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Nav Links */}
      {isOpen && (
        <div className="lg:hidden bg-slate-900 border-b border-slate-855 border-slate-800 px-2 pt-2 pb-4 space-y-1 sm:px-3">
          <Link
            to="/"
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all"
          >
            {t('navHome')}
          </Link>
          <Link
            to="/stations"
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all"
          >
            {t('navStations')}
          </Link>
          <Link
            to="/map"
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all"
          >
            {t('navLiveMap')}
          </Link>
          <Link
            to="/journey"
            onClick={() => setIsOpen(false)}
            className="block px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all"
          >
            {t('navPlanner')}
          </Link>
          <Link
            to="/pnr"
            onClick={() => setIsOpen(false)}
            className="flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-amber-400 hover:bg-slate-800 transition-all"
          >
            <Ticket className="h-5 w-5 text-amber-400" />
            <span>PNR Status</span>
          </Link>
          <Link
            to="/seat-finder"
            onClick={() => setIsOpen(false)}
            className="flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-emerald-400 hover:bg-slate-800 transition-all"
          >
            <Armchair className="h-5 w-5 text-emerald-400" />
            <span>Where Is Your Seat (3D)</span>
          </Link>
          <Link
            to="/disruptions"
            onClick={() => setIsOpen(false)}
            className="flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all"
          >
            <AlertTriangle className="h-5 w-5 text-rose-400" />
            <span>Disruptions</span>
          </Link>
          <Link
            to="/blogs"
            onClick={() => setIsOpen(false)}
            className="flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-emerald-400 hover:bg-slate-800 transition-all"
          >
            <BookOpen className="h-5 w-5 text-emerald-400" />
            <span>Rail Stories</span>
          </Link>
          <Link
            to="/history"
            onClick={() => setIsOpen(false)}
            className="flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all"
          >
            <History className="h-5 w-5 text-indigo-400" />
            <span>{t('navHistory')}</span>
          </Link>

          {/* Mobile Alarms Center */}
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              setIsAlarmCockpitOpen(true);
            }}
            className="w-full text-left flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium text-amber-300 hover:text-amber-200 hover:bg-slate-800 transition-all cursor-pointer"
          >
            <Clock className="h-5 w-5 text-amber-400" />
            <span>Alarms & Custom MP3 Ringtones</span>
          </button>

          {/* Mobile Alerts Center */}
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              setIsPrefsOpen(true);
            }}
            className="w-full text-left flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all cursor-pointer"
          >
            <Bell className="h-5 w-5 text-indigo-400" />
            <span>Alerts & Preferences</span>
          </button>

          {/* Mobile Language Selector */}
          <div className="px-3 py-2 border-t border-slate-800 flex items-center justify-between">
            <span className="text-sm text-slate-400 font-semibold flex items-center space-x-1.5">
              <Globe className="h-4 w-4 text-indigo-400" />
              <span>Language</span>
            </span>
            <CurvedSelect
              value={language}
              onChange={(val) => {
                setIsOpen(false);
                setLanguage(val as any);
              }}
              size="sm"
              align="right"
              ariaLabel="Select mobile language"
              options={[
                { value: 'en', label: 'English 🇬🇧' },
                { value: 'hi', label: 'हिन्दी 🇮🇳' },
                { value: 'te', label: 'తెలుగు 🇮🇳' },
                { value: 'bn', label: 'বাংলা 🇮🇳' },
              ]}
            />
          </div>

          {token ? (
            <>
              <Link
                to="/favorites"
                onClick={() => setIsOpen(false)}
                className="flex items-center space-x-2 px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all"
              >
                <Heart className="h-5 w-5 text-indigo-400" />
                <span>{t('navFavorites')}</span>
              </Link>
              <div className="border-t border-slate-800 pt-4 mt-4 px-3 flex items-center justify-between">
                <span className="text-slate-400 text-sm font-medium flex items-center space-x-2">
                  <UserIcon className="h-5 w-5 text-indigo-400" />
                  <span>{username}</span>
                </span>
                <button
                  onClick={() => {
                    setIsOpen(false);
                    handleLogout();
                  }}
                  className="text-red-400 hover:text-red-300 text-sm font-semibold flex items-center space-x-1 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                  <span>{t('navLogout')}</span>
                </button>
              </div>
            </>
          ) : (
            <div className="border-t border-slate-800 pt-4 mt-4 px-3 flex flex-col space-y-2">
              <Link
                to="/login"
                onClick={() => setIsOpen(false)}
                className="text-center block px-3 py-2 rounded-md text-base font-medium text-slate-300 hover:text-indigo-400 hover:bg-slate-800 transition-all"
              >
                {t('navLogin')}
              </Link>
              <Link
                to="/register"
                onClick={() => setIsOpen(false)}
                className="text-center block bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-2 rounded-md text-base font-medium transition-all shadow-md shadow-indigo-600/10"
              >
                {t('navRegister')}
              </Link>
            </div>
          )}
        </div>
      )}

    </nav>

    {/* Notification Preferences & Alerts Center Modal (rendered outside <nav> backdrop-blur containing block) */}
    <NotificationPreferencesModal
      isOpen={isPrefsOpen}
      onClose={() => setIsPrefsOpen(false)}
    />

    {/* Alarms & Custom Audio Cockpit Modal */}
    <AlarmCockpitModal
      isOpen={isAlarmCockpitOpen}
      onClose={() => setIsAlarmCockpitOpen(false)}
    />
    </>
  );
}
