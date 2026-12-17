// Deletes the signed-in user's account. Their profile, transactions and preferences go with it
// (every table references auth.users with ON DELETE CASCADE). Required by Google Play and the
// App Store: users must be able to delete their account from inside the app.
//
// The caller is identified only from their own access token; the request body is ignored, so
// nobody can delete another account. The service-role key is provided by Supabase to Edge
// Functions and never leaves the server.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** The project's secret key: SUPABASE_SECRET_KEYS (new API keys, a JSON map), else the legacy service-role key. */
function secretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    const key = keys.default ?? Object.values(keys)[0];
    if (key) return key;
  } catch { /* fall through */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}

// The token is checked here with auth.getUser, so the function works with gateway JWT checks on or off.
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'not_signed_in' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return json(401, { error: 'not_signed_in' });

  const { error: delError } = await admin.auth.admin.deleteUser(data.user.id);
  if (delError) {
    console.error('delete-account failed', delError.message);
    return json(500, { error: 'delete_failed' });
  }
  return json(200, { deleted: true });
});
