import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { initCmsRealtimeEngine } from './cms/cmsState';
import './index.css';

// Start fetching authoritative Supabase content & Realtime immediately before first paint
initCmsRealtimeEngine();

createRoot(document.getElementById('root')!).render(<App />);
