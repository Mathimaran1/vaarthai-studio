import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './index.css';
import { registerCaptionFonts, useSystemFonts, useUserFonts } from './lib/fonts';
import Home from './pages/Home';
import Upload from './pages/Upload';
import Editor from './pages/Editor';
import Settings from './pages/Settings';

registerCaptionFonts();
// Dev-only handle for end-to-end checks (scripts/check-*.mjs). Not present in production builds.
if (import.meta.env.DEV) {
  void Promise.all([import('./store/projectStore'), import('./store/editorStore')]).then(([ps, es]) => {
    (window as unknown as { __vs: unknown }).__vs = { project: ps.useProjectStore, editor: es.useEditor };
  });
}
void useUserFonts.getState().load();
void useSystemFonts.getState().load();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/new" element={<Upload />} />
        <Route path="/editor/:id" element={<Editor />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
