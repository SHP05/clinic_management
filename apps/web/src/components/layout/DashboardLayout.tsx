'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  LayoutDashboard, Users, CalendarDays, FileText, Package,
  BarChart3, Settings, LogOut, Menu, X, ChevronDown,
  Stethoscope, Bell, Search, Shield,
} from 'lucide-react';
import { cn, getInitials } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useLogout } from '@/hooks/useAuth';
import { Avatar, Badge } from '@/components/ui';

const navigation = [
  { name: 'Dashboard',     href: '/dashboard',                  icon: LayoutDashboard },
  { name: 'Patients',      href: '/dashboard/patients',          icon: Users },
  { name: 'Appointments',  href: '/dashboard/appointments',      icon: CalendarDays },
  { name: 'Prescriptions', href: '/dashboard/prescriptions',     icon: FileText },
  { name: 'Inventory',     href: '/dashboard/inventory',         icon: Package },
  { name: 'Analytics',     href: '/dashboard/analytics',         icon: BarChart3 },
  { name: 'Settings',      href: '/dashboard/settings',          icon: Settings },
];

function NavItem({ item, collapsed }: { item: typeof navigation[0]; collapsed: boolean }) {
  const pathname = usePathname();
  const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
  return (
    <Link
      href={item.href}
      className={cn(
        'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150',
        isActive
          ? 'bg-primary text-primary-foreground shadow-sm'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
        collapsed && 'justify-center px-2'
      )}
      title={collapsed ? item.name : undefined}
    >
      <item.icon className="h-5 w-5 flex-shrink-0" />
      {!collapsed && <span>{item.name}</span>}
    </Link>
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const user = useAuthStore(s => s.user);
  const logout = useLogout();

  return (
    <aside className={cn(
      'flex flex-col h-full bg-card border-r transition-all duration-300',
      collapsed ? 'w-16' : 'w-60'
    )}>
      {/* Logo */}
      <div className={cn('flex items-center h-16 px-4 border-b gap-3', collapsed && 'justify-center px-2')}>
        <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center flex-shrink-0">
          <Stethoscope className="h-5 w-5 text-primary-foreground" />
        </div>
        {!collapsed && (
          <div>
            <p className="font-bold text-base text-foreground leading-none">VaidyaDesk</p>
            <p className="text-xs text-muted-foreground mt-0.5">Clinic Manager</p>
          </div>
        )}
        <button
          onClick={onToggle}
          className={cn('ml-auto p-1 rounded hover:bg-accent', collapsed && 'ml-0')}
        >
          {collapsed ? <Menu className="h-4 w-4" /> : <X className="h-4 w-4" />}
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {navigation.map(item => <NavItem key={item.href} item={item} collapsed={collapsed} />)}
      </nav>

      {/* User */}
      <div className={cn('p-3 border-t', collapsed && 'flex justify-center')}>
        {collapsed ? (
          <button onClick={() => logout.mutate()} className="p-2 rounded hover:bg-accent" title="Logout">
            <LogOut className="h-4 w-4 text-muted-foreground" />
          </button>
        ) : (
          <div className="flex items-center gap-2.5 group relative">
            <Avatar name={`${user?.firstName} ${user?.lastName}`} size="sm" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{user?.firstName} {user?.lastName}</p>
              <p className="text-xs text-muted-foreground truncate">{user?.role?.replace('_', ' ')}</p>
            </div>
            <button
              onClick={() => logout.mutate()}
              className="p-1.5 rounded hover:bg-destructive/10 hover:text-destructive"
              title="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

function Header({ onMenuClick }: { onMenuClick: () => void }) {
  const pathname = usePathname();
  const pageTitle = navigation.find(n => pathname.startsWith(n.href))?.name ?? 'Dashboard';
  const user = useAuthStore(s => s.user);

  return (
    <header className="h-16 border-b bg-background flex items-center px-4 gap-4">
      <button onClick={onMenuClick} className="lg:hidden p-2 rounded hover:bg-accent">
        <Menu className="h-5 w-5" />
      </button>
      <div className="flex-1">
        <h1 className="text-lg font-semibold">{pageTitle}</h1>
      </div>
      <div className="flex items-center gap-2">
        <button className="p-2 rounded-lg hover:bg-accent relative">
          <Bell className="h-5 w-5 text-muted-foreground" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 bg-primary rounded-full" />
        </button>
        <div className="flex items-center gap-2 pl-2 border-l">
          <Avatar name={`${user?.firstName} ${user?.lastName}`} size="sm" />
          <div className="hidden sm:block">
            <p className="text-sm font-medium leading-none">Dr. {user?.firstName}</p>
            <Badge variant="success" className="mt-1 text-[10px] py-0">Active</Badge>
          </div>
        </div>
      </div>
    </header>
  );
}

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <div className="hidden lg:flex">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      </div>

      {/* Mobile sidebar overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative flex h-full w-60">
            <Sidebar collapsed={false} onToggle={() => setMobileOpen(false)} />
          </div>
        </div>
      )}

      {/* Main */}
      <div className="flex flex-col flex-1 overflow-hidden">
        <Header onMenuClick={() => setMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto p-4 md:p-6 animate-fade-in">
          {children}
        </main>
      </div>
    </div>
  );
}
