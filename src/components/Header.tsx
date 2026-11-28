import React from 'react';
import {
  Smartphone,
  Plus,
  BarChart3,
  Search,
  Users,
  Send,
  Sparkles,
  PieChart,
  Megaphone,
  LogOut,
  User as UserIcon,
} from 'lucide-react';
import { WhatsAppConnection, Lead } from '../types';
import { formatCurrencyBRL } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';

interface HeaderProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  whatsAppConfig: WhatsAppConnection;
  onOpenWhatsAppModal: () => void;
  onOpenNewLeadModal: () => void;
  leads: Lead[];
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onTabChange,
  whatsAppConfig,
  onOpenWhatsAppModal,
  onOpenNewLeadModal,
  leads,
}) => {
  const { user, profile, logout } = useAuth();
  const totalLeads = leads.length;
  const pipelineValue = leads
    .filter((l) => l.stage !== 'lost')
    .reduce((acc, curr) => acc + (curr.estimatedValue || 0), 0);
  const activeLeads = leads.filter((l) => l.stage !== 'lost' && l.stage !== 'won').length;

  const navItems = [
    { id: 'crm', label: 'Funil CRM', icon: BarChart3 },
    { id: 'ad_library', label: 'Biblioteca de Anúncios', icon: Search, badge: 'Meta Ads' },
    { id: 'instagram_importer', label: 'Importador Instagram & CSV', icon: Users },
    { id: 'whatsapp_campaigns', label: 'Disparador WhatsApp', icon: Send },
    { id: 'ai_pitch', label: 'Gerador de Copy IA', icon: Sparkles, badge: 'Gemini' },
    { id: 'analytics', label: 'Dashboard & Métricas', icon: PieChart },
  ];

  if (profile?.role === 'master') navItems.push({ id: 'users', label: 'Usuários', icon: Users });

  const userDisplayName = profile?.fullName || user?.email?.split('@')[0] || 'Operador';
  const userInitial = userDisplayName.charAt(0).toUpperCase();

  return (
    <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800">
      {/* Top Banner Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between min-h-16 py-3 gap-3">
          {/* Logo & Brand */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-indigo-600 p-[1px] shadow-lg shadow-emerald-950/40">
              <div className="w-full h-full bg-slate-950 rounded-xl flex items-center justify-center">
                <Megaphone className="w-5 h-5 text-emerald-400" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base tracking-tight text-white">
                  AdLead <span className="text-emerald-400">CRM</span>
                </span>
                <span className="hidden sm:inline px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Prospecção WhatsApp
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Meta Ad Library • Instagram Followers • Cold Outreach
              </p>
            </div>
          </div>

          {/* Quick Stats in Header */}
          <div className="hidden lg:flex items-center gap-3 text-xs">
            <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-2">
              <span className="text-slate-400">Pipeline Total:</span>
              <span className="font-bold text-emerald-400 font-mono">
                {formatCurrencyBRL(pipelineValue)}
              </span>
            </div>

            <div className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center gap-2">
              <span className="text-slate-400">Leads Ativos:</span>
              <span className="font-bold text-indigo-400 font-mono">
                {activeLeads} <span className="text-slate-500 text-[10px]">({totalLeads} total)</span>
              </span>
            </div>
          </div>

          {/* Action Buttons & Authenticated User Profile */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            {/* WhatsApp Connection Indicator */}
            <button
              onClick={onOpenWhatsAppModal}
              className={`flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                whatsAppConfig.status === 'connected'
                  ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300 hover:bg-emerald-900/40'
                  : 'bg-rose-950/40 border-rose-800/60 text-rose-300 hover:bg-rose-900/40'
              }`}
            >
              <div className="relative">
                <Smartphone className="w-4 h-4" />
                {whatsAppConfig.status === 'connected' && (
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                )}
              </div>
              <span className="hidden md:inline">
                {whatsAppConfig.status === 'connected' ? 'WhatsApp Online' : 'Conectar WhatsApp'}
              </span>
              {whatsAppConfig.status === 'connected' && (
                <span className="text-[10px] bg-emerald-500/20 px-1.5 py-0.2 rounded font-mono text-emerald-400">
                  {whatsAppConfig.dailySentCount}/{whatsAppConfig.dailyLimit}
                </span>
              )}
            </button>

            {/* New Lead Button */}
            <button
              onClick={onOpenNewLeadModal}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-md shadow-emerald-950/50"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Novo Lead</span>
            </button>

            {/* User Profile Pill & Logout */}
            <div className="flex items-center gap-1.5 pl-1.5 border-l border-slate-800">
              <div
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs"
                title={`Autenticado como: ${user?.email || 'Usuário'}`}
              >
                <div className="w-6 h-6 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 flex items-center justify-center font-bold text-[11px]">
                  {userInitial}
                </div>
                <span className="text-slate-300 font-medium hidden xl:inline max-w-[120px] truncate">
                  {userDisplayName}
                </span>
                {profile?.role === 'master' && <span className="text-[10px] font-bold text-emerald-300">Master</span>}
              </div>

              <button
                onClick={logout}
                aria-label="Encerrar sessão"
                title="Sair da conta"
                className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-all"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <nav className="flex items-center gap-1 overflow-x-auto py-2.5 no-scrollbar border-t border-slate-800/60">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onTabChange(item.id)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-slate-800 text-white shadow-sm border border-slate-700'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/70'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    isActive ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
                {item.badge && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider ${
                      item.badge === 'Meta Ads'
                        ? 'bg-blue-500/20 text-blue-300'
                        : 'bg-purple-500/20 text-purple-300'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
