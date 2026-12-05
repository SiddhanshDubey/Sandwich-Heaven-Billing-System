import { lazy, Suspense, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { LoadingState } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { initializeDatabase } from './lib/database';
import { ToastProvider } from './components/ToastProvider';

const BackupPage = lazy(() => import('./pages/BackupPage').then((module) => ({ default: module.BackupPage })));
const BillsPage = lazy(() => import('./pages/BillsPage').then((module) => ({ default: module.BillsPage })));
const CategoriesPage = lazy(() => import('./pages/CategoriesPage').then((module) => ({ default: module.CategoriesPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((module) => ({ default: module.LoginPage })));
const MenuPage = lazy(() => import('./pages/MenuPage').then((module) => ({ default: module.MenuPage })));
const PosPage = lazy(() => import('./pages/PosPage').then((module) => ({ default: module.PosPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((module) => ({ default: module.ReportsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })));

function DatabaseGate() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    initializeDatabase().then(() => setStatus('ready')).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'The local database could not be opened.');
      setStatus('error');
    });
  }, []);

  if (status === 'loading') return <div className="app-loading"><LoadingState label="Opening your local cafe workspace…" /></div>;
  if (status === 'error') return <div className="app-loading"><div className="fatal-error"><h1>Could not open local data</h1><p>{error}</p><button className="button button-secondary" onClick={() => window.location.reload()}>Try again</button></div></div>;

  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <Suspense fallback={<div className="app-loading"><LoadingState label="Opening this workspace…" /></div>}>
            <Routes>
              <Route path="/login" element={<LoginRoute />} />
              <Route element={<RequireLogin />}>
                <Route element={<AppShell />}>
                  <Route index element={<Navigate to="/pos" replace />} />
                  <Route path="pos" element={<PosPage />} />
                  <Route path="bills" element={<BillsPage />} />
                  <Route element={<RequireAdmin />}>
                    <Route path="menu" element={<MenuPage />} />
                    <Route path="categories" element={<CategoriesPage />} />
                    <Route path="reports" element={<ReportsPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="backup" element={<BackupPage />} />
                  </Route>
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

function RequireLogin() {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <div className="app-loading"><LoadingState label="Restoring your session…" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

function RequireAdmin() {
  const { user } = useAuth();
  return user?.role === 'admin' ? <Outlet /> : <Navigate to="/pos" replace />;
}

function LoginRoute() {
  const { user, ready } = useAuth();
  if (ready && user) return <Navigate to="/pos" replace />;
  return <LoginPage />;
}

export default function App() {
  return <DatabaseGate />;
}
