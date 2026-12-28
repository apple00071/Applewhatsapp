'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  MessageSquare,
  Users,
  Megaphone,
  FileText,
  Workflow,
  GitBranch,
  BarChart3,
  Coins,
  UserCog,
  Link2,
  Settings,
  Search,
  Bell,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from '@/components/providers';
import { createClient } from '@/lib/supabase/client';
import { getRoleLabel, hasPermission, type EmployeeRole, type Permission } from '@/lib/rbac';
import { Badge, Button, Input } from '@/components/ui/primitives';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: Permission;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'MAIN',
    items: [
      { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard, permission: 'dashboard:view' },
      { label: 'Team Inbox', href: '/inbox', icon: MessageSquare, permission: 'inbox:view' },
      { label: 'Contacts', href: '/contacts', icon: Users, permission: 'contacts:view' },
    ],
  },
  {
    title: 'MARKETING',
    items: [
      { label: 'Campaigns', href: '/campaigns', icon: Megaphone, permission: 'campaigns:view' },
      { label: 'Message Templates', href: '/templates', icon: FileText, permission: 'templates:view' },
    ],
  },
  {
    title: 'AUTOMATION',
    items: [
      { label: 'Automations', href: '/automations', icon: Workflow, permission: 'automations:view' },
      { label: 'WhatsApp Flows', href: '/flows', icon: GitBranch, permission: 'flows:view' },
    ],
  },
  {
    title: 'REPORTS',
    items: [
      { label: 'Analytics', href: '/analytics', icon: BarChart3, permission: 'analytics:view' },
      { label: 'Usage & Costs', href: '/usage', icon: Coins, permission: 'usage:view' },
    ],
  },
  {
    title: 'MANAGEMENT',
    items: [
      { label: 'Team Members', href: '/team', icon: UserCog, permission: 'team:view' },
      { label: 'CRM Integration', href: '/crm', icon: Link2, permission: 'crm:view' },
      { label: 'Settings', href: '/settings', icon: Settings, permission: 'settings:view' },
    ],
  },
];

export function AppShell({
  children,
  user,
  demoMode = false,
}: {
  children: React.ReactNode;
  user: { fullName: string; email: string; role: EmployeeRole };
  demoMode?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<Array<{ id: string; title: string; body: string | null; is_read: boolean }>>([]);

  const loadNotifications = async () => {
    const next = !showNotifications;
    setShowNotifications(next);
    if (next) {
      const res = await fetch('/api/notifications');
      const json = await res.json().catch(() => null);
      if (json?.ok) setNotifications(json.data);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    router.push(`/contacts?q=${encodeURIComponent(q)}`);
  };

  const handleSignOut = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-[var(--border)] bg-[var(--surface)]">
      {/* Brand header */}
      <div className={cn('flex h-14 items-center border-b border-[var(--border)] px-3', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && (
          <Link href="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#EAB308] text-xs font-bold text-neutral-950">
              AI
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold tracking-tight">Apple Interiors</div>
              <div className="truncate text-[10px] text-[var(--muted-foreground)]">We build your Dream</div>
            </div>
          </Link>
        )}
        <button
          onClick={() => setCollapsed((c) => !c)}
          className="hidden rounded p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] lg:block"
          aria-label="Toggle sidebar"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => hasPermission(user.role, item.permission));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.title}>
              {!collapsed && (
                <div className="mb-1 px-2.5 text-[10px] font-semibold tracking-wider text-[var(--muted-foreground)]">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        'flex items-center rounded-md py-1.5 text-sm transition-colors',
                        collapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5',
                        active
                          ? 'bg-[#EAB308]/15 font-medium text-[var(--foreground)] border-l-2 border-[#EAB308]'
                          : 'text-[var(--muted-foreground)] hover:bg-[var(--surface-muted)] hover:text-[var(--foreground)]'
                      )}
                    >
                      <Icon className={cn('h-4 w-4 shrink-0', active && 'text-[#CA8A04] dark:text-[#EAB308]')} />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer status */}
      {!collapsed && (
        <div className="border-t border-[var(--border)] p-3 text-[11px] text-[var(--muted-foreground)]">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-green-500" />
            <span className="truncate font-medium text-[var(--foreground)]">+91 96039 60337</span>
          </div>
          <div className="mt-0.5 truncate">Cloud API v25.0</div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--background)]">
      {/* Desktop Sidebar */}
      <aside className={cn('hidden lg:block shrink-0 transition-all duration-150', collapsed ? 'w-16' : 'w-60')}>
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64">{sidebarContent}</div>
          <button
            onClick={() => setMobileOpen(false)}
            className="relative z-10 m-2 h-8 w-8 rounded-full bg-[var(--surface)] p-1.5 text-[var(--foreground)]"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {demoMode && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-1 text-center text-xs font-medium text-amber-800 dark:text-amber-300">
            DEMO MODE ACTIVE — Outbound Meta WhatsApp messages are simulated and not delivered to real phones.
          </div>
        )}

        {/* Top Navigation */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <form onSubmit={handleSearch} className="relative flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted-foreground)]" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search contacts, phone numbers, leads..."
                className="pl-8 h-8 text-xs"
              />
            </form>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {/* Notifications */}
            <div className="relative">
              <Button
                variant="ghost"
                size="icon"
                onClick={loadNotifications}
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
              </Button>
              {showNotifications && (
                <div className="absolute right-0 mt-1 w-72 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 shadow-lg z-40">
                  <div className="flex items-center justify-between border-b border-[var(--border)] pb-2 mb-2">
                    <span className="text-xs font-semibold">Notifications</span>
                    <button
                      className="text-[11px] text-[#CA8A04] hover:underline"
                      onClick={async () => {
                        await fetch('/api/notifications', { method: 'PATCH' });
                        setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
                      }}
                    >
                      Mark all read
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-[var(--muted-foreground)] py-4 text-center">
                      No notifications yet.
                    </p>
                  ) : (
                    <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border)]">
                      {notifications.map((n) => (
                        <div key={n.id} className={cn('py-2 text-xs', !n.is_read && 'font-medium')}>
                          <div>{n.title}</div>
                          {n.body && <div className="text-[11px] text-[var(--muted-foreground)]">{n.body}</div>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Profile Menu */}
            <div className="relative">
              <button
                onClick={() => setShowUserMenu((s) => !s)}
                className="flex items-center gap-2 rounded-md border border-[var(--border)] px-2.5 py-1 text-left hover:bg-[var(--surface-muted)]"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#EAB308]/25 text-xs font-semibold text-amber-900 dark:text-yellow-300">
                  {user.fullName.charAt(0).toUpperCase()}
                </div>
                <div className="hidden sm:block">
                  <div className="text-xs font-medium leading-tight">{user.fullName}</div>
                  <div className="text-[10px] text-[var(--muted-foreground)] leading-tight">
                    {getRoleLabel(user.role)}
                  </div>
                </div>
              </button>

              {showUserMenu && (
                <div className="absolute right-0 mt-1 w-56 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 shadow-lg z-40">
                  <div className="px-2 py-1.5 border-b border-[var(--border)] mb-1">
                    <div className="text-xs font-semibold truncate">{user.fullName}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)] truncate">{user.email}</div>
                    <Badge variant="accent" className="mt-1">{getRoleLabel(user.role)}</Badge>
                  </div>
                  <button
                    onClick={handleSignOut}
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-xs text-red-600 hover:bg-red-500/10"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
