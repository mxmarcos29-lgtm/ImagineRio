import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import LandingPage from './pages/LandingPage';
import MapPage from './pages/MapPage';
import ProfilePage from './pages/ProfilePage';
import PlacePage from './pages/PlacePage';
import DirectoryPage from './pages/DirectoryPage';
import AboutPage from './pages/AboutPage';
import LoginPage from './pages/LoginPage';
import AccountPage from './pages/AccountPage';
import { ForgotPage, ResetPage } from './pages/PasswordPages';
import PrivacyPage from './pages/PrivacyPage';
import DataPage from './pages/DataPage';
import NotFound from './pages/NotFound';
import Spinner from './components/Spinner';

// Carregadas sob demanda, para não pesar na primeira visita.
const StatsPage = lazy(() => import('./pages/StatsPage'));
const ComparePage = lazy(() => import('./pages/ComparePage'));
const AdminApp = lazy(() => import('./admin/AdminApp'));

export default function App() {
  const { pathname } = useLocation();
  const isMap = pathname.startsWith('/mapa');
  useEffect(() => {
    if (!isMap) window.scrollTo(0, 0);
  }, [pathname, isMap]);
  return (
    <div className={`app ${isMap ? 'app--map' : ''}`}>
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <Header />
      <main id="conteudo" className="app__main">
        <Suspense fallback={<Spinner label="Carregando…" />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/mapa" element={<MapPage />} />
            <Route path="/perfil/:id" element={<ProfilePage />} />
            <Route path="/local/:id" element={<PlacePage />} />
            <Route path="/pessoas" element={<DirectoryPage />} />
            <Route path="/estatisticas" element={<StatsPage />} />
            <Route path="/comparar" element={<ComparePage />} />
            <Route path="/dados" element={<DataPage />} />
            <Route path="/sobre" element={<AboutPage />} />
            <Route path="/entrar" element={<LoginPage />} />
            <Route path="/recuperar-senha" element={<ForgotPage />} />
            <Route path="/nova-senha" element={<ResetPage />} />
            <Route path="/privacidade" element={<PrivacyPage />} />
            <Route path="/conta" element={<AccountPage />} />
            <Route path="/admin/*" element={<AdminApp />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      {!isMap && <Footer />}
    </div>
  );
}
