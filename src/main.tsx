import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

import { loadRuntimeConfig, getRuntimeConfig } from './lib/runtimeConfig';
import { initSupabase } from './lib/supabase';
import { OnboardingWizard } from './components/setup/OnboardingWizard';

// Bootstrap the application
const bootstrap = async () => {
  const isConfigLoaded = await loadRuntimeConfig();
  
  if (!isConfigLoaded) {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <OnboardingWizard />
      </StrictMode>
    );
    return;
  }

  // Initialize Supabase with the loaded config
  const config = getRuntimeConfig();
  if (config) {
    initSupabase(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
};

bootstrap();
// Cache buster: Thu Jul  9 12:44:13 WIB 2026
console.log('Cache Buster: 1783575870');
