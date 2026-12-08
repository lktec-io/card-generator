import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import AppLayout                from './components/layout/AppLayout';
import InstallPrompt            from './components/InstallPrompt';
import DashboardPage            from './pages/DashboardPage';
import CreatePage               from './pages/CreatePage';
import VerifyPage               from './pages/VerifyPage';
import AdminPage                from './pages/AdminPage';
import SignInPage               from './pages/SignInPage';
import EventsPage               from './pages/EventsPage';
import EventDetailPage          from './pages/EventDetailPage';
import VerificationHistoryPage  from './pages/VerificationHistoryPage';
import PublicInvitePage         from './pages/PublicInvitePage';
import ImportPage               from './pages/ImportPage';
import UsersPage                from './pages/UsersPage';
import LandingPage              from './pages/LandingPage';
import GuestContactsPage        from './pages/GuestContactsPage';
import { ToastProvider }        from './context/ToastContext';
import { isLoggedIn, isAdmin, canManage, getRole } from './utils/auth';
import './styles/global.css';
import './App.css';

function ProtectedRoute({ children }) {
  return isLoggedIn() ? children : <Navigate to="/login" replace />;
}

function AdminRoute({ children }) {
  if (!isLoggedIn()) return <Navigate to="/login"  replace />;
  if (!isAdmin())    return <Navigate to="/verify" replace />;
  return children;
}

// Operational routes: admin or event_manager only; super_admin → dashboard (/dashboard)
function OperationalRoute({ children }) {
  if (!isLoggedIn())               return <Navigate to="/login" replace />;
  if (getRole() === 'super_admin') return <Navigate to="/dashboard" replace />;
  if (!canManage())                return <Navigate to="/verify" replace />;
  return children;
}

// Field routes: any logged-in non-super_admin user (managers, verifiers)
function FieldRoute({ children }) {
  if (!isLoggedIn())               return <Navigate to="/login" replace />;
  if (getRole() === 'super_admin') return <Navigate to="/dashboard" replace />;
  return children;
}

function AppShell() {
  const { pathname } = useLocation();
  // The public landing page carries its own header and footer.
  const noNav = pathname === '/' || pathname === '/login'
    || pathname.startsWith('/invite/')
    || pathname.startsWith('/display/');

  const routes = (
        <Routes>
          {/* Public */}
          <Route path="/"              element={<LandingPage />} />
          <Route path="/login"         element={<SignInPage />} />
          <Route path="/invite/:uuid"  element={<PublicInvitePage />} />
          <Route path="/display/:uuid" element={<FieldRoute><PublicInvitePage isPreview /></FieldRoute>} />

          {/* Field routes — logged-in non-super_admin (admin, event_manager, verifier) */}
          <Route path="/verify"  element={<FieldRoute><VerifyPage /></FieldRoute>} />
          {/* Any logged-in user: verifiers see their own scans, admins/super_admin inspect activity */}
          <Route path="/history" element={<ProtectedRoute><VerificationHistoryPage /></ProtectedRoute>} />

          {/* Admin only (admin + super_admin) */}
          <Route path="/dashboard" element={<AdminRoute><DashboardPage /></AdminRoute>} />
          <Route path="/admin"  element={<AdminRoute><AdminPage /></AdminRoute>} />
          <Route path="/users"  element={<AdminRoute><UsersPage /></AdminRoute>} />

          {/* Operational routes — admin or event_manager only (NOT super_admin) */}
          <Route path="/events"     element={<OperationalRoute><EventsPage /></OperationalRoute>} />
          <Route path="/events/:id" element={<OperationalRoute><EventDetailPage /></OperationalRoute>} />
          <Route path="/create"     element={<OperationalRoute><CreatePage /></OperationalRoute>} />
          <Route path="/import"     element={<OperationalRoute><ImportPage /></OperationalRoute>} />
          {/* Every guest across the events this user can open — same scope as /events */}
          <Route path="/contacts"   element={<OperationalRoute><GuestContactsPage /></OperationalRoute>} />
        </Routes>
  );

  return (
    <>
      {noNav ? (
        <>
          {/* public pages keep their original photo background */}
          <div className="bg" aria-hidden="true" />
          <main>{routes}</main>
        </>
      ) : (
        <AppLayout>{routes}</AppLayout>
      )}
      {/* the staff app install prompt is not shown on the public landing page */}
      {pathname !== '/' && <InstallPrompt />}
    </>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
