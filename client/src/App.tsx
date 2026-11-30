import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import Header from './components/Header';
import MapPage from './pages/MapPage';
import ProfilePage from './pages/ProfilePage';
import DirectoryPage from './pages/DirectoryPage';
import AboutPage from './pages/AboutPage';
import NotFound from './pages/NotFound';
import Spinner from './components/Spinner';

// A área administrativa é carregada sob demanda (não pesa para o público).
const AdminApp = lazy(() => import('./admin/AdminApp'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!pathname.startsWith('/mapa') && pathname !== '/') window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  const { pathname } = useLocation();
  const isMap = pathname === '/' || pathname.startsWith('/mapa');
  return (
    <div className={`app ${isMap ? 'app--map' : ''}`}>
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <ScrollToTop />
      <Header />
      <main id="conteudo" className="app__main">
        <Suspense fallback={<Spinner label="Carregando…" />}>
          <Routes>
            <Route path="/" element={<MapPage />} />
            <Route path="/mapa" element={<MapPage />} />
            <Route path="/perfil/:id" element={<ProfilePage />} />
            <Route path="/pessoas" element={<DirectoryPage />} />
            <Route path="/sobre" element={<AboutPage />} />
            <Route path="/admin/*" element={<AdminApp />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
