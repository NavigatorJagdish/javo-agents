import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Logo } from './Logo';

export interface SidebarNavItem {
  id: string;
  label: string;
  path: string;
  icon: React.ReactNode;
  badge?: string | number;
  section?: 'core' | 'operations' | 'system';
}

export interface SidebarProps {
  items: SidebarNavItem[];
  activePath: string;
  onNavigate: (path: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  footer?: React.ReactNode;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  items,
  activePath,
  onNavigate,
  collapsed = false,
  onToggleCollapse,
  footer,
  mobileOpen = false,
  onCloseMobile,
}) => {
  const isActive = (path: string) =>
    path === '/' ? activePath === '/' : activePath === path || activePath.startsWith(`${path}/`);

  const navContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0B0B0C] border-r border-slate-200 dark:border-white/10">
      {/* Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2.5 focus:outline-none cursor-pointer"
        >
          <Logo size={30} showText={!collapsed} />
        </button>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      {/* Navigation list */}
      <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
        {items.map((item, index) => {
          const active = isActive(item.path);
          const sectionStart = item.section && (index === 0 || items[index - 1].section !== item.section);
          return (
            <React.Fragment key={item.id}>
            {sectionStart && !collapsed && <p className="px-3 pt-3 pb-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              {{core: 'Create', operations: 'Run', system: 'Manage'}[item.section!]}
            </p>}
            <button
              type="button"
              onClick={() => {
                onNavigate(item.path);
                onCloseMobile?.();
              }}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={`group w-full flex items-center ${
                collapsed ? 'justify-center px-2' : 'justify-between px-3'
              } min-h-9 py-1.5 rounded-md text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C8B184] cursor-pointer ${
                active
                  ? 'bg-[#e8eee9] dark:bg-[#25352e] text-[#274638] dark:text-[#d9ebe0]'
                  : 'text-slate-600 dark:text-[#F4F1EA]/75 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className={`shrink-0 transition-colors ${
                    active
                      ? 'text-[#395b4b] dark:text-[#b0d2bd]'
                      : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white'
                  }`}
                >
                  {item.icon}
                </span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </span>
              {!collapsed && item.badge !== undefined && (
                <span
                  className={`ml-2 px-2 py-0.5 text-[11px] font-semibold rounded-full ${
                    active
                      ? 'bg-[#C8B184]/20 text-[#816934] dark:text-[#C8B184]'
                      : 'bg-[#B69B66]/15 text-[#816934] dark:text-[#C8B184]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
            </React.Fragment>
          );
        })}
      </nav>

      {/* Footer */}
      {footer && (
        <div className="p-3 border-t border-slate-200 dark:border-white/10 shrink-0">{footer}</div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[208px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[85vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
};
