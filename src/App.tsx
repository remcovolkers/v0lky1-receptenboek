import { useEffect, useRef } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { BottomNav } from './components/BottomNav';
import { Header } from './components/Header';
import { PantryDrawer } from './components/PantryDrawer';
import { RecipeCoachDrawer } from './components/RecipeCoachDrawer';
import { SyncPairingModal } from './components/SyncPairingModal';
import { PantryProvider, usePantry } from './context/PantryContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { useVisualViewportSync } from './hooks/useVisualViewportSync';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PantryPage } from './pages/PantryPage';
import { RecipeDetailPage } from './pages/RecipeDetailPage';
import { ShoppingListPage } from './pages/ShoppingListPage';
import { getRouterBasename } from './utils/basePath';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    const main = document.getElementById('main-content');
    if (main && typeof main.scrollTo === 'function') {
      main.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

function RecipeDetailRoute() {
  const { id } = useParams<{ id: string }>();
  return <RecipeDetailPage key={id ?? 'missing'} />;
}

function AppShell() {
  useVisualViewportSync();
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const { isDark, toggleTheme } = useTheme();
  const {
    activeCount,
    syncStatus,
    shoppingListEntryCount,
    shoppingListBadgeCount,
    isDrawerOpen,
    drawerReturnFocusRef,
    openPantryDrawer,
    closePantryDrawer,
  } = usePantry();

  return (
    <div className="app-shell">
      <Header
        activePantryCount={activeCount}
        shoppingListCount={shoppingListBadgeCount}
        shoppingListEntryCount={shoppingListEntryCount}
        syncStatus={syncStatus}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onOpenSettings={() =>
          openPantryDrawer({
            initialView: 'sync',
            returnFocusRef: settingsTriggerRef,
          })
        }
        settingsTriggerRef={settingsTriggerRef}
      />

      <main id="main-content" className="main-content" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/boodschappen" element={<ShoppingListPage />} />
          <Route path="/voorraad" element={<PantryPage />} />
          <Route
            path="/recept/honing-mosterd-glaze"
            element={<Navigate to="/recept/beenham-honing-mosterd-glaze" replace />}
          />
          <Route path="/recept/:id" element={<RecipeDetailRoute />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <span>Receptenboek · Koken vanaf de basis</span>
          <span>Alle maten in metrische eenheden</span>
        </div>
      </footer>

      <BottomNav shoppingListCount={shoppingListBadgeCount} />

      <PantryDrawer
        isOpen={isDrawerOpen}
        onClose={closePantryDrawer}
        returnFocusRef={drawerReturnFocusRef ?? settingsTriggerRef}
      />

      <RecipeCoachDrawer />

      <SyncPairingModal />
    </div>
  );
}

export function App() {
  const routerBase = getRouterBasename(import.meta.env.BASE_URL);

  return (
    <BrowserRouter basename={routerBase}>
      <ThemeProvider>
        <PantryProvider>
          <ScrollToTop />
          <AppShell />
        </PantryProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}

export default App;
