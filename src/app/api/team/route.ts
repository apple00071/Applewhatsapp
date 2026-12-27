import { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireApiAuth } from '@/lib/auth';
import { apiOk, apiError } from '@/lib/api-response';
import { createAdminClient } from '@/lib/supabase/admin';
import { recordAuditLog } from '@/lib/audit';

const CreateEmployeeSchema = z.object({
  email: z.string().email(),
  full_name: z.string().min(2),
  password: z.string().min(8),
  role: z.enum(['SUPER_ADMIN', 'MANAGER', 'SALES_EXECUTIVE', 'CAMPAIGN_MANAGER', 'VIEWER']),
  phone: z.string().optional(),
});

export async function GET() {
  const auth = await requireApiAuth('team:view');
  if (!auth.ok) return auth.response;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('profiles')
    .select('id, email, full_name, phone, is_active, created_at, user_roles(role)')
    .order('created_at', { ascending: false });

  if (error) return apiError(error.message, 500);
  return apiOk(data ?? []);
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth('team:manage');
  if (!auth.ok) return auth.response;

  const parsed = CreateEmployeeSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return apiError('Invalid employee payload', 400, parsed.error.flatten());
  }

  const { email, full_name, password, role, phone } = parsed.data;
  const admin = createAdminClient();

  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name },
  });

  if (authErr || !created.user) {
    return apiError(authErr?.message ?? 'Failed to create employee account', 400);
  }

  await admin.from('profiles').upsert({
    id: created.user.id,
    email,
    full_name,
    phone: phone ?? null,
    is_active: true,
  });

  await admin.from('user_roles').upsert({
    user_id: created.user.id,
    role,
  });

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'team.create_employee',
    resourceType: 'profile',
    resourceId: created.user.id,
    metadata: { email, role },
  });

  return apiOk({ id: created.user.id, email, full_name, role }, 201);
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiAuth('team:manage');
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    userId?: string;
    is_active?: boolean;
    role?: string;
  };

  if (!body.userId) return apiError('userId is required', 400);

  const admin = createAdminClient();
  if (typeof body.is_active === 'boolean') {
    await admin.from('profiles').update({ is_active: body.is_active }).eq('id', body.userId);
  }
  if (body.role) {
    await admin.from('user_roles').upsert({ user_id: body.userId, role: body.role }, { onConflict: 'user_id' });
  }

  await recordAuditLog({
    actorId: auth.ctx.userId,
    action: 'team.update_employee',
    resourceType: 'profile',
    resourceId: body.userId,
    metadata: { is_active: body.is_active, role: body.role },
  });

  return apiOk({ updated: true });
}
