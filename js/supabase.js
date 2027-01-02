/**
 * Cliente Supabase para Biblia Torrentes (Auth + Roles + Contenido Pastoral + Devocionales)
 * Usa únicamente la URL y clave pública (publishable/anon) del proyecto.
 */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const SUPABASE_URL = 'https://bulnwpxvsuffcdtkeqkv.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VR2FL6u-bgRZWsWtiEAI3A_Y_TVNE35';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

export async function getCurrentUserAndProfile() {
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user || null;
  if (!user) return { user: null, profile: null };

  let { data: profile, error: profErr } = await supabase
    .from('perfiles')
    .select('id, nombre, email, rol')
    .eq('id', user.id)
    .maybeSingle();

  if (profErr) {
    console.warn('Error leyendo perfil:', profErr.message);
  }

  if (!profile && user.email) {
    const { data: byEmail } = await supabase
      .from('perfiles')
      .select('id, nombre, email, rol')
      .eq('email', user.email)
      .maybeSingle();
    if (byEmail) profile = byEmail;
  }

  const fallbackName =
    user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Miembro';

  if (!profile) {
    const { data: created } = await supabase
      .from('perfiles')
      .upsert(
        { id: user.id, nombre: fallbackName, email: user.email, rol: 'miembro' },
        { onConflict: 'id' }
      )
      .select('id, nombre, email, rol')
      .maybeSingle();
    profile = created;
  }

  if (profile && profile.rol) {
    profile.rol = String(profile.rol).trim().toLowerCase();
  }

  return {
    user,
    profile: profile || {
      id: user.id,
      nombre: fallbackName,
      email: user.email,
      rol: 'miembro'
    }
  };
}

export async function signInWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail(email, password, nombre) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: nombre }
    }
  });
  if (error) throw error;
  return data;
}

export async function signInWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + window.location.pathname
    }
  });
  if (error) throw error;
  return data;
}

export async function signOutUser() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function fetchLatestDailyVerse() {
  const { data, error } = await supabase
    .from('versiculo_diario')
    .select('*')
    .order('creado_en', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function publishDailyVerse(payload) {
  const { data, error } = await supabase
    .from('versiculo_diario')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchRemoteTeachings() {
  const { data, error } = await supabase
    .from('ensenanzas')
    .select('*')
    .order('creado_en', { ascending: false })
    .limit(40);
  if (error) throw error;
  return data || [];
}

export async function publishTeaching(payload) {
  const { data, error } = await supabase
    .from('ensenanzas')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteRemoteTeaching(id) {
  const { error } = await supabase
    .from('ensenanzas')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

export async function fetchSharedDevotionals() {
  const { data, error } = await supabase
    .from('devocionales_compartidos')
    .select('*')
    .order('creado_en', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data || [];
}

export async function shareDevotionalToChurch(payload) {
  const { data: existing } = await supabase
    .from('devocionales_compartidos')
    .select('id')
    .eq('user_id', payload.user_id)
    .eq('titulo', payload.titulo)
    .eq('fecha', payload.fecha)
    .maybeSingle();

  if (existing?.id) {
    const { data: updated, error: upErr } = await supabase
      .from('devocionales_compartidos')
      .update({
        citas: payload.citas,
        observacion: payload.observacion,
        aplicacion: payload.aplicacion,
        oracion: payload.oracion,
        autor_nombre: payload.autor_nombre
      })
      .eq('id', existing.id)
      .select()
      .single();
    if (upErr) throw upErr;
    return { ...updated, _updatedExisting: true };
  }

  const { data, error } = await supabase
    .from('devocionales_compartidos')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateSharedDevotional(id, updates) {
  const { data, error } = await supabase
    .from('devocionales_compartidos')
    .update(updates)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSharedDevotional(id) {
  const { error } = await supabase
    .from('devocionales_compartidos')
    .delete()
    .eq('id', id);
  if (error) throw error;
}
