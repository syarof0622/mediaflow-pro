import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

import { loadRuntimeConfig, getRuntimeConfig } from './lib/runtimeConfig';
import { initSupabase } from './lib/supabase';
import { triggerChunkReloadOnce } from './lib/lazyWithRetry';
import { startI18n } from './i18n';

// Automatically recover from stale lazy chunks after a new deployment
window.addEventListener('vite:preloadError', (event) => {
  if (triggerChunkReloadOnce()) {
    event.preventDefault();
  }
});


// Bootstrap the application
const bootstrap = async () => {
  document.documentElement.dataset.build = '20261203b';
  await startI18n();
  const isConfigLoaded = await loadRuntimeConfig();
  
  // @ts-ignore
  if (!window._reactRoot) {
    // @ts-ignore
    window._reactRoot = createRoot(document.getElementById('root')!);
  }
  // @ts-ignore
  const root = window._reactRoot;

  if (!isConfigLoaded) {
    const { OnboardingWizard } = await import('./components/setup/OnboardingWizard');
    root.render(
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

  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
};

bootstrap();
