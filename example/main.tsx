import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@thoughtleader/scroll-rocket/styles.css';
import './example.css';
import { Demo } from './Demo';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Demo />
  </StrictMode>,
);
