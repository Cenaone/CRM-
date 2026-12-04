import React, { useState } from 'react';
import {
  Search,
  Filter,
  LayoutGrid,
  List,
  Plus,
  Phone,
  Instagram,
  Sparkles,
  ArrowRight,
  ExternalLink,
  Megaphone,
  UserCheck,
  CheckCircle,
  MapPin,
} from 'lucide-react';
import { Lead, LeadStage, LeadSource } from '../types';
import {
  formatCurrencyBRL,
  formatRelativeDate,
  STAGE_CONFIG,
  createWhatsAppWebUrl,
} from '../utils/formatters';

interface KanbanBoardProps {
  leads: Lead[];
  onSelectLead: (lead: Lead) => void;
  onUpdateLeadStage: (leadId: string, newStage: LeadStage) => void;
  onOpenNewLeadModal: () => void;
}

const STAGES: LeadStage[] = ['new', 'qualified', 'contacted', 'negotiation', 'won', 'lost'];

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  leads,
  onSelectLead,
  onUpdateLeadStage,
  onOpenNewLeadModal,
}) => {
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<LeadSource | 'all'>('all');
  const [selectedNiche, setSelectedNiche] = useState<string>('all');

  // Unique niches
  const niches = Array.from(new Set(leads.map((l) => l.niche || l.nicho).filter(Boolean)));

  // Filter leads
  const filteredLeads = leads.filter((lead) => {
    const matchesSearch =
      lead.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lead.company.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lead.instagram.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lead.phone.includes(searchQuery) ||
      lead.tags.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesSource = sourceFilter === 'all' || lead.source === sourceFilter;
    const leadNiche = lead.niche || lead.nicho;
    const matchesNiche = selectedNiche === 'all' || leadNiche === selectedNiche;

    return matchesSearch && matchesSource && matchesNiche;
  });

  return (
    <div className="space-y-6">
      {/* Control & Filter Bar */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[260px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nome, empresa, @instagram, telefone ou tag..."
            className="w-full pl-10 pr-4 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-200"
            >
              ×
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Source Filter */}
          <div className="flex items-center gap-1 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as any)}
              className="bg-transparent text-slate-300 text-xs focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900">Origem: Todas</option>
              <option value="google_maps" className="bg-slate-900">Google Maps</option>
              <option value="ad_library" className="bg-slate-900">Meta Ad Library</option>
              <option value="instagram_scrape" className="bg-slate-900">Seguidores Instagram</option>
              <option value="csv_import" className="bg-slate-900">Planilha CSV</option>
              <option value="manual" className="bg-slate-900">Manual</option>
            </select>
          </div>

          {/* Niche Filter */}
          <div className="flex items-center gap-1 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800 text-xs">
            <select
              value={selectedNiche}
              onChange={(e) => setSelectedNiche(e.target.value)}
              className="bg-transparent text-slate-300 text-xs focus:outline-none cursor-pointer"
            >
              <option value="all" className="bg-slate-900">Nicho: Todos</option>
              {niches.map((n) => (
                <option key={n} value={n} className="bg-slate-900">
                  {n}
                </option>
              ))}
            </select>
          </div>

          {/* Toggle View Mode */}
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              onClick={() => setViewMode('kanban')}
              className={`p-1.5 rounded-lg text-xs transition-colors ${
                viewMode === 'kanban'
                  ? 'bg-slate-800 text-emerald-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Visualização Kanban"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg text-xs transition-colors ${
                viewMode === 'table'
                  ? 'bg-slate-800 text-emerald-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Visualização em Lista / Tabela"
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={onOpenNewLeadModal}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-md shadow-emerald-950/40"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar Lead</span>
          </button>
        </div>
      </div>

      {/* Main Board Area */}
      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 items-start">
          {STAGES.map((stage) => {
            const stageConfig = STAGE_CONFIG[stage];
            const stageLeads = filteredLeads.filter((l) => l.stage === stage);
            const stageTotalValue = stageLeads.reduce(
              (acc, curr) => acc + (curr.estimatedValue || 0),
              0
            );

            return (
              <div
                key={stage}
                className="bg-slate-900/60 border border-slate-800/90 rounded-2xl flex flex-col min-h-[540px] max-h-[780px]"
              >
                {/* Stage Header */}
                <div className="p-3.5 border-b border-slate-800/80 bg-slate-950/40 rounded-t-2xl">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${stageConfig.dot}`} />
                      <h3 className="text-xs font-bold text-slate-200">{stageConfig.label}</h3>
                    </div>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                      {stageLeads.length}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {formatCurrencyBRL(stageTotalValue)}
                  </div>
                </div>

                {/* Stage Cards List */}
                <div className="p-3 flex-1 overflow-y-auto space-y-3">
                  {stageLeads.length === 0 ? (
                    <div className="h-32 flex flex-col items-center justify-center text-center text-slate-600 text-xs border border-dashed border-slate-800 rounded-xl">
                      Nenhum lead nesta etapa
                    </div>
                  ) : (
                    stageLeads.map((lead) => (
                      <div
                        key={lead.id}
                        onClick={() => onSelectLead(lead)}
                        className="group bg-slate-950 border border-slate-800 hover:border-slate-700 p-3.5 rounded-xl shadow-sm hover:shadow-lg hover:shadow-slate-950/50 transition-all cursor-pointer space-y-3"
                      >
                        {/* Top: Name & Lead Score */}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-bold text-slate-100 group-hover:text-emerald-300 transition-colors line-clamp-1">
                              {lead.name}
                            </h4>
                            <p className="text-[11px] text-slate-400 line-clamp-1">
                              {lead.company}
                            </p>
                          </div>
                          <div
                            className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              lead.leadScore >= 80
                                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                            title={`Lead Score: ${lead.leadScore}/100`}
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>{lead.leadScore}</span>
                          </div>
                        </div>

                        {/* Source & Ad Badge */}
                        <div className="flex flex-wrap items-center gap-1.5">
                          {lead.source === 'ad_library' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/20">
                              <Megaphone className="w-2.5 h-2.5" />
                              Ad Library
                              {lead.adData?.daysActive && (
                                <span className="opacity-80">({lead.adData.daysActive}d)</span>
                              )}
                            </span>
                          )}

                          {lead.source === 'instagram_scrape' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-pink-500/15 text-pink-300 border border-pink-500/20">
                              <Instagram className="w-2.5 h-2.5" />
                              Instagram
                            </span>
                          )}

                          {lead.source === 'google_maps' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/20">
                              <MapPin className="w-2.5 h-2.5" />
                              Google Maps
                            </span>
                          )}

                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800/80 text-slate-400 border border-slate-700/60 truncate max-w-[120px]">
                            {lead.niche || lead.nicho}
                          </span>
                        </div>

                        {/* Contact details */}
                        <div className="space-y-1 text-[11px] text-slate-400">
                          {lead.instagram && (
                            <div className="flex items-center gap-1 text-slate-300">
                              <Instagram className="w-3 h-3 text-pink-400 shrink-0" />
                              <span className="truncate">{lead.instagram}</span>
                            </div>
                          )}
                          <div className="flex items-center gap-1 text-slate-400">
                            <Phone className="w-3 h-3 text-emerald-400 shrink-0" />
                            <span className="font-mono">{lead.phone}</span>
                          </div>
                        </div>

                        {/* Footer: Value & Quick WhatsApp action */}
                        <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                          <span className="text-xs font-bold text-slate-200 font-mono">
                            {formatCurrencyBRL(lead.estimatedValue)}
                          </span>

                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <a
                              href={createWhatsAppWebUrl(lead.phone, `Olá ${lead.name.split(' ')[0]}! Tudo bem?`)}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 transition-colors"
                              title="Abrir WhatsApp Web"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>

                            {/* Move to next stage button */}
                            {stage !== 'won' && stage !== 'lost' && (
                              <button
                                onClick={() => {
                                  const currentIndex = STAGES.indexOf(stage);
                                  const next = STAGES[currentIndex + 1];
                                  if (next) onUpdateLeadStage(lead.id, next);
                                }}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                                title="Avançar etapa no funil"
                              >
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Table View */
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-800">
                <tr>
                  <th className="py-3.5 px-4">Lead / Empresa</th>
                  <th className="py-3.5 px-4">Contatos</th>
                  <th className="py-3.5 px-4">Nicho &amp; Origem</th>
                  <th className="py-3.5 px-4">Etapa</th>
                  <th className="py-3.5 px-4">Score</th>
                  <th className="py-3.5 px-4">Valor Estimado</th>
                  <th className="py-3.5 px-4">Último Contato</th>
                  <th className="py-3.5 px-4 text-right">Ação WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredLeads.map((lead) => {
                  const stageCfg = STAGE_CONFIG[lead.stage];
                  return (
                    <tr
                      key={lead.id}
                      onClick={() => onSelectLead(lead)}
                      className="hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-100">{lead.name}</div>
                        <div className="text-[11px] text-slate-400">{lead.company}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 text-slate-300 font-mono">
                          <Phone className="w-3 h-3 text-emerald-400" />
                          {lead.phone}
                        </div>
                        {lead.instagram && (
                          <div className="flex items-center gap-1.5 text-pink-400">
                            <Instagram className="w-3 h-3" />
                            {lead.instagram}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-200">{lead.niche || lead.nicho}</div>
                        <div className="text-[10px] text-slate-400">
                          {lead.source === 'ad_library'
                            ? 'Meta Ad Library'
                            : lead.source === 'google_maps'
                            ? 'Google Maps'
                            : lead.source === 'csv_import'
                            ? 'Planilha CSV'
                            : lead.source === 'manual'
                            ? 'Manual'
                            : 'Instagram'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${stageCfg.bg} ${stageCfg.text} ${stageCfg.border}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${stageCfg.dot}`} />
                          {stageCfg.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-200">
                        {lead.leadScore}/100
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-200">
                        {formatCurrencyBRL(lead.estimatedValue)}
                      </td>
                      <td className="py-3 px-4 text-slate-400 text-[11px]">
                        {formatRelativeDate(lead.lastContactAt)}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <a
                          href={createWhatsAppWebUrl(lead.phone, `Olá ${lead.name.split(' ')[0]}!`)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 transition-colors"
                        >
                          <Phone className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
