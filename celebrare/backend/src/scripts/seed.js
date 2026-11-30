import { config } from '../config/env.js';
import {
  SEED_BANK_ACCOUNTS,
  SEED_EVENTS,
  SEED_PHOTOGRAPHERS,
  SEED_PHOTOS,
} from '../db/seedData.js';
import { supabase } from '../db/supabase.js';

async function seed() {
  if (!config.isSupabaseConfigured || !supabase) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment.');
    process.exit(1);
  }

  console.log('Seeding photographers...');
  const { error: pErr } = await supabase
    .from('photographers')
    .upsert(SEED_PHOTOGRAPHERS, { onConflict: 'id' });
  if (pErr) throw pErr;

  console.log('Seeding bank_accounts...');
  const { error: bErr } = await supabase
    .from('bank_accounts')
    .upsert(SEED_BANK_ACCOUNTS, { onConflict: 'id' });
  if (bErr) throw bErr;

  console.log('Seeding events...');
  const { error: eErr } = await supabase
    .from('events')
    .upsert(SEED_EVENTS, { onConflict: 'id' });
  if (eErr) throw eErr;

  console.log('Seeding photos...');
  const { error: phErr } = await supabase
    .from('photos')
    .upsert(SEED_PHOTOS, { onConflict: 'id' });
  if (phErr) throw phErr;

  console.log('Done! Seeded 2 photographers, 2 bank accounts, 2 events, and 12 photos.');
}

seed().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
