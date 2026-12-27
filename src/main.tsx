import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { SuperAdminPortal } from './components/admin/SuperAdminPortal.tsx';
import './index.css';

const isSeparateSuperAdmin =
  window.location.pathname.startsWith('/super-admin') ||
  new URLSearchParams(window.location.search).get('portal') === 'super-admin';

createRoot(document.getElementById('root')!).render(
  isSeparateSuperAdmin ? <SuperAdminPortal /> : <App />,
);
