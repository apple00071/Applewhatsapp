'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export function Button({
  className,
  variant = 'primary',
  size = 'md',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'whatsapp';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}) {
  const variants = {
    primary: 'bg-[#EAB308] text-neutral-950 hover:bg-[#CA8A04] font-medium shadow-xs',
    secondary: 'bg-[var(--surface-muted)] text-[var(--foreground)] hover:opacity-90 border border-[var(--border)]',
    outline: 'bg-transparent border border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface-muted)]',
    ghost: 'bg-transparent text-[var(--foreground)] hover:bg-[var(--surface-muted)]',
    danger: 'bg-red-600 text-white hover:bg-red-700',
    whatsapp: 'bg-green-600 text-white hover:bg-green-700 font-medium',
  };
  const sizes = {
    sm: 'h-8 px-2.5 text-xs rounded-md',
    md: 'h-9 px-3.5 text-sm rounded-md',
    lg: 'h-10 px-4 text-sm rounded-md',
    icon: 'h-9 w-9 rounded-md flex items-center justify-center',
  };

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    />
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-2 focus:ring-[#EAB308]/60 disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[80px] w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-2 focus:ring-[#EAB308]/60 disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = 'Textarea';

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'flex h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-sm text-[var(--foreground)] focus:outline-none focus:ring-2 focus:ring-[#EAB308]/60 disabled:opacity-50',
        className
      )}
      {...props}
    />
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]',
        className
      )}
      {...props}
    />
  );
}

export function Badge({
  className,
  variant = 'default',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'accent' | 'outline';
}) {
  const variants = {
    default: 'bg-[var(--surface-muted)] text-[var(--foreground)]',
    success: 'bg-green-500/15 text-green-700 dark:text-green-400 border border-green-500/25',
    warning: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/25',
    danger: 'bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/25',
    accent: 'bg-[#EAB308]/20 text-amber-900 dark:text-yellow-300 border border-[#EAB308]/40',
    outline: 'border border-[var(--border)] text-[var(--muted-foreground)]',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium',
        variants[variant],
        className
      )}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-[var(--surface-muted)]', className)} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-12 text-center">
      {icon && <div className="mb-3 text-[var(--muted-foreground)]">{icon}</div>}
      <h3 className="text-sm font-semibold text-[var(--foreground)]">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-[var(--muted-foreground)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
