import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { hasPermission, type EmployeeRole, type Permission } from '@/lib/rbac';

export interface AuthContext {
  userId: string;
  email: string;
  fullName: string;
  role: EmployeeRole;
  isActive: boolean;
}

export async function getAuthContext(): Promise<AuthContext | null> {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return null;

    const [{ data: profile }, { data: roleRow }] = await Promise.all([
      supabase.from('profiles').select('full_name, email, is_active').eq('id', user.id).single(),
      supabase.from('user_roles').select('role').eq('user_id', user.id).single(),
    ]);

    if (!profile || !profile.is_active || !roleRow) return null;

    return {
      userId: user.id,
      email: profile.email ?? user.email ?? '',
      fullName: profile.full_name ?? user.email ?? 'Employee',
      role: roleRow.role as EmployeeRole,
      isActive: profile.is_active,
    };
  } catch {
    return null;
  }
}

export async function requirePageAuth(permission?: Permission): Promise<AuthContext> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const ctx = await getAuthContext();
  if (!ctx) redirect('/login?error=account_not_provisioned');
  if (permission && !hasPermission(ctx.role, permission)) {
    redirect('/dashboard?error=forbidden');
  }
  return ctx;
}

export async function requireApiAuth(permission?: Permission): Promise<
  | { ok: true; ctx: AuthContext }
  | { ok: false; response: NextResponse }
> {
  const ctx = await getAuthContext();
  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }
  if (permission && !hasPermission(ctx.role, permission)) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden: insufficient permissions' }, { status: 403 }),
    };
  }
  return { ok: true, ctx };
}
