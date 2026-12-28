import { ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth, homeForRole } from './lib/auth';
import type { Role } from './lib/types';
import PublicLayout from './components/PublicLayout';
import AppLayout from './components/AppLayout';
import { Button, PageLoader } from './components/ui';

// Public pages
import Landing from './pages/public/Landing';
import About from './pages/public/About';
import HowItWorks from './pages/public/HowItWorks';
import Explore from './pages/public/Explore';
import PublicComplaintDetail from './pages/public/PublicComplaintDetail';
import Login from './pages/public/Login';
import Register from './pages/public/Register';
import JudgeDemo from './pages/public/JudgeDemo';
import PrivacyPolicy from './pages/public/PrivacyPolicy';
import TermsOfService from './pages/public/TermsOfService';

// Shared authenticated pages
import ComplaintDetail from './pages/ComplaintDetail';
import Notifications from './pages/Notifications';
import Profile from './pages/Profile';

// Citizen pages
import CitizenDashboard from './pages/citizen/CitizenDashboard';
import SubmitComplaint from './pages/citizen/SubmitComplaint';
import MyComplaints from './pages/citizen/MyComplaints';
import AreaComplaints from './pages/citizen/AreaComplaints';
import VerificationQueue from './pages/citizen/VerificationQueue';
import NearbyMap from './pages/citizen/NearbyMap';
import Settings from './pages/citizen/Settings';

// Officer pages
import OfficerDashboard from './pages/officer/OfficerDashboard';
import OfficerComplaints from './pages/officer/OfficerComplaints';
import OfficerPerformance from './pages/officer/OfficerPerformance';

// Frontline staff pages
import FrontlineDashboard from './pages/frontline/FrontlineDashboard';
import FrontlineComplaints from './pages/frontline/FrontlineComplaints';

// Admin pages
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminComplaints from './pages/admin/AdminComplaints';
import AdminUsers from './pages/admin/AdminUsers';
import AdminDepartments from './pages/admin/AdminDepartments';
import AdminCategories from './pages/admin/AdminCategories';
import AdminSla from './pages/admin/AdminSla';
import AdminSuspicious from './pages/admin/AdminSuspicious';
import AdminEscalations from './pages/admin/AdminEscalations';
import AdminAnalytics from './pages/admin/AdminAnalytics';
import AdminSettings from './pages/admin/AdminSettings';
import AdminLocalities from './pages/admin/AdminLocalities';
import AdminFeedbackReviews from './pages/admin/AdminFeedbackReviews';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50">
        <PageLoader label="Checking your session…" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to={homeForRole(user.role)} replace />;
  return <>{children}</>;
}

function AppIndex() {
  const { user } = useAuth();
  return <Navigate to={homeForRole(user?.role)} replace />;
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-center">
      <p className="text-sm font-semibold uppercase tracking-wider text-brand-700">404</p>
      <h1 className="mt-2 text-2xl font-bold text-navy-900">This page does not exist</h1>
      <p className="mt-2 max-w-md text-sm text-slate-600">
        The link may be broken, or the page may have moved. Go back to the JanTrack home page.
      </p>
      <Link to="/" className="mt-5">
        <Button>Go to home page</Button>
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      {/* Public website */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/about" element={<About />} />
        <Route path="/how-it-works" element={<HowItWorks />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/explore/:complaintId" element={<PublicComplaintDetail />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/judge-demo" element={<JudgeDemo />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
      </Route>

      {/* Authenticated workspace */}
      <Route
        path="/app"
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<AppIndex />} />
        <Route path="complaints/:id" element={<ComplaintDetail />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
        <Route path="settings" element={<Settings />} />

        {/* Citizen */}
        <Route
          path="citizen"
          element={
            <RequireRole roles={['citizen']}>
              <CitizenDashboard />
            </RequireRole>
          }
        />
        <Route
          path="citizen/submit"
          element={
            <RequireRole roles={['citizen']}>
              <SubmitComplaint />
            </RequireRole>
          }
        />
        <Route
          path="citizen/complaints"
          element={
            <RequireRole roles={['citizen']}>
              <MyComplaints />
            </RequireRole>
          }
        />
        <Route
          path="citizen/area"
          element={
            <RequireRole roles={['citizen']}>
              <AreaComplaints />
            </RequireRole>
          }
        />
        <Route
          path="citizen/verification"
          element={
            <RequireRole roles={['citizen']}>
              <VerificationQueue />
            </RequireRole>
          }
        />
        <Route
          path="citizen/map"
          element={
            <RequireRole roles={['citizen']}>
              <NearbyMap />
            </RequireRole>
          }
        />

        {/* Officer */}
        <Route
          path="officer"
          element={
            <RequireRole roles={['officer']}>
              <OfficerDashboard />
            </RequireRole>
          }
        />
        <Route
          path="officer/complaints"
          element={
            <RequireRole roles={['officer']}>
              <OfficerComplaints />
            </RequireRole>
          }
        />
        <Route
          path="officer/performance"
          element={
            <RequireRole roles={['officer']}>
              <OfficerPerformance />
            </RequireRole>
          }
        />

        {/* Frontline staff */}
        <Route
          path="frontline"
          element={
            <RequireRole roles={['frontline']}>
              <FrontlineDashboard />
            </RequireRole>
          }
        />
        <Route
          path="frontline/complaints"
          element={
            <RequireRole roles={['frontline']}>
              <FrontlineComplaints />
            </RequireRole>
          }
        />

        {/* Administrator */}
        <Route
          path="admin"
          element={
            <RequireRole roles={['admin']}>
              <AdminDashboard />
            </RequireRole>
          }
        />
        <Route
          path="admin/complaints"
          element={
            <RequireRole roles={['admin']}>
              <AdminComplaints />
            </RequireRole>
          }
        />
        <Route
          path="admin/users"
          element={
            <RequireRole roles={['admin']}>
              <AdminUsers />
            </RequireRole>
          }
        />
        <Route
          path="admin/departments"
          element={
            <RequireRole roles={['admin']}>
              <AdminDepartments />
            </RequireRole>
          }
        />
        <Route
          path="admin/categories"
          element={
            <RequireRole roles={['admin']}>
              <AdminCategories />
            </RequireRole>
          }
        />
        <Route
          path="admin/sla"
          element={
            <RequireRole roles={['admin']}>
              <AdminSla />
            </RequireRole>
          }
        />
        <Route
          path="admin/suspicious"
          element={
            <RequireRole roles={['admin']}>
              <AdminSuspicious />
            </RequireRole>
          }
        />
        <Route
          path="admin/escalations"
          element={
            <RequireRole roles={['admin']}>
              <AdminEscalations />
            </RequireRole>
          }
        />
        <Route
          path="admin/analytics"
          element={
            <RequireRole roles={['admin']}>
              <AdminAnalytics />
            </RequireRole>
          }
        />
        <Route
          path="admin/settings"
          element={
            <RequireRole roles={['admin']}>
              <AdminSettings />
            </RequireRole>
          }
        />
        <Route
          path="admin/localities"
          element={
            <RequireRole roles={['admin']}>
              <AdminLocalities />
            </RequireRole>
          }
        />
        <Route
          path="admin/feedback-reviews"
          element={
            <RequireRole roles={['admin']}>
              <AdminFeedbackReviews />
            </RequireRole>
          }
        />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
