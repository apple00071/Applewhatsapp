import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('notifications')
    .select('*')
    .eq('user_id', auth.ctx.userId)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) return apiError(error.message, 500);
  return apiOk(data ?? []);
}

export async function PATCH() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { error } = await admin
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', auth.ctx.userId)
    .eq('is_read', false);

  if (error) return apiError(error.message, 500);
  return apiOk({ markedRead: true });
}
