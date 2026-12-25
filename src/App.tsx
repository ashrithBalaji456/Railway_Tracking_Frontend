import { useState, useEffect, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import BottomNavDock from './components/BottomNavDock';
import Footer from './components/Footer';
import Home from './pages/Home';
import { LanguageProvider } from './context/LanguageContext';
import AndroidBackButtonHandler from './components/AndroidBackButtonHandler';
import InAppNotificationToast from './components/InAppNotificationToast';
import ActiveAlarmBanner from './components/ActiveAlarmBanner';
import PermissionPromptBanner from './components/PermissionPromptBanner';
import WelcomeGuideModal from './components/WelcomeGuideModal';
import ProtectedRoute from './components/ProtectedRoute';

const RailAiWidget = lazy(() => import('./components/RailAiWidget'));

const ExploreHub = lazy(() => import('./pages/ExploreHub'));
const LocalAndMetroPage = lazy(() => import('./pages/LocalAndMetroPage'));
const MetroTrackingPage = lazy(() => import('./pages/MetroTrackingPage'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const StationExplorer = lazy(() => import('./pages/StationExplorer'));
const TrainDetails = lazy(() => import('./pages/TrainDetails'));
const TrainFullDelay = lazy(() => import('./pages/TrainFullDelay'));
const MapTracker = lazy(() => import('./pages/MapTracker'));
const Favorites = lazy(() => import('./pages/Favorites'));
const JourneyPlanner = lazy(() => import('./pages/JourneyPlanner'));
const TrainsBetweenStations = lazy(() => import('./pages/TrainsBetweenStations'));
const SearchHistoryPage = lazy(() => import('./pages/SearchHistoryPage'));
const DisruptionsPage = lazy(() => import('./pages/DisruptionsPage'));
const Blogs = lazy(() => import('./pages/Blogs'));
const BlogDetail = lazy(() => import('./pages/BlogDetail'));
const PnrStatus = lazy(() => import('./pages/PnrStatus'));
const SeatFinderPage = lazy(() => import('./pages/SeatFinderPage'));

function RouteChunkLoader() {
  return (
    <div className="flex items-center justify-center min-h-[55vh] text-slate-400">
      <div className="animate-spin rounded-full h-8 w-8 border-2 border-indigo-500 border-t-transparent" />
    </div>
  );
}

function AppLayout({
  isGuideOpen,
  setIsGuideOpen,
}: {
  isGuideOpen: boolean;
  setIsGuideOpen: (open: boolean) => void;
}) {
  const location = useLocation();
  const isMetroTrackingPage = location.pathname.startsWith('/metro/track');
  const isTrainTrackingPage =
    location.pathname.startsWith('/trains/') || isMetroTrackingPage;
  const isFullPageCanvas =
    location.pathname.startsWith('/map') ||
    location.pathname.startsWith('/explore') ||
    location.pathname.startsWith('/local-metro') ||
    isMetroTrackingPage;

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 selection:bg-indigo-650 selection:text-white">
      {!isMetroTrackingPage && <Navbar />}

      <main
        className={
          isFullPageCanvas
            ? 'flex-grow w-full'
            : 'flex-grow w-full px-0 sm:px-4 lg:px-6 py-2 sm:py-6'
        }
      >
        <Suspense fallback={<RouteChunkLoader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/explore" element={<ExploreHub />} />
            <Route path="/local-metro" element={<LocalAndMetroPage />} />
            <Route path="/metro/track" element={<MetroTrackingPage />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/stations" element={<StationExplorer />} />
            <Route path="/trains/:trainNumber" element={<TrainDetails />} />
            <Route path="/trains/:trainNumber/delay" element={<TrainFullDelay />} />
            <Route path="/map" element={<MapTracker />} />
            <Route path="/favorites" element={<ProtectedRoute><Favorites /></ProtectedRoute>} />
            <Route path="/alerts" element={<ProtectedRoute><Favorites /></ProtectedRoute>} />
            <Route path="/reminders" element={<PnrStatus />} />
            <Route path="/journey" element={<JourneyPlanner />} />
            <Route path="/trains-between" element={<TrainsBetweenStations />} />
            <Route path="/pnr" element={<PnrStatus />} />
            <Route path="/seat-finder" element={<SeatFinderPage />} />
            <Route path="/disruptions" element={<DisruptionsPage />} />
            <Route path="/blogs" element={<Blogs />} />
            <Route path="/blogs/:slug" element={<BlogDetail />} />
            <Route path="/history" element={<SearchHistoryPage />} />
          </Routes>
        </Suspense>
      </main>

      {!isFullPageCanvas && <Footer />}
      {!isTrainTrackingPage && <div className="h-24 shrink-0" aria-hidden="true" />}
      {!isTrainTrackingPage && <BottomNavDock />}
      <Suspense fallback={null}>
        <RailAiWidget />
      </Suspense>
      <InAppNotificationToast />
      <PermissionPromptBanner />
      <WelcomeGuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        onMarkAsRead={() => setIsGuideOpen(false)}
      />
    </div>
  );
}

export default function App() {
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  useEffect(() => {
    // If user has not marked the guide as read, pop it up automatically on launch
    const hasRead = localStorage.getItem('railtrack_welcome_guide_read') === 'true';
    if (!hasRead) {
      setIsGuideOpen(true);
    }

    // Allow any button (e.g. on Home page or Navbar) to open the guide document anytime
    const handleOpenGuide = () => {
      setIsGuideOpen(true);
    };

    window.addEventListener('app:open-welcome-guide', handleOpenGuide);
    return () => {
      window.removeEventListener('app:open-welcome-guide', handleOpenGuide);
    };
  }, []);

  return (
    <LanguageProvider>
      <Router>
        <AndroidBackButtonHandler />
        <ActiveAlarmBanner />
        <AppLayout isGuideOpen={isGuideOpen} setIsGuideOpen={setIsGuideOpen} />
      </Router>
    </LanguageProvider>
  );
}
