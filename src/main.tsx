import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/global.css';
import './styles/print.css';
import { App } from './App';
import { installBasePathTrailingSlashGuard } from './utils/basePath';

installBasePathTrailingSlashGuard(import.meta.env.BASE_URL);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
