import { createApp } from './app.js';
import { config } from './config/env.js';
import { store } from './db/store.js';

const app = createApp();

app.listen(config.port, () => {
  console.log(`Celebrare API listening on http://localhost:${config.port}`);
  console.log(`Persistence mode: ${store.mode.toUpperCase()}`);
  if (!config.isSupabaseConfigured) {
    if (config.supabaseConfigWarning) {
      console.warn(`[Supabase Config Notice] ${config.supabaseConfigWarning}`);
    }
    console.log(
      'Running with seeded local demo store (2 photographers, 2 events). Configure HTTPS SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in .env for Supabase PostgreSQL & Storage.'
    );
  }
});
