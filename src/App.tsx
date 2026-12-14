import { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import BottomNavDock from './components/BottomNavDock';
import Footer from './components/Footer';
import Home from './pages/Home';
import ExploreHub from './pages/ExploreHub';
import LocalAndMetroPage from './pages/LocalAndMetroPage';
import MetroTrackingPage from './pages/MetroTrackingPage';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import StationExplorer from './pages/StationExplorer';
import TrainDetails from './pages/TrainDetails';
import TrainFullDelay from './pages/TrainFullDelay';
import MapTracker from './pages/MapTracker';
import ProtectedRoute from './components/ProtectedRoute';
import Favorites from './pages/Favorites';
import RailAiWidget from './components/RailAiWidget';
import JourneyPlanner from './pages/JourneyPlanner';
import TrainsBetweenStations from './pages/TrainsBetweenStations';
import SearchHistoryPage from './pages/SearchHistoryPage';
import DisruptionsPage from './pages/DisruptionsPage';
import Blogs from './pages/Blogs';
import BlogDetail from './pages/BlogDetail';
import PnrStatus from './pages/PnrStatus';
import SeatFinderPage from './pages/SeatFinderPage';
import { LanguageProvider } from './context/LanguageContext';
import AndroidBackButtonHandler from './components/AndroidBackButtonHandler';
import InAppNotificationToast from './components/InAppNotificationToast';
import ActiveAlarmBanner from './components/ActiveAlarmBanner';
import PermissionPromptBanner from './components/PermissionPromptBanner';
import WelcomeGuideModal from './components/WelcomeGuideModal';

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
            : 'flex-grow w-full lg:max-w-[1600px] mx-auto px-2 sm:px-6 lg:px-8 py-3 sm:py-8'
        }
      >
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
      </main>

      {!isFullPageCanvas && <Footer />}
      {!isTrainTrackingPage && <div className="h-20 sm:h-24 shrink-0" aria-hidden="true" />}
      {!isTrainTrackingPage && <BottomNavDock />}
      <RailAiWidget />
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
