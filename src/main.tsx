import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Temporary Animation Lab route: open the app with ?lab to preview Plus / Pro / Ultra.
const AnimationLab = lazy(() => import('./anim').then((m) => ({ default: m.AnimationLab })));
const showLab = new URLSearchParams(window.location.search).has('lab');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {showLab ? (
      <Suspense fallback={<div style={{ color: '#e5e2d9', padding: 24 }}>Loading Animation Lab…</div>}>
        <AnimationLab />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
