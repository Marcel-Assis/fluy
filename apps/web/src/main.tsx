import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { passwordPath, portalPath } from './link.ts';
import '@fontsource-variable/instrument-sans';
import './style.css';

const root = document.getElementById('root');
if (!root) throw new Error('Elemento raiz ausente.');
// Cada página carrega só o próprio código: o tutor não baixa as telas da equipe.
const Page = location.pathname === portalPath
  ? lazy(async () => ({ default: (await import('./portal/Portal.tsx')).Portal }))
  : location.pathname === passwordPath
    ? lazy(async () => ({ default: (await import('./shell/NewPassword.tsx')).NewPassword }))
    : lazy(async () => ({ default: (await import('./shell/Shell.tsx')).Shell }));
createRoot(root).render(<StrictMode><Suspense><Page /></Suspense></StrictMode>);
