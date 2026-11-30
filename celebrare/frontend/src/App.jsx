import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { api } from './api/client.js';
import { Navbar } from './components/Navbar.jsx';
import { CheckoutPage } from './pages/CheckoutPage.jsx';
import { EventGalleryPage } from './pages/EventGalleryPage.jsx';
import { GalleryIndexPage } from './pages/GalleryIndexPage.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { StudioDashboardPage } from './pages/StudioDashboardPage.jsx';

export default function App() {
  const [storageMode, setStorageMode] = useState('');

  useEffect(() => {
    api
      .getHealth()
      .then((data) => setStorageMode(data.storageMode || 'demo'))
      .catch(() => {});
  }, []);

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#FAFBFE] text-navy-900">
        <Navbar storageMode={storageMode} />
        <main>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/gallery" element={<GalleryIndexPage />} />
            <Route path="/gallery/:slug" element={<EventGalleryPage />} />
            <Route path="/checkout/:paymentReference" element={<CheckoutPage />} />
            <Route path="/studio" element={<StudioDashboardPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
