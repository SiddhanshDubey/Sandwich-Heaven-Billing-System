import {
  Archive,
  BarChart3,
  Coffee,
  LogOut,
  ReceiptText,
  Settings,
  ShoppingCart,
  Tags,
  UtensilsCrossed
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const cashierLinks = [
  { to: '/pos', label: 'Billing', icon: ShoppingCart },
  { to: '/bills', label: 'Bill history', icon: ReceiptText }
];
const adminLinks = [
  { to: '/pos', label: 'Billing', icon: ShoppingCart },
  { to: '/menu', label: 'Menu items', icon: UtensilsCrossed },
  { to: '/categories', label: 'Categories', icon: Tags },
  { to: '/bills', label: 'Bill history', icon: ReceiptText },
  { to: '/reports', label: 'Sales reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/backup', label: 'Backup & restore', icon: Archive }
];

export function AppShell() {
  const { user, logout } = useAuth();
  const links = user?.role === 'admin' ? adminLinks : cashierLinks;
  const initials = user?.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() ?? 'CG';

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Main navigation">
        <div className="brand-lockup">
          <div className="brand-mark"><Coffee size={21} strokeWidth={2.2} /></div>
          <div className="brand-copy"><strong>Common Ground</strong><span>CAFE POS</span></div>
        </div>

        <p className="nav-section-label">WORKSPACE</p>
        <nav className="sidebar-nav">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/pos'}
              className={({ isActive }) => `nav-link ${isActive ? 'nav-link-active' : ''}`}
              title={label}
            >
              <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
              <span>{label}</span>
              {to === '/pos' && <span className="nav-live-dot" aria-label="Active" />}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="offline-card">
            <span className="offline-indicator" />
            <div><strong>Ready for service</strong><span>Local data · works offline</span></div>
          </div>
          <div className="sidebar-footnote">A little care in every cup.</div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-status">
            <span className="status-check"><span className="online-dot" /> IndexedDB · offline-ready</span>
            <span className="topbar-divider" />
            <span className="topbar-date">{new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}</span>
          </div>
          <div className="topbar-user">
            <div className="user-avatar" aria-hidden="true">{initials}</div>
            <div className="user-info"><strong>{user?.name}</strong><span>{user?.role === 'admin' ? 'Administrator' : 'Cashier'}</span></div>
            <button type="button" className="icon-button logout-button" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={17} /></button>
          </div>
        </header>
        <main className="page-content" id="main-content"><Outlet /></main>
      </div>
    </div>
  );
}
