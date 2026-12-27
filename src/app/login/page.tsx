'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Lock, Mail } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { Button, Card, Input } from '@/components/ui/primitives';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [provisionError] = useState(() =>
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('error') === 'account_not_provisioned'
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success('Signed in successfully');
      router.push('/dashboard');
      router.refresh();
    } catch {
      toast.error('Unable to sign in. Check Supabase configuration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-4">
      <Card className="w-full max-w-sm p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-[#EAB308] text-sm font-bold text-neutral-950">
            AI
          </div>
          <div>
            <h1 className="text-base font-semibold">Apple Interiors</h1>
            <p className="text-xs text-[var(--muted-foreground)]">WhatsApp Manager — Employee Portal</p>
          </div>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          {provisionError && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
              Signed in to Supabase Auth, but no active employee record was found in{' '}
              <code>public.profiles</code> / <code>public.user_roles</code>. Run the migrations and
              provision your user role in Supabase SQL Editor.
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium">Work Email</label>
            <div className="relative">
              <Mail className="absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@appleinteriors.in"
                className="pl-8"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">Password</label>
            <div className="relative">
              <Lock className="absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
              <Input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="pl-8"
              />
            </div>
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>

        <div className="mt-4 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
          <Link href="/reset-password" className="hover:underline">
            Forgot password?
          </Link>
          <span>Private Internal Access</span>
        </div>
      </Card>
    </div>
  );
}
