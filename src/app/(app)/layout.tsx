import React from 'react';
import { requirePageAuth } from '@/lib/auth';
import { AppShell } from '@/components/layout/app-shell';
import { serverEnv } from '@/lib/env';

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await requirePageAuth();

  return (
    <AppShell
      user={{
        fullName: auth.fullName,
        email: auth.email,
        role: auth.role,
      }}
      demoMode={serverEnv.app.demoMode}
    >
      {children}
    </AppShell>
  );
}
