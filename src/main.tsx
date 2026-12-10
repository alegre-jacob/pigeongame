import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import DevHarness from './ui/DevHarness.tsx';

const params = new URLSearchParams(location.search);
const devGame = params.get('game');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {devGame ? <DevHarness id={devGame} seed={Number(params.get('seed') ?? 123) >>> 0} /> : <App />}
  </StrictMode>,
);
