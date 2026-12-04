import React from 'react';
import {
  BarChart3,
  TrendingUp,
  DollarSign,
  Users,
  MessageSquare,
  Award,
  Flame,
  ArrowUpRight,
  ShieldCheck,
  Megaphone,
} from 'lucide-react';
import { Lead } from '../types';
import { formatCurrencyBRL, STAGE_CONFIG } from '../utils/formatters';

interface AnalyticsDashboardViewProps {
  leads: Lead[];
}

export const AnalyticsDashboardView: React.FC<AnalyticsDashboardViewProps> = ({
  leads,
}) => {
  const totalLeads = leads.length;
  const wonLeads = leads.filter((l) => l.stage === 'won');
  const contactedLeads = leads.filter(
    (l) => l.stage === 'contacted' || l.stage === 'negotiation' || l.stage === 'won'
  );
  const repliedLeads = leads.filter(
    (l) => l.messagesHistory.some((m) => m.sender === 'lead') || l.stage === 'negotiation' || l.stage === 'won'
  );

  const totalPipelineValue = leads.reduce(
    (acc, curr) => acc + (curr.estimatedValue || 0),
    0
  );
  const wonValue = wonLeads.reduce(
    (acc, curr) => acc + (curr.estimatedValue || 0),
    0
  );

  const winRate = totalLeads > 0 ? Math.round((wonLeads.length / totalLeads) * 100) : 0;
  const responseRate =
    contactedLeads.length > 0
      ? Math.round((repliedLeads.length / contactedLeads.length) * 100)
      : 0;

  // Breakdown by source
  const adLibraryLeads = leads.filter((l) => l.source === 'ad_library').length;
  const instagramLeads = leads.filter((l) => l.source === 'instagram_scrape').length;
  const googleMapsLeads = leads.filter((l) => l.source === 'google_maps').length;
  const csvLeads = leads.filter((l) => l.source === 'csv_import' || l.source === 'manual').length;

  return (
    <div className="space-y-8">
      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Faturamento Fechado</span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-emerald-400 font-mono">
            {formatCurrencyBRL(wonValue)}
          </div>
          <div className="text-[11px] text-slate-400 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            <span>{wonLeads.length} negócios ganhos no CRM</span>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Pipeline Ativo em Negociação</span>
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-indigo-400 font-mono">
            {formatCurrencyBRL(totalPipelineValue - wonValue)}
          </div>
          <div className="text-[11px] text-slate-400">
            {leads.filter((l) => l.stage !== 'lost' && l.stage !== 'won').length} leads em andamento
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Taxa de Resposta no WhatsApp</span>
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400">
              <MessageSquare className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-purple-400 font-mono">
            {responseRate}%
          </div>
          <div className="text-[11px] text-slate-400">
            {repliedLeads.length} respostas de {contactedLeads.length} contatados
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2 shadow-lg">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span>Conversão Geral do Funil</span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <Award className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-amber-400 font-mono">
            {winRate}%
          </div>
          <div className="text-[11px] text-slate-400">
            Prospecção com gancho de anúncios ativos
          </div>
        </div>
      </div>

      {/* Funnel Stage Breakdown and Channels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Funnel Stages (7 cols) */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-emerald-400" />
            Distribuição dos Leads no Funil de Vendas
          </h2>

          <div className="space-y-3.5">
            {Object.entries(STAGE_CONFIG).map(([stageKey, cfg]) => {
              const count = leads.filter((l) => l.stage === stageKey).length;
              const pct = totalLeads > 0 ? Math.round((count / totalLeads) * 100) : 0;

              return (
                <div key={stageKey} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-300 flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                      {cfg.label}
                    </span>
                    <span className="text-slate-400 font-mono">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${cfg.dot}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Source Breakdown (5 cols) */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-blue-400" />
            Origem dos Contatos
          </h2>

          <div className="space-y-3 text-xs">
            <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center">
                  <Megaphone className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-slate-200">Meta Ad Library</div>
                  <div className="text-[10px] text-slate-400">Anúncios ativos no Facebook/Instagram</div>
                </div>
              </div>
              <span className="font-bold text-slate-100 font-mono">{adLibraryLeads} leads</span>
            </div>

            <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-pink-500/10 text-pink-400 flex items-center justify-center">
                  <Users className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-slate-200">Seguidores do Instagram</div>
                  <div className="text-[10px] text-slate-400">Extraídos de perfis de concorrentes</div>
                </div>
              </div>
              <span className="font-bold text-slate-100 font-mono">{instagramLeads} leads</span>
            </div>

            <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-teal-500/10 text-teal-400 flex items-center justify-center">
                  <TrendingUp className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-slate-200">Google Maps</div>
                  <div className="text-[10px] text-slate-400">Empresas prospectadas por nicho e cidade</div>
                </div>
              </div>
              <span className="font-bold text-slate-100 font-mono">{googleMapsLeads} leads</span>
            </div>

            <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                  <DollarSign className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="font-semibold text-slate-200">Planilhas CSV &amp; Manual</div>
                  <div className="text-[10px] text-slate-400">Listas importadas externamente</div>
                </div>
              </div>
              <span className="font-bold text-slate-100 font-mono">{csvLeads} leads</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
