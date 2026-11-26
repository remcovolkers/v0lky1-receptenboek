import { useEffect, useRef } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Header } from './components/Header';
import { PantryDrawer } from './components/PantryDrawer';
import { SyncPairingModal } from './components/SyncPairingModal';
import { PantryProvider, usePantry } from './context/PantryContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RecipeDetailPage } from './pages/RecipeDetailPage';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

function RecipeDetailRoute() {
  const { id } = useParams<{ id: string }>();
  return <RecipeDetailPage key={id ?? 'missing'} />;
}

function AppShell() {
  const pantryTriggerRef = useRef<HTMLButtonElement | null>(null);
  const { isDark, toggleTheme } = useTheme();
  const {
    activeCount,
    isDefault,
    syncStatus,
    isDrawerOpen,
    drawerReturnFocusRef,
    openPantryDrawer,
    closePantryDrawer,
  } = usePantry();

  return (
    <div className="app-shell">
      <Header
        activePantryCount={activeCount}
        isCustomPantry={!isDefault}
        syncStatus={syncStatus}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onOpenPantry={() =>
          openPantryDrawer({
            initialFilter: 'all',
            returnFocusRef: pantryTriggerRef,
          })
        }
        pantryTriggerRef={pantryTriggerRef}
      />

      <main id="main-content" className="main-content" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/recept/:id" element={<RecipeDetailRoute />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <span>Persoonlijk digitaal receptenboek</span>
          <span>Koken vanaf de basis · Alle maten in metrische eenheden</span>
        </div>
      </footer>

      <PantryDrawer
        isOpen={isDrawerOpen}
        onClose={closePantryDrawer}
        returnFocusRef={drawerReturnFocusRef ?? pantryTriggerRef}
      />

      <SyncPairingModal />
    </div>
  );
}

export function App() {
  const routerBase = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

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
