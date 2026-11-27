import { useQuery } from '@tanstack/react-query';
import React, { useEffect, useState } from 'react';
import { RouteContent } from '../components/RouteContent';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Bot,
  Target,
  FolderKanban,
  GitBranch,
  Zap,
  Users,
  Blocks,
  BarChart3,
  CheckSquare,
  Mic,
  Shield,
  Settings,
  Sun,
  Moon,
  Menu,
  OctagonAlert,
  Search,
  Wand2,
  Activity,
} from 'lucide-react';
import {
  Sidebar,
  type SidebarNavItem,
  Button,
  ToastContainer,
  Modal,
} from '@javo/design-system';
import { apiRequest } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { useEmergencyStopMutation, useHealthQuery } from '../api/hooks';

export const MainLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [stopModalOpen, setStopModalOpen] = useState(false);
  const [autopilotPending, setAutopilotPending] = useState(false);

  const {
    theme,
    toggleTheme,
    sidebarCollapsed,
    toggleSidebar,
    resetEmergencyStop,
    setAutopilotEnabled,
    toasts,
    dismissToast,
    addToast,
  } = useAppStore();

  const healthQuery = useHealthQuery();
  const health = healthQuery.data;
  const runtimeOnline = healthQuery.isSuccess && health?.status === 'healthy';
  const control = useQuery({ queryKey: ['runtime-control'], queryFn: () => apiRequest<{ paused: boolean; emergency_stopped: boolean }>('/api/security/autopilot-status'), refetchInterval: 5000, retry: false });
  const emergencyStopped = control.data?.emergency_stopped ?? false;
  const autopilotEnabled = control.isSuccess && !control.data.paused;
  const autopilotState = control.isError || control.isPending ? 'UNKNOWN' : autopilotEnabled && !emergencyStopped ? 'ON' : 'OFF';
  const emergencyStopMutation = useEmergencyStopMutation();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const navItems: SidebarNavItem[] = [
    { id: 'dashboard', label: 'Dashboard', path: '/', section: 'core', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'ai-team', label: 'AI Team', path: '/ai-team', section: 'core', icon: <Bot className="h-4 w-4" /> },
    { id: 'content', label: 'Content', path: '/content', section: 'core', icon: <FolderKanban className="h-4 w-4" /> },
    { id: 'voice', label: 'Voice Studio', path: '/voice-studio', section: 'core', icon: <Mic className="h-4 w-4" /> },
    { id: 'studio', label: 'Creation Studio', path: '/studio', section: 'core', icon: <Wand2 className="h-4 w-4" /> },
    { id: 'workflows', label: 'Workflows', path: '/workflows', section: 'operations', icon: <GitBranch className="h-4 w-4" /> },
    { id: 'automation', label: 'Automation', path: '/automation', section: 'operations', icon: <Zap className="h-4 w-4" /> },
    { id: 'approvals', label: 'Approvals', path: '/approvals', section: 'operations', icon: <CheckSquare className="h-4 w-4" /> },
    { id: 'goals', label: 'Goals', path: '/goals', section: 'operations', icon: <Target className="h-4 w-4" /> },
    { id: 'analytics', label: 'Analytics', path: '/analytics', section: 'operations', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'accounts', label: 'Accounts', path: '/accounts', section: 'system', icon: <Users className="h-4 w-4" /> },
    { id: 'telegram', label: 'Telegram', path: '/telegram', section: 'system', icon: <Bot className="h-4 w-4" /> },
    { id: 'integrations', label: 'Integrations', path: '/integrations', section: 'system', icon: <Blocks className="h-4 w-4" /> },
    { id: 'security', label: 'Security', path: '/security', section: 'system', icon: <Shield className="h-4 w-4" /> },
    { id: 'settings', label: 'Settings', path: '/settings', section: 'system', icon: <Settings className="h-4 w-4" /> },
  ];

  const handleConfirmEmergencyStop = async () => {
    try {
      await emergencyStopMutation.mutateAsync();
      useAppStore.getState().triggerEmergencyStop();
      await control.refetch();
      setStopModalOpen(false);
      addToast('Stop requested', 'Runtime cancelled local work. Remote actions already sent may still complete.', 'info');
    } catch { addToast('Stop failed', 'Runtime did not confirm the request.', 'error'); }
  };
  const handleResumeSystem = async () => {
    try {
      await apiRequest('/api/security/resume', { method: 'POST' });
      await control.refetch();
      resetEmergencyStop();
      addToast('Runtime resumed', 'Resume confirmed by the runtime.', 'success');
    } catch { addToast('Resume failed', 'Runtime did not confirm the request.', 'error'); }
  };
  const handleAutopilot = async () => {
    if (emergencyStopped || !control.isSuccess || autopilotPending) return;
    setAutopilotPending(true);
    try {
      await apiRequest(autopilotEnabled ? '/api/security/pause' : '/api/security/resume', { method: 'POST' });
      await control.refetch();
      setAutopilotEnabled(!autopilotEnabled);
      addToast('Command confirmed', 'Runtime confirmed pause/resume.', 'info');
    } catch { addToast('Command failed', 'Runtime did not confirm the request.', 'error'); }
    finally { setAutopilotPending(false); }
  };

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;
    const matched = navItems.find((item) => item.label.toLowerCase().includes(q));
    if (matched) {
      navigate(matched.path);
      setSearchQuery('');
    } else {
      addToast('No matching page', 'Try Voice, Workflows, Goals or Settings.', 'info');
    }
  };

  return (
    <div className="min-h-screen flex bg-[#f7f7f4] dark:bg-[#141715] text-[#222824] dark:text-[#f2f4f1]">
      <Sidebar
        items={navItems}
        activePath={location.pathname}
        onNavigate={(path) => navigate(path)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebar}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        footer={
          !sidebarCollapsed ? (
            <div className="space-y-2 px-1">
              <p className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className={`h-2 w-2 rounded-full ${runtimeOnline && !emergencyStopped ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-amber-600'}`} aria-hidden="true" />
                {emergencyStopped ? 'Runtime stopped' : runtimeOnline ? 'Runtime online' : 'Runtime unavailable'}
              </p>
              <button
                type="button"
                onClick={() => navigate('/setup/welcome')}
                className="inline-flex items-center gap-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:underline underline-offset-4"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Launch Setup Wizard
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/setup/welcome')}
              title="Launch Setup Wizard"
              aria-label="Launch Setup Wizard"
              className="w-full flex items-center justify-center p-2 rounded-xl text-[#C8B184] bg-[#C8B184]/10 hover:bg-[#C8B184]/20 cursor-pointer"
            >
              <Wand2 className="h-4 w-4" />
            </button>
          )
        }
      />

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 flex items-center justify-between gap-3 bg-[#f7f7f4] dark:bg-[#141715] border-b border-[#dce2dd] dark:border-white/10">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>

            <form onSubmit={handleQuickSearch} className="relative hidden sm:block max-w-md w-full">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to a page…"
                aria-label="Search workspace"
                className="w-full h-9 pl-9 pr-3 rounded-xl text-sm bg-slate-100 dark:bg-[#19191B] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#C8B184]"
              />
            </form>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Autopilot pill */}
            <button
              type="button"
              onClick={handleAutopilot}
              disabled={emergencyStopped || !control.isSuccess || autopilotPending}
              aria-label={`Autopilot: ${autopilotState}`}
              className={`inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                autopilotEnabled && !emergencyStopped
                  ? 'bg-[#C8B184]/12 border-[#C8B184]/35 text-[#816934] dark:text-[#C8B184]'
                  : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span aria-hidden="true"><span className="hidden md:inline">Autopilot: </span>{autopilotState === 'UNKNOWN' ? 'Unknown' : autopilotState}</span>
            </button>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="p-2 rounded-xl bg-slate-100 dark:bg-[#19191B] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F4F1EA] hover:border-[#C8B184]/50 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-600" />}
            </button>

            {/* Emergency Stop or Resume */}
            {emergencyStopped ? (
              <Button size="sm" variant="primary" onClick={handleResumeSystem}>
                Resume Swarm
              </Button>
            ) : (
              <Button
                size="sm"
                variant="danger"
                aria-label="Emergency Stop"
                leftIcon={<OctagonAlert className="h-4 w-4" />}
                onClick={() => setStopModalOpen(true)}
              >
                <span className="hidden sm:inline">Emergency Stop</span>
              </Button>
            )}
          </div>
        </header>

        {/* Emergency Banner */}
        {emergencyStopped && (
          <div className="bg-red-500/15 border-b border-red-500/35 px-6 py-2.5 flex items-center justify-between gap-4">
            <p className="text-xs sm:text-sm font-medium text-red-600 dark:text-red-300">
              EMERGENCY STOP ACTIVE — All autonomous agent execution, publishing, and background triggers are suspended.
            </p>
            <Button size="sm" variant="secondary" onClick={handleResumeSystem}>
              Restore Normal Operation
            </Button>
          </div>
        )}

        {/* Page Outlet */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          <RouteContent><Outlet /></RouteContent>
        </main>
      </div>

      {/* Emergency Stop Confirmation Modal */}
      <Modal
        open={stopModalOpen}
        onClose={() => setStopModalOpen(false)}
        title="Trigger Emergency Stop?"
        description="Pauses the local runtime and cancels queued tasks and supported agent operations. Check any remote action already in flight."
        footer={
          <>
            <Button variant="ghost" onClick={() => setStopModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleConfirmEmergencyStop}>
              Confirm Emergency Stop
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          No local data or scheduled content drafts will be deleted. You can resume autonomous operations at any time from the top bar or Security center.
        </p>
      </Modal>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
