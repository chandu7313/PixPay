import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config/env.js';
import {
  SEED_BANK_ACCOUNTS,
  SEED_EVENTS,
  SEED_PHOTOGRAPHERS,
  SEED_PHOTOS,
} from './seedData.js';
import { supabase } from './supabase.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_PRIVATE_UPLOADS_DIR = process.env.VERCEL
  ? '/tmp/celebrare-uploads/private-originals'
  : path.resolve(__dirname, '../../uploads/private-originals');
const LOCAL_PUBLIC_PREVIEWS_DIR = process.env.VERCEL
  ? '/tmp/celebrare-uploads/public-previews'
  : path.resolve(__dirname, '../../uploads/public-previews');

const demoState = {
  photographers: structuredClone(SEED_PHOTOGRAPHERS),
  bankAccounts: structuredClone(SEED_BANK_ACCOUNTS),
  events: structuredClone(SEED_EVENTS),
  photos: structuredClone(SEED_PHOTOS),
  guests: [],
  paymentRequests: [],
  bankTransactions: [],
  photoEntitlements: [],
};

// Simple async mutex to serialize concurrent verification in demo mode
let demoLock = Promise.resolve();
function withDemoLock(task) {
  const run = demoLock.then(task, task);
  demoLock = run.catch(() => {});
  return run;
}

function sanitizePhotoForGuest(photo, eventPricePaise) {
  return {
    id: photo.id,
    event_id: photo.event_id,
    photographer_id: photo.photographer_id,
    title: photo.title,
    file_name: photo.file_name,
    mime_type: photo.mime_type,
    width: photo.width,
    height: photo.height,
    file_size_bytes: photo.file_size_bytes,
    price_paise: photo.price_paise ?? eventPricePaise,
    preview_url: photo.preview_url,
    capture_label: photo.capture_label,
    created_at: photo.created_at,
  };
}

function assertNoSupabaseError(error, context, duplicateMessage) {
  if (!error) return;
  if (error.code === '23505') {
    const err = new Error(duplicateMessage || `${context}: duplicate unique value`);
    err.statusCode = 409;
    throw err;
  }
  const err = new Error(`${context}: ${error.message}`);
  err.statusCode = 500;
  err.details = error;
  throw err;
}

function enrichPhotographer(p, bankAccounts, events, photos, payments) {
  const accounts = bankAccounts.filter((b) => b.photographer_id === p.id);
  const primaryBank = accounts.find((b) => b.is_primary) || accounts[0] || null;
  const pEvents = events.filter((e) => e.photographer_id === p.id);
  const pPhotos = photos.filter((ph) => ph.photographer_id === p.id);
  const pPayments = payments.filter((pr) => pr.photographer_id === p.id && pr.status === 'SUCCESS');

  return {
    ...p,
    upi_id: primaryBank?.upi_id || '',
    bank_alert_email: primaryBank?.bank_alert_email || p.email,
    bank_account: primaryBank,
    bank_accounts: accounts,
    event_count: pEvents.length,
    photo_count: pPhotos.length,
    verified_sales_count: pPayments.length,
    total_revenue_paise: pPayments.reduce((sum, pr) => sum + pr.amount_paise, 0),
  };
}

export const store = {
  mode: config.isSupabaseConfigured ? 'supabase' : 'demo',

  async listPhotographers() {
    if (!config.isSupabaseConfigured) {
      return demoState.photographers.map((p) =>
        enrichPhotographer(
          p,
          demoState.bankAccounts,
          demoState.events,
          demoState.photos,
          demoState.paymentRequests
        )
      );
    }

    const [
      { data: photographers, error: pErr },
      { data: bankAccounts, error: bErr },
      { data: events },
      { data: photos },
      { data: payments },
    ] = await Promise.all([
      supabase.from('photographers').select('*').order('created_at', { ascending: true }),
      supabase.from('bank_accounts').select('*'),
      supabase.from('events').select('id, photographer_id'),
      supabase.from('photos').select('id, photographer_id'),
      supabase
        .from('payment_requests')
        .select('id, photographer_id, amount_paise, status')
        .eq('status', 'SUCCESS'),
    ]);

    assertNoSupabaseError(pErr, 'Failed to load photographers');
    assertNoSupabaseError(bErr, 'Failed to load bank accounts');

    return (photographers || []).map((p) =>
      enrichPhotographer(p, bankAccounts || [], events || [], photos || [], payments || [])
    );
  },

  async getPhotographerById(id) {
    if (!config.isSupabaseConfigured) {
      const p = demoState.photographers.find((ph) => ph.id === id);
      if (!p) return null;
      return enrichPhotographer(
        p,
        demoState.bankAccounts,
        demoState.events,
        demoState.photos,
        demoState.paymentRequests
      );
    }

    const [{ data: p, error: pErr }, { data: accounts, error: bErr }] = await Promise.all([
      supabase.from('photographers').select('*').eq('id', id).maybeSingle(),
      supabase.from('bank_accounts').select('*').eq('photographer_id', id),
    ]);
    assertNoSupabaseError(pErr, 'Failed to fetch photographer');
    assertNoSupabaseError(bErr, 'Failed to fetch photographer bank accounts');
    if (!p) return null;

    return enrichPhotographer(p, accounts || [], [], [], []);
  },

  async createPhotographer({
    fullName,
    studioName,
    email,
    upiId,
    bankAlertEmail,
    bankName,
    accountLast4,
    city,
    bio,
  }) {
    const normalizedEmail = email.toLowerCase();
    const normalizedUpi = upiId.trim();
    const alertEmail = (bankAlertEmail || normalizedEmail).toLowerCase();

    if (!config.isSupabaseConfigured) {
      if (demoState.photographers.some((p) => p.email.toLowerCase() === normalizedEmail)) {
        const err = new Error('A photographer with this email already exists');
        err.statusCode = 409;
        throw err;
      }
      if (demoState.bankAccounts.some((b) => b.upi_id.toLowerCase() === normalizedUpi.toLowerCase())) {
        const err = new Error('This UPI ID is already registered to another studio');
        err.statusCode = 409;
        throw err;
      }

      const photographer = {
        id: crypto.randomUUID(),
        full_name: fullName,
        studio_name: studioName,
        email: normalizedEmail,
        city: city || '',
        bio: bio || '',
        created_at: new Date().toISOString(),
      };
      const bankAccount = {
        id: crypto.randomUUID(),
        photographer_id: photographer.id,
        upi_id: normalizedUpi,
        account_holder_name: fullName,
        bank_name: bankName || 'UPI Linked Bank',
        account_last4: accountLast4 || null,
        bank_alert_email: alertEmail,
        is_primary: true,
        created_at: new Date().toISOString(),
      };
      demoState.photographers.push(photographer);
      demoState.bankAccounts.push(bankAccount);
      return enrichPhotographer(photographer, [bankAccount], [], [], []);
    }

    const { data: photographer, error: pErr } = await supabase
      .from('photographers')
      .insert({
        full_name: fullName,
        studio_name: studioName,
        email: normalizedEmail,
        city: city || null,
        bio: bio || null,
      })
      .select()
      .single();

    assertNoSupabaseError(pErr, 'Failed to register photographer', 'A photographer with this email already exists');

    const { data: bankAccount, error: bErr } = await supabase
      .from('bank_accounts')
      .insert({
        photographer_id: photographer.id,
        upi_id: normalizedUpi,
        account_holder_name: fullName,
        bank_name: bankName || 'UPI Linked Bank',
        account_last4: accountLast4 || null,
        bank_alert_email: alertEmail,
        is_primary: true,
      })
      .select()
      .single();

    if (bErr) {
      await supabase.from('photographers').delete().eq('id', photographer.id);
      assertNoSupabaseError(bErr, 'Failed to save photographer UPI account', 'This UPI ID is already registered');
    }

    return enrichPhotographer(photographer, [bankAccount], [], [], []);
  },

  async updatePhotographerAndBank(id, { profileUpdates, bankUpdates }) {
    if (!config.isSupabaseConfigured) {
      const idx = demoState.photographers.findIndex((p) => p.id === id);
      if (idx === -1) return null;
      if (Object.keys(profileUpdates).length > 0) {
        demoState.photographers[idx] = { ...demoState.photographers[idx], ...profileUpdates };
      }

      if (Object.keys(bankUpdates).length > 0) {
        const bIdx = demoState.bankAccounts.findIndex(
          (b) => b.photographer_id === id && b.is_primary
        );
        if (bIdx !== -1) {
          if (
            bankUpdates.upi_id &&
            demoState.bankAccounts.some(
              (b, i) => i !== bIdx && b.upi_id.toLowerCase() === bankUpdates.upi_id.toLowerCase()
            )
          ) {
            const err = new Error('This UPI ID is already registered to another studio');
            err.statusCode = 409;
            throw err;
          }
          demoState.bankAccounts[bIdx] = { ...demoState.bankAccounts[bIdx], ...bankUpdates };
        }
      }
      return this.getPhotographerById(id);
    }

    if (Object.keys(profileUpdates).length > 0) {
      const { error } = await supabase
        .from('photographers')
        .update(profileUpdates)
        .eq('id', id);
      assertNoSupabaseError(error, 'Failed to update photographer profile');
    }

    if (Object.keys(bankUpdates).length > 0) {
      const { error } = await supabase
        .from('bank_accounts')
        .update(bankUpdates)
        .eq('photographer_id', id)
        .eq('is_primary', true);
      assertNoSupabaseError(error, 'Failed to update photographer UPI details', 'This UPI ID is already registered');
    }

    return this.getPhotographerById(id);
  },

  async saveBankAccount(photographerId, { upiId, accountHolderName, bankName, accountLast4, bankAlertEmail, isPrimary = true }) {
    if (!config.isSupabaseConfigured) {
      if (isPrimary) {
        for (const acc of demoState.bankAccounts) {
          if (acc.photographer_id === photographerId) acc.is_primary = false;
        }
      }
      const existingIdx = demoState.bankAccounts.findIndex(
        (b) => b.photographer_id === photographerId && b.upi_id.toLowerCase() === upiId.toLowerCase()
      );
      if (existingIdx !== -1) {
        demoState.bankAccounts[existingIdx] = {
          ...demoState.bankAccounts[existingIdx],
          account_holder_name: accountHolderName,
          bank_name: bankName || demoState.bankAccounts[existingIdx].bank_name,
          account_last4: accountLast4 || demoState.bankAccounts[existingIdx].account_last4,
          bank_alert_email: bankAlertEmail.toLowerCase(),
          is_primary: isPrimary,
        };
        return demoState.bankAccounts[existingIdx];
      }

      const created = {
        id: crypto.randomUUID(),
        photographer_id: photographerId,
        upi_id: upiId,
        account_holder_name: accountHolderName,
        bank_name: bankName || 'UPI Linked Bank',
        account_last4: accountLast4 || null,
        bank_alert_email: bankAlertEmail.toLowerCase(),
        is_primary: isPrimary,
        created_at: new Date().toISOString(),
      };
      demoState.bankAccounts.push(created);
      return created;
    }

    if (isPrimary) {
      await supabase
        .from('bank_accounts')
        .update({ is_primary: false })
        .eq('photographer_id', photographerId);
    }

    const { data, error } = await supabase
      .from('bank_accounts')
      .upsert(
        {
          photographer_id: photographerId,
          upi_id: upiId,
          account_holder_name: accountHolderName,
          bank_name: bankName || 'UPI Linked Bank',
          account_last4: accountLast4 || null,
          bank_alert_email: bankAlertEmail.toLowerCase(),
          is_primary: isPrimary,
        },
        { onConflict: 'photographer_id,upi_id' }
      )
      .select()
      .single();

    assertNoSupabaseError(error, 'Failed to save bank account', 'This UPI ID is already registered');
    return data;
  },

  async listEvents({ photographerId } = {}) {
    if (!config.isSupabaseConfigured) {
      const filtered = photographerId
        ? demoState.events.filter((e) => e.photographer_id === photographerId)
        : demoState.events.filter((e) => e.is_published);

      return filtered.map((ev) => {
        const photographer = demoState.photographers.find((p) => p.id === ev.photographer_id);
        const bank = demoState.bankAccounts.find((b) => b.id === ev.bank_account_id);
        const photos = demoState.photos.filter((ph) => ph.event_id === ev.id);
        return {
          ...ev,
          photographer: photographer
            ? {
                id: photographer.id,
                full_name: photographer.full_name,
                studio_name: photographer.studio_name,
                upi_id: bank?.upi_id || '',
                city: photographer.city,
              }
            : null,
          photo_count: photos.length,
          cover_preview_url: ev.cover_preview_url || photos[0]?.preview_url || null,
        };
      });
    }

    let query = supabase
      .from('events')
      .select(
        '*, photographer:photographers(id, full_name, studio_name, city), bank_account:bank_accounts(id, upi_id, bank_alert_email)'
      )
      .order('event_date', { ascending: false });

    if (photographerId) {
      query = query.eq('photographer_id', photographerId);
    } else {
      query = query.eq('is_published', true);
    }

    const [{ data: events, error: eErr }, { data: photos }] = await Promise.all([
      query,
      supabase.from('photos').select('id, event_id, preview_url'),
    ]);
    assertNoSupabaseError(eErr, 'Failed to list events');

    return (events || []).map((ev) => {
      const evPhotos = (photos || []).filter((ph) => ph.event_id === ev.id);
      return {
        ...ev,
        photographer: ev.photographer
          ? {
              ...ev.photographer,
              upi_id: ev.bank_account?.upi_id || '',
            }
          : null,
        photo_count: evPhotos.length,
        cover_preview_url: ev.cover_preview_url || evPhotos[0]?.preview_url || null,
      };
    });
  },

  async getEventWithPhotos(slugOrId) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      slugOrId
    );

    if (!config.isSupabaseConfigured) {
      const ev = demoState.events.find((e) => (isUuid ? e.id === slugOrId : e.slug === slugOrId));
      if (!ev) return null;
      const photographer = demoState.photographers.find((p) => p.id === ev.photographer_id);
      const bank = demoState.bankAccounts.find((b) => b.id === ev.bank_account_id);
      const photos = demoState.photos
        .filter((ph) => ph.event_id === ev.id)
        .map((ph) => sanitizePhotoForGuest(ph, ev.price_per_photo_paise));
      return {
        ...ev,
        photographer: photographer
          ? { ...photographer, upi_id: bank?.upi_id || '', bank_alert_email: bank?.bank_alert_email }
          : null,
        bank_account: bank || null,
        photographs: photos,
      };
    }

    const { data: ev, error: eErr } = await supabase
      .from('events')
      .select(
        '*, photographer:photographers(id, full_name, studio_name, city, bio), bank_account:bank_accounts(id, upi_id, account_holder_name, bank_alert_email)'
      )
      .eq(isUuid ? 'id' : 'slug', slugOrId)
      .maybeSingle();

    assertNoSupabaseError(eErr, 'Failed to load event');
    if (!ev) return null;

    const { data: photos, error: phErr } = await supabase
      .from('photos')
      .select('*')
      .eq('event_id', ev.id)
      .order('created_at', { ascending: true });

    assertNoSupabaseError(phErr, 'Failed to load event photographs');
    return {
      ...ev,
      photographer: ev.photographer
        ? {
            ...ev.photographer,
            upi_id: ev.bank_account?.upi_id || '',
            bank_alert_email: ev.bank_account?.bank_alert_email || '',
          }
        : null,
      photographs: (photos || []).map((ph) => sanitizePhotoForGuest(ph, ev.price_per_photo_paise)),
    };
  },

  async createEvent({
    photographerId,
    bankAccountId,
    title,
    slug,
    description,
    location,
    eventDate,
    pricePerPhotoPaise,
    coverPreviewUrl,
  }) {
    if (!config.isSupabaseConfigured) {
      const conflict = demoState.events.find((e) => e.slug === slug);
      const finalSlug = conflict ? `${slug}-${crypto.randomBytes(2).toString('hex')}` : slug;
      const created = {
        id: crypto.randomUUID(),
        photographer_id: photographerId,
        bank_account_id: bankAccountId,
        title,
        slug: finalSlug,
        description: description || '',
        location: location || '',
        event_date: eventDate,
        price_per_photo_paise: pricePerPhotoPaise,
        cover_preview_url: coverPreviewUrl || null,
        is_published: true,
        created_at: new Date().toISOString(),
      };
      demoState.events.unshift(created);
      return created;
    }

    const { data, error } = await supabase
      .from('events')
      .insert({
        photographer_id: photographerId,
        bank_account_id: bankAccountId,
        title,
        slug,
        description: description || null,
        location: location || null,
        event_date: eventDate,
        price_per_photo_paise: pricePerPhotoPaise,
        cover_preview_url: coverPreviewUrl || null,
        is_published: true,
      })
      .select()
      .single();

    assertNoSupabaseError(error, 'Failed to create event', 'An event with this slug already exists');
    return data;
  },

  async updateEvent(eventId, updates) {
    if (!config.isSupabaseConfigured) {
      const idx = demoState.events.findIndex((e) => e.id === eventId);
      if (idx === -1) return null;
      demoState.events[idx] = { ...demoState.events[idx], ...updates };
      return demoState.events[idx];
    }

    const { data, error } = await supabase
      .from('events')
      .update(updates)
      .eq('id', eventId)
      .select()
      .maybeSingle();
    assertNoSupabaseError(error, 'Failed to update event');
    return data;
  },

  async updatePhoto(eventId, photoId, updates) {
    if (!config.isSupabaseConfigured) {
      const idx = demoState.photos.findIndex(
        (ph) => ph.id === photoId && ph.event_id === eventId
      );
      if (idx === -1) return null;
      demoState.photos[idx] = { ...demoState.photos[idx], ...updates };
      const ev = demoState.events.find((e) => e.id === eventId);
      return sanitizePhotoForGuest(demoState.photos[idx], ev?.price_per_photo_paise);
    }

    const { data, error } = await supabase
      .from('photos')
      .update(updates)
      .eq('id', photoId)
      .eq('event_id', eventId)
      .select()
      .maybeSingle();
    assertNoSupabaseError(error, 'Failed to update photograph');
    if (!data) return null;
    const { data: ev } = await supabase
      .from('events')
      .select('price_per_photo_paise')
      .eq('id', eventId)
      .maybeSingle();
    return sanitizePhotoForGuest(data, ev?.price_per_photo_paise);
  },

  async uploadPhoto({ event, file, title, pricePaise, captureLabel }) {
    const photoId = crypto.randomUUID();
    const safeExt = path.extname(file.originalname || '.jpg') || '.jpg';
    const originalStoragePath = `${event.photographer_id}/${event.id}/${photoId}${safeExt}`;
    const previewStoragePath = `${event.photographer_id}/${event.id}/preview-${photoId}${safeExt}`;

    if (!config.isSupabaseConfigured) {
      await fs.mkdir(path.dirname(path.join(LOCAL_PRIVATE_UPLOADS_DIR, originalStoragePath)), {
        recursive: true,
      });
      await fs.mkdir(path.dirname(path.join(LOCAL_PUBLIC_PREVIEWS_DIR, previewStoragePath)), {
        recursive: true,
      });
      await fs.writeFile(path.join(LOCAL_PRIVATE_UPLOADS_DIR, originalStoragePath), file.buffer);
      await fs.writeFile(path.join(LOCAL_PUBLIC_PREVIEWS_DIR, previewStoragePath), file.buffer);

      const previewUrl = `/api/previews/${previewStoragePath}`;
      const record = {
        id: photoId,
        event_id: event.id,
        photographer_id: event.photographer_id,
        title: title || path.parse(file.originalname).name,
        file_name: file.originalname,
        mime_type: file.mimetype || 'image/jpeg',
        width: null,
        height: null,
        file_size_bytes: file.size,
        price_paise: pricePaise ?? event.price_per_photo_paise,
        preview_storage_path: previewStoragePath,
        original_storage_path: originalStoragePath,
        preview_url: previewUrl,
        capture_label: captureLabel || 'Event Upload',
        created_at: new Date().toISOString(),
      };
      demoState.photos.push(record);
      return sanitizePhotoForGuest(record, event.price_per_photo_paise);
    }

    const { error: origErr } = await supabase.storage
      .from(config.originalsBucket)
      .upload(originalStoragePath, file.buffer, {
        contentType: file.mimetype || 'image/jpeg',
        upsert: false,
      });
    assertNoSupabaseError(origErr, 'Failed to upload private original photograph');

    const { error: prevErr } = await supabase.storage
      .from(config.previewsBucket)
      .upload(previewStoragePath, file.buffer, {
        contentType: file.mimetype || 'image/jpeg',
        upsert: false,
      });
    assertNoSupabaseError(prevErr, 'Failed to upload preview photograph');

    const { data: pubUrlData } = supabase.storage
      .from(config.previewsBucket)
      .getPublicUrl(previewStoragePath);

    const { data, error } = await supabase
      .from('photos')
      .insert({
        id: photoId,
        event_id: event.id,
        photographer_id: event.photographer_id,
        title: title || path.parse(file.originalname).name,
        file_name: file.originalname,
        mime_type: file.mimetype || 'image/jpeg',
        file_size_bytes: file.size,
        price_paise: pricePaise ?? event.price_per_photo_paise,
        preview_storage_path: previewStoragePath,
        original_storage_path: originalStoragePath,
        preview_url: pubUrlData.publicUrl,
        capture_label: captureLabel || 'Event Upload',
      })
      .select()
      .single();

    assertNoSupabaseError(error, 'Failed to save photograph metadata');
    return sanitizePhotoForGuest(data, event.price_per_photo_paise);
  },

  async getPhotosByIds(eventId, photoIds) {
    if (!config.isSupabaseConfigured) {
      return demoState.photos.filter(
        (ph) => ph.event_id === eventId && photoIds.includes(ph.id)
      );
    }

    const { data, error } = await supabase
      .from('photos')
      .select('*')
      .eq('event_id', eventId)
      .in('id', photoIds);
    assertNoSupabaseError(error, 'Failed to verify selected photographs');
    return data || [];
  },

  async upsertGuest({ fullName, email, phone }) {
    const normalizedEmail = email.trim().toLowerCase();

    if (!config.isSupabaseConfigured) {
      let guest = demoState.guests.find((g) => g.email === normalizedEmail);
      if (guest) {
        guest.full_name = fullName;
        if (phone) guest.phone = phone;
        return guest;
      }
      guest = {
        id: crypto.randomUUID(),
        full_name: fullName,
        email: normalizedEmail,
        phone: phone || null,
        created_at: new Date().toISOString(),
      };
      demoState.guests.push(guest);
      return guest;
    }

    const { data, error } = await supabase
      .from('guests')
      .upsert(
        {
          full_name: fullName,
          email: normalizedEmail,
          phone: phone || null,
        },
        { onConflict: 'email' }
      )
      .select()
      .single();
    assertNoSupabaseError(error, 'Failed to register guest');
    return data;
  },

  async createPaymentRequest({
    id,
    paymentReference,
    photographerId,
    bankAccountId,
    eventId,
    guestId,
    selectedPhotoIds,
    upiId,
    amountPaise,
    upiIntentUri,
    createdAt,
    expiresAt,
  }) {
    if (!config.isSupabaseConfigured) {
      const payment = {
        id,
        payment_reference: paymentReference,
        photographer_id: photographerId,
        bank_account_id: bankAccountId,
        event_id: eventId,
        guest_id: guestId,
        selected_photo_ids: selectedPhotoIds,
        upi_id: upiId,
        amount_paise: amountPaise,
        currency: 'INR',
        upi_intent_uri: upiIntentUri,
        status: 'PENDING',
        rejection_reason: null,
        suspicious_flag: false,
        upi_transaction_id: null,
        verification_source: null,
        download_token: null,
        created_at: createdAt,
        expires_at: expiresAt,
        verified_at: null,
      };
      demoState.paymentRequests.unshift(payment);
      return payment;
    }

    const { data, error } = await supabase
      .from('payment_requests')
      .insert({
        id,
        payment_reference: paymentReference,
        photographer_id: photographerId,
        bank_account_id: bankAccountId,
        event_id: eventId,
        guest_id: guestId,
        selected_photo_ids: selectedPhotoIds,
        upi_id: upiId,
        amount_paise: amountPaise,
        currency: 'INR',
        upi_intent_uri: upiIntentUri,
        status: 'PENDING',
        created_at: createdAt,
        expires_at: expiresAt,
      })
      .select()
      .single();

    assertNoSupabaseError(error, 'Failed to create payment request');
    return data;
  },

  async expireStalePendingPayments() {
    const nowIso = new Date().toISOString();
    if (!config.isSupabaseConfigured) {
      for (const pr of demoState.paymentRequests) {
        if (pr.status === 'PENDING' && new Date(pr.expires_at).getTime() <= Date.now()) {
          pr.status = 'EXPIRED';
        }
      }
      return;
    }

    await supabase
      .from('payment_requests')
      .update({ status: 'EXPIRED' })
      .eq('status', 'PENDING')
      .lte('expires_at', nowIso);
  },

  async listPayments({ photographerId } = {}) {
    await this.expireStalePendingPayments();

    if (!config.isSupabaseConfigured) {
      const list = photographerId
        ? demoState.paymentRequests.filter((p) => p.photographer_id === photographerId)
        : demoState.paymentRequests;

      return list.map((pr) => {
        const ev = demoState.events.find((e) => e.id === pr.event_id);
        const photographer = demoState.photographers.find((ph) => ph.id === pr.photographer_id);
        const guest = demoState.guests.find((g) => g.id === pr.guest_id);
        return {
          ...pr,
          guest_name: guest?.full_name || 'Guest',
          guest_email: guest?.email || '',
          event_title: ev?.title || 'Event',
          photographer_name: photographer?.studio_name || photographer?.full_name || '',
          photo_count: pr.selected_photo_ids.length,
        };
      });
    }

    let query = supabase
      .from('payment_requests')
      .select(
        '*, event:events(id, title, slug), photographer:photographers(id, full_name, studio_name), guest:guests(id, full_name, email)'
      )
      .order('created_at', { ascending: false });

    if (photographerId) {
      query = query.eq('photographer_id', photographerId);
    }

    const { data, error } = await query;
    assertNoSupabaseError(error, 'Failed to list payment requests');
    return (data || []).map((pr) => ({
      ...pr,
      guest_name: pr.guest?.full_name || 'Guest',
      guest_email: pr.guest?.email || '',
      event_title: pr.event?.title || 'Event',
      photographer_name: pr.photographer?.studio_name || pr.photographer?.full_name || '',
      photo_count: Array.isArray(pr.selected_photo_ids) ? pr.selected_photo_ids.length : 0,
    }));
  },

  async getPaymentByReference(paymentReference) {
    await this.expireStalePendingPayments();
    const ref = paymentReference.toUpperCase();

    if (!config.isSupabaseConfigured) {
      const pr = demoState.paymentRequests.find((p) => p.payment_reference === ref);
      if (!pr) return null;

      const photographer = demoState.photographers.find((ph) => ph.id === pr.photographer_id);
      const bank = demoState.bankAccounts.find((b) => b.id === pr.bank_account_id);
      const event = demoState.events.find((e) => e.id === pr.event_id);
      const guest = demoState.guests.find((g) => g.id === pr.guest_id);
      const photos = demoState.photos
        .filter((ph) => pr.selected_photo_ids.includes(ph.id))
        .map((ph) => sanitizePhotoForGuest(ph, event?.price_per_photo_paise || ph.price_paise));

      const entitlements = demoState.photoEntitlements.filter(
        (e) => e.payment_request_id === pr.id
      );

      return {
        ...pr,
        guest_name: guest?.full_name || 'Guest',
        guest_email: guest?.email || '',
        photographer: photographer ? { ...photographer, upi_id: bank?.upi_id || pr.upi_id } : null,
        event,
        photographs: photos,
        entitlements,
      };
    }

    const { data: pr, error } = await supabase
      .from('payment_requests')
      .select(
        '*, photographer:photographers(id, full_name, studio_name), bank_account:bank_accounts(id, upi_id), event:events(id, title, slug, price_per_photo_paise), guest:guests(id, full_name, email)'
      )
      .eq('payment_reference', ref)
      .maybeSingle();

    assertNoSupabaseError(error, 'Failed to fetch payment request');
    if (!pr) return null;

    const [{ data: photos, error: phErr }, { data: entitlements, error: eErr }] =
      await Promise.all([
        supabase.from('photos').select('*').in('id', pr.selected_photo_ids),
        supabase.from('photo_entitlements').select('*').eq('payment_request_id', pr.id),
      ]);

    assertNoSupabaseError(phErr, 'Failed to fetch payment photos');
    assertNoSupabaseError(eErr, 'Failed to fetch photo entitlements');

    return {
      ...pr,
      guest_name: pr.guest?.full_name || 'Guest',
      guest_email: pr.guest?.email || '',
      photographer: pr.photographer
        ? { ...pr.photographer, upi_id: pr.bank_account?.upi_id || pr.upi_id }
        : null,
      photographs: (photos || []).map((ph) =>
        sanitizePhotoForGuest(ph, pr.event?.price_per_photo_paise || ph.price_paise)
      ),
      entitlements: entitlements || [],
    };
  },

  async verifyBankPaymentAtomic({
    messageId,
    senderEmail,
    recipientEmail,
    subject,
    utr,
    amountPaise,
    paymentReference,
    spfPass,
    dkimPass,
    dmarcPass,
    signatureValid,
    senderTrusted,
    rawExcerpt,
    verificationSource,
    downloadToken,
    transactionDirection = 'CREDIT',
    destinationAccount = null,
    payerUpiId = null,
    transactionTimestamp = null,
    isSimulated = false,
    referenceAmbiguous = false,
    authFailureReason = null,
  }) {
    if (config.isSupabaseConfigured) {
      const { data, error } = await supabase.rpc('verify_bank_payment', {
        p_message_id: messageId || null,
        p_sender_email: senderEmail,
        p_recipient_email: recipientEmail || null,
        p_subject: subject || null,
        p_utr: utr || null,
        p_amount_paise: Number.isInteger(amountPaise) ? amountPaise : null,
        p_payment_reference: paymentReference || null,
        p_spf_pass: Boolean(spfPass),
        p_dkim_pass: Boolean(dkimPass),
        p_dmarc_pass: Boolean(dmarcPass),
        p_signature_valid: Boolean(signatureValid),
        p_sender_trusted: Boolean(senderTrusted),
        p_raw_excerpt: rawExcerpt || null,
        p_verification_source: verificationSource || null,
        p_download_token: downloadToken || null,
        p_transaction_direction: transactionDirection,
        p_destination_account: destinationAccount,
        p_payer_upi_id: payerUpiId,
        p_transaction_timestamp: transactionTimestamp,
        p_is_simulated: Boolean(isSimulated),
        p_reference_ambiguous: Boolean(referenceAmbiguous),
        p_auth_failure_reason: authFailureReason,
      });

      assertNoSupabaseError(error, 'Atomic payment verification RPC failed');
      return data;
    }

    // Atomic serialized execution in local demo mode
    return withDemoLock(async () => {
      const normalizedUtr = (utr || '').trim().toUpperCase();
      const normalizedRef = (paymentReference || '').trim().toUpperCase();
      const direction = String(transactionDirection || 'UNKNOWN').trim().toUpperCase();
      const pr = normalizedRef
        ? demoState.paymentRequests.find((p) => p.payment_reference === normalizedRef)
        : null;

      const logTx = (outcome, failureReason = null, matchedPr = pr) => {
        demoState.bankTransactions.unshift({
          id: crypto.randomUUID(),
          payment_request_id: matchedPr?.id || null,
          photographer_id: matchedPr?.photographer_id || null,
          bank_account_id: matchedPr?.bank_account_id || null,
          message_id: messageId || null,
          sender_email: senderEmail,
          recipient_email: recipientEmail || null,
          subject: subject || null,
          utr: normalizedUtr || null,
          amount_paise: Number.isInteger(amountPaise) ? amountPaise : null,
          payment_reference: normalizedRef || null,
          spf_pass: Boolean(spfPass),
          dkim_pass: Boolean(dkimPass),
          dmarc_pass: Boolean(dmarcPass),
          signature_valid: Boolean(signatureValid),
          transaction_direction: direction,
          destination_account: destinationAccount,
          payer_upi_id: payerUpiId,
          transaction_timestamp: transactionTimestamp,
          is_simulated: Boolean(isSimulated),
          outcome,
          failure_reason: failureReason,
          raw_excerpt: rawExcerpt || null,
          received_at: new Date().toISOString(),
        });
      };

      if (!senderTrusted) {
        const reason = authFailureReason || 'Rejected untrusted or unauthenticated bank email';
        if (pr && pr.status === 'PENDING') {
          pr.status = 'REJECTED';
          pr.rejection_reason = reason;
          pr.suspicious_flag = true;
        }
        logTx('REJECTED', reason);
        return { verified: false, statusCode: 403, outcome: 'REJECTED', reason };
      }

      if (direction !== 'CREDIT') {
        const reason = `Transaction direction must be CREDIT (received ${direction})`;
        if (pr && pr.status === 'PENDING') {
          pr.status = 'REJECTED';
          pr.rejection_reason = reason;
          pr.suspicious_flag = true;
        }
        logTx('REJECTED', reason);
        return { verified: false, statusCode: 422, outcome: 'REJECTED', reason };
      }

      if (referenceAmbiguous || !normalizedRef || !transactionTimestamp) {
        const reason =
          'Reference or bank transaction timestamp could not be reliably established; flagged for manual review';
        if (pr && pr.status === 'PENDING') {
          pr.status = 'MANUAL_REVIEW';
          pr.rejection_reason = reason;
        }
        logTx('MANUAL_REVIEW', reason);
        return { verified: false, statusCode: 202, outcome: 'MANUAL_REVIEW', reason };
      }

      if (!normalizedUtr || !Number.isInteger(amountPaise) || amountPaise <= 0) {
        const reason = 'Bank alert missing required amount or UTR';
        logTx('REJECTED', reason);
        return { verified: false, statusCode: 422, outcome: 'REJECTED', reason };
      }

      const dupPr = demoState.paymentRequests.find((p) => p.upi_transaction_id === normalizedUtr);
      if (dupPr) {
        const reason = `Duplicate UTR ${normalizedUtr} already redeemed on ${dupPr.payment_reference}`;
        if (pr && pr.status === 'PENDING') {
          pr.status = 'DUPLICATE';
          pr.rejection_reason = reason;
          pr.suspicious_flag = true;
        }
        logTx('DUPLICATE', reason, pr || dupPr);
        return { verified: false, statusCode: 409, outcome: 'DUPLICATE', reason };
      }

      if (!pr) {
        const reason = `No payment request found for reference ${normalizedRef}`;
        logTx('UNMATCHED', reason, null);
        return { verified: false, statusCode: 404, outcome: 'UNMATCHED', reason };
      }

      const bank = demoState.bankAccounts.find((b) => b.id === pr.bank_account_id);
      if (bank) {
        const normRecip = (recipientEmail || '').trim().toLowerCase();
        if (!normRecip || normRecip !== bank.bank_alert_email.toLowerCase()) {
          const reason = 'Bank alert recipient email does not match photographer bank account';
          if (pr.status === 'PENDING') {
            pr.status = 'REJECTED';
            pr.rejection_reason = reason;
            pr.suspicious_flag = true;
          }
          logTx('REJECTED', reason);
          return { verified: false, statusCode: 403, outcome: 'REJECTED', reason };
        }

        if (
          bank.account_last4 &&
          destinationAccount &&
          destinationAccount.slice(-4) !== bank.account_last4
        ) {
          const reason =
            'Destination bank account identifier does not match photographer bank account';
          if (pr.status === 'PENDING') {
            pr.status = 'REJECTED';
            pr.rejection_reason = reason;
            pr.suspicious_flag = true;
          }
          logTx('REJECTED', reason);
          return { verified: false, statusCode: 403, outcome: 'REJECTED', reason };
        }
      }

      if (pr.status === 'SUCCESS') {
        const reason = 'Payment request was already verified';
        logTx('DUPLICATE', reason);
        return { verified: false, statusCode: 409, outcome: 'DUPLICATE', reason };
      }

      const txMs = new Date(transactionTimestamp).getTime();
      const createdMs = new Date(pr.created_at).getTime();
      const expiresMs = new Date(pr.expires_at).getTime();

      if (Number.isNaN(txMs)) {
        const reason =
          'Bank transaction timestamp is invalid; flagged for manual review';
        if (pr.status === 'PENDING') {
          pr.status = 'MANUAL_REVIEW';
          pr.rejection_reason = reason;
        }
        logTx('MANUAL_REVIEW', reason);
        return { verified: false, statusCode: 202, outcome: 'MANUAL_REVIEW', reason };
      }

      if (txMs < createdMs) {
        const reason = 'Bank credit timestamp predates payment request creation';
        if (pr.status === 'PENDING') {
          pr.status = 'REJECTED';
          pr.rejection_reason = reason;
          pr.suspicious_flag = true;
        }
        logTx('REJECTED', reason);
        return { verified: false, statusCode: 422, outcome: 'REJECTED', reason };
      }

      if (
        pr.status === 'EXPIRED' ||
        pr.status === 'LATE_PAYMENT' ||
        txMs > expiresMs ||
        Date.now() > expiresMs
      ) {
        const reason = 'Bank credit arrived after the 5-minute expiration window';
        if (pr.status === 'PENDING' || pr.status === 'EXPIRED') {
          pr.status = 'LATE_PAYMENT';
          pr.rejection_reason = reason;
        }
        logTx('LATE_PAYMENT', reason);
        return { verified: false, statusCode: 410, outcome: 'LATE_PAYMENT', reason };
      }

      if (amountPaise !== pr.amount_paise) {
        const reason = `Amount mismatch: expected ${pr.amount_paise} paise, bank reported ${amountPaise} paise`;
        pr.status = 'REJECTED';
        pr.rejection_reason = reason;
        pr.suspicious_flag = true;
        logTx('REJECTED', reason);
        return { verified: false, statusCode: 422, outcome: 'REJECTED', reason };
      }

      pr.status = 'SUCCESS';
      pr.verified_at = new Date().toISOString();
      pr.upi_transaction_id = normalizedUtr;
      pr.verification_source = verificationSource;
      pr.download_token = downloadToken;

      const ev = demoState.events.find((e) => e.id === pr.event_id);
      for (const photoId of pr.selected_photo_ids) {
        const ph = demoState.photos.find((item) => item.id === photoId);
        if (ph) {
          demoState.photoEntitlements.push({
            id: crypto.randomUUID(),
            payment_request_id: pr.id,
            guest_id: pr.guest_id,
            event_id: pr.event_id,
            photo_id: ph.id,
            price_paise: ph.price_paise ?? ev?.price_per_photo_paise ?? 19900,
            download_count: 0,
            granted_at: pr.verified_at,
          });
        }
      }

      logTx('SUCCESS', null);
      return { verified: true, statusCode: 200, outcome: 'SUCCESS', payment: pr };
    });
  },

  async listBankTransactions() {
    if (!config.isSupabaseConfigured) {
      return demoState.bankTransactions.slice(0, 50);
    }

    const { data, error } = await supabase
      .from('bank_transactions')
      .select('*')
      .order('received_at', { ascending: false })
      .limit(50);
    assertNoSupabaseError(error, 'Failed to fetch bank transactions');
    return data || [];
  },

  async getAuthorizedOriginalPhoto(paymentReference, photoId) {
    const ref = paymentReference.toUpperCase();

    if (!config.isSupabaseConfigured) {
      const payment = demoState.paymentRequests.find((p) => p.payment_reference === ref);
      if (!payment) return { error: 'Payment request not found', statusCode: 404 };
      if (payment.status !== 'SUCCESS') {
        return { error: `Payment status is ${payment.status}, not SUCCESS`, statusCode: 403 };
      }

      const entitlement = demoState.photoEntitlements.find(
        (e) => e.payment_request_id === payment.id && e.photo_id === photoId
      );
      if (!entitlement) {
        return { error: 'No photo entitlement found for this payment', statusCode: 403 };
      }

      const photo = demoState.photos.find((ph) => ph.id === photoId);
      if (!photo) return { error: 'Photograph not found', statusCode: 404 };

      entitlement.download_count += 1;
      const localFilePath = path.join(LOCAL_PRIVATE_UPLOADS_DIR, photo.original_storage_path);
      return { payment, photo, localFilePath };
    }

    const { data: payment, error: pErr } = await supabase
      .from('payment_requests')
      .select('*')
      .eq('payment_reference', ref)
      .maybeSingle();

    assertNoSupabaseError(pErr, 'Failed to verify payment for download');
    if (!payment) return { error: 'Payment request not found', statusCode: 404 };
    if (payment.status !== 'SUCCESS') {
      return { error: `Payment status is ${payment.status}, not SUCCESS`, statusCode: 403 };
    }

    const { data: entitlement, error: eErr } = await supabase
      .from('photo_entitlements')
      .select('*, photo:photos(*)')
      .eq('payment_request_id', payment.id)
      .eq('photo_id', photoId)
      .maybeSingle();

    assertNoSupabaseError(eErr, 'Failed to verify photo entitlement');
    if (!entitlement?.photo) {
      return { error: 'No photo entitlement found for this payment', statusCode: 403 };
    }

    await supabase
      .from('photo_entitlements')
      .update({ download_count: (entitlement.download_count || 0) + 1 })
      .eq('id', entitlement.id);

    const photo = entitlement.photo;
    const { data: fileBlob, error: dlErr } = await supabase.storage
      .from(config.originalsBucket)
      .download(photo.original_storage_path);

    if (dlErr) {
      return { payment, photo, storageMissing: true };
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    return { payment, photo, buffer: Buffer.from(arrayBuffer) };
  },

  getLocalPreviewPath(relativePath) {
    return path.join(LOCAL_PUBLIC_PREVIEWS_DIR, relativePath);
  },
};
