import { AppProvider, useApp } from './core/store';
import { exerciseRoutes } from './exercises-wiring';
import { Link, Router, useHashPath, type RouteDef } from './router';
import { Home } from './screens/Home';
import { Placement } from './screens/Placement';
import { SettingsScreen } from './screens/Settings';
import { Study } from './screens/Study';

const coreRoutes: RouteDef[] = [
  { path: '/', render: () => <Home /> },
  { path: '/study', render: () => <Study /> },
  { path: '/settings', render: () => <SettingsScreen /> },
];

// WP4: exercise routes are added in src/exercises-wiring.tsx, not here.
const routes: RouteDef[] = [...coreRoutes, ...exerciseRoutes];

function NotFound() {
  return (
    <main className="page not-found">
      <h1>Page not found</h1>
      <p className="muted">This address does not lead anywhere on the site.</p>
      <Link to="/" className="button primary wide">Go to home</Link>
    </main>
  );
}

function Shell() {
  const { settings } = useApp();
  const path = useHashPath();
  // First visit: the placement check comes first. Settings stays reachable
  // so a learner can import an exported log instead.
  if (!settings.placementDone && path !== '/settings') return <Placement />;
  return <Router routes={routes} fallback={<NotFound />} />;
}

export function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
