'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { createClient } from '@/lib/supabase/client';
import { Button, Card, Input } from '@/components/ui/primitives';

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      setSent(true);
      toast.success('Password reset link sent if account exists');
    } catch {
      toast.error('Failed to request password reset');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-4">
      <Card className="w-full max-w-sm p-6">
        <h1 className="text-base font-semibold">Reset Password</h1>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">
          Enter your Apple Interiors employee email to receive a reset link.
        </p>

        {sent ? (
          <div className="mt-4 rounded-md bg-green-500/10 p-3 text-xs text-green-700 dark:text-green-400">
            Check your inbox for the password reset email.
          </div>
        ) : (
          <form onSubmit={handleReset} className="mt-4 space-y-4">
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@appleinteriors.in"
            />
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Sending...' : 'Send Reset Link'}
            </Button>
          </form>
        )}

        <div className="mt-4 text-xs">
          <Link href="/login" className="text-[var(--muted-foreground)] hover:underline">
            Back to Sign In
          </Link>
        </div>
      </Card>
    </div>
  );
}
