import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Header } from './components/Header';
import { PantryDrawer } from './components/PantryDrawer';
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

export function App() {
  const [isPantryOpen, setIsPantryOpen] = useState(false);
  const pantryTriggerRef = useRef<HTMLButtonElement | null>(null);
  const routerBase = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

  const openPantry = useCallback(() => setIsPantryOpen(true), []);
  const closePantry = useCallback(() => setIsPantryOpen(false), []);

  return (
    <BrowserRouter basename={routerBase}>
      <ScrollToTop />
      <div className="app-shell">
        <Header
          onOpenPantry={openPantry}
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
          isOpen={isPantryOpen}
          onClose={closePantry}
          returnFocusRef={pantryTriggerRef}
        />
      </div>
    </BrowserRouter>
  );
}

export default App;
