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
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Megaphone,
  MapPin,
  Globe,
  TrendingUp,
  Users,
  CheckCircle2,
  MessageCircle,
  GripVertical,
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

const STAGE_ACCENT_BAR: Record<LeadStage, string> = {
  new: 'from-blue-500 to-cyan-400',
  qualified: 'from-purple-500 to-fuchsia-400',
  contacted: 'from-amber-500 to-yellow-400',
  negotiation: 'from-indigo-500 to-blue-400',
  won: 'from-emerald-500 to-teal-400',
  lost: 'from-rose-500 to-pink-500',
};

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
  const [draggingLeadId, setDraggingLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null);
  const boardScrollRef = React.useRef<HTMLDivElement | null>(null);
  const stageColumnRefs = React.useRef<Record<string, HTMLDivElement | null>>({});

  const scrollBoardBy = (delta: number) => {
    boardScrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const scrollToStage = (stage: LeadStage) => {
    const col = stageColumnRefs.current[stage];
    if (col) {
      col.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  // Unique niches
  const niches = Array.from(new Set(leads.map((l) => l.niche || l.nicho).filter(Boolean))) as string[];

  // Filter leads
  const filteredLeads = leads.filter((lead) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      lead.name.toLowerCase().includes(q) ||
      lead.company.toLowerCase().includes(q) ||
      lead.instagram.toLowerCase().includes(q) ||
      lead.phone.includes(searchQuery) ||
      lead.tags.some((t) => t.toLowerCase().includes(q));

    const matchesSource = sourceFilter === 'all' || lead.source === sourceFilter;
    const leadNiche = lead.niche || lead.nicho;
    const matchesNiche = selectedNiche === 'all' || leadNiche === selectedNiche;

    return matchesSearch && matchesSource && matchesNiche;
  });

  // Pipeline KPI summary
  const activeLeads = filteredLeads.filter((l) => l.stage !== 'lost');
  const openPipelineValue = activeLeads
    .filter((l) => l.stage !== 'won')
    .reduce((acc, l) => acc + (l.estimatedValue || 0), 0);
  const wonLeads = filteredLeads.filter((l) => l.stage === 'won');
  const wonValue = wonLeads.reduce((acc, l) => acc + (l.estimatedValue || 0), 0);
  const withPhoneCount = filteredLeads.filter((l) => Boolean(l.phone && l.phone.trim())).length;

  const handleDragStart = (e: React.DragEvent, leadId: string) => {
    setDraggingLeadId(leadId);
    e.dataTransfer.setData('text/plain', leadId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, stage: LeadStage) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverStage !== stage) setDragOverStage(stage);
  };

  const handleDrop = (e: React.DragEvent, targetStage: LeadStage) => {
    e.preventDefault();
    const leadId = e.dataTransfer.getData('text/plain') || draggingLeadId;
    setDraggingLeadId(null);
    setDragOverStage(null);
    if (!leadId) return;
    const dragged = leads.find((l) => l.id === leadId);
    if (dragged && dragged.stage !== targetStage) {
      onUpdateLeadStage(leadId, targetStage);
    }
  };

  const handleDragEnd = () => {
    setDraggingLeadId(null);
    setDragOverStage(null);
  };

  const renderSourceBadge = (lead: Lead) => {
    if (lead.source === 'ad_library') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/25">
          <Megaphone className="w-2.5 h-2.5 shrink-0" />
          Ad Library{lead.adData?.daysActive ? ` (${lead.adData.daysActive}d)` : ''}
        </span>
      );
    }
    if (lead.source === 'instagram_scrape') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-pink-500/15 text-pink-300 border border-pink-500/25">
          <Instagram className="w-2.5 h-2.5 shrink-0" />
          Instagram
        </span>
      );
    }
    if (lead.source === 'google_maps') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
          <MapPin className="w-2.5 h-2.5 shrink-0" />
          Google Maps
        </span>
      );
    }
    if (lead.source === 'csv_import') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/25">
          CSV
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
        Manual
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Pipeline KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] text-slate-400 font-medium">Leads no Funil</p>
            <p className="text-lg font-extrabold text-white mt-0.5">{filteredLeads.length}</p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/25 flex items-center justify-center text-blue-400">
            <Users className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] text-slate-400 font-medium">Em Negociação / Aberto</p>
            <p className="text-lg font-extrabold text-emerald-300 font-mono mt-0.5">
              {formatCurrencyBRL(openPipelineValue)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] text-slate-400 font-medium">Com WhatsApp / Telefone</p>
            <p className="text-lg font-extrabold text-white mt-0.5">
              {withPhoneCount}
              <span className="text-xs font-normal text-slate-400 ml-1">
                / {filteredLeads.length}
              </span>
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/25 flex items-center justify-center text-teal-400">
            <MessageCircle className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-[11px] text-slate-400 font-medium">Fechados ({wonLeads.length})</p>
            <p className="text-lg font-extrabold text-teal-300 font-mono mt-0.5">
              {formatCurrencyBRL(wonValue)}
            </p>
          </div>
          <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center text-indigo-400">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Control & Filter Bar */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nome, empresa, @instagram, telefone ou tag..."
            className="w-full pl-10 pr-8 py-2 bg-slate-950 border border-slate-700/80 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              ×
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Source Filter */}
          <div className="flex items-center gap-1.5 bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-800 text-xs">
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
              className="bg-transparent text-slate-300 text-xs focus:outline-none cursor-pointer max-w-[160px]"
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
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-slate-800 text-emerald-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Visualização Kanban"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-slate-800 text-emerald-400 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Visualização em Lista / Tabela"
            >
              <List className="w-3.5 h-3.5" />
              <span>Lista</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenNewLeadModal}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-md shadow-emerald-950/40 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar Lead</span>
          </button>
        </div>
      </div>

      {/* Main Board Area */}
      {viewMode === 'kanban' ? (
        <div className="space-y-3">
          {/* Stage Quick-Jump Bar + Horizontal Scroll Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/50 border border-slate-800/80 rounded-xl px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {STAGES.map((stage) => {
                const cfg = STAGE_CONFIG[stage];
                const count = filteredLeads.filter((l) => l.stage === stage).length;
                return (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => scrollToStage(stage)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/80 hover:bg-slate-800 border border-slate-800 hover:border-slate-700 text-[11px] font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className={`w-2 h-2 rounded-full ${cfg.dot}`} />
                    <span>{cfg.label}</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-300">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => scrollBoardBy(-320)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                title="Rolar funil para a esquerda"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Esquerda</span>
              </button>
              <button
                type="button"
                onClick={() => scrollBoardBy(320)}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                title="Rolar funil para a direita"
              >
                <span className="hidden sm:inline">Direita</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            ref={boardScrollRef}
            className="flex gap-4 overflow-x-auto pb-4 px-1 scroll-smooth"
          >
            {STAGES.map((stage) => {
              const stageConfig = STAGE_CONFIG[stage];
              const stageLeads = filteredLeads.filter((l) => l.stage === stage);
              const stageTotalValue = stageLeads.reduce(
                (acc, curr) => acc + (curr.estimatedValue || 0),
                0
              );
              const isDropTarget = dragOverStage === stage;

              return (
                <div
                  key={stage}
                  ref={(el) => {
                    stageColumnRefs.current[stage] = el;
                  }}
                  onDragOver={(e) => handleDragOver(e, stage)}
                  onDragLeave={() => setDragOverStage((cur) => (cur === stage ? null : cur))}
                  onDrop={(e) => handleDrop(e, stage)}
                  className={`w-[285px] sm:w-[295px] shrink-0 rounded-2xl flex flex-col min-h-[540px] max-h-[760px] overflow-hidden border transition-all ${
                    isDropTarget
                      ? 'bg-emerald-950/25 border-emerald-500/70 ring-2 ring-emerald-500/30'
                      : 'bg-slate-900/65 border-slate-800/90'
                  }`}
                >
                  {/* Colored Top Accent */}
                  <div className={`h-1 w-full bg-gradient-to-r ${STAGE_ACCENT_BAR[stage]}`} />

                  {/* Stage Header */}
                  <div className="px-4 py-3 border-b border-slate-800/80 bg-slate-950/50">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${stageConfig.dot}`} />
                        <h3 className="text-xs font-bold text-slate-100 tracking-wide">
                          {stageConfig.label}
                        </h3>
                      </div>
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 border border-slate-700/70">
                        {stageLeads.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-mono font-semibold text-slate-300">
                        {formatCurrencyBRL(stageTotalValue)}
                      </span>
                      <span>
                        {filteredLeads.length > 0
                          ? `${Math.round((stageLeads.length / filteredLeads.length) * 100)}% do funil`
                          : '0%'}
                      </span>
                    </div>
                  </div>

                  {/* Stage Cards List */}
                  <div className="p-3 flex-1 overflow-y-auto space-y-3">
                    {stageLeads.length === 0 ? (
                      <div className="h-36 flex flex-col items-center justify-center text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl px-4">
                        <span>Nenhum lead nesta etapa</span>
                        <span className="text-[10px] text-slate-600 mt-1">
                          Arraste um card para cá
                        </span>
                      </div>
                    ) : (
                      stageLeads.map((lead) => {
                        const showSubtitle =
                          Boolean(lead.company) &&
                          lead.company.trim().toLowerCase() !== lead.name.trim().toLowerCase();
                        const hasPhone = Boolean(lead.phone && lead.phone.trim());
                        const currentIndex = STAGES.indexOf(stage);
                        const prevStage = currentIndex > 0 ? STAGES[currentIndex - 1] : null;
                        const nextStage =
                          currentIndex < STAGES.length - 1 ? STAGES[currentIndex + 1] : null;

                        return (
                          <div
                            key={lead.id}
                            draggable
                            onDragStart={(e) => handleDragStart(e, lead.id)}
                            onDragEnd={handleDragEnd}
                            onClick={() => onSelectLead(lead)}
                            className={`group bg-slate-950/95 border rounded-xl p-4 shadow-sm hover:shadow-xl hover:shadow-slate-950/60 transition-all cursor-pointer space-y-3 ${
                              draggingLeadId === lead.id
                                ? 'opacity-50 border-emerald-500/60 scale-[0.98]'
                                : 'border-slate-800 hover:border-slate-600'
                            }`}
                          >
                            {/* Top: Drag Handle + Full Name + Lead Score */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <GripVertical className="w-3.5 h-3.5 text-slate-600 group-hover:text-slate-400 shrink-0 mt-0.5 cursor-grab" />
                                <div className="min-w-0">
                                  <h4 className="text-[13px] font-bold text-slate-100 group-hover:text-emerald-300 transition-colors leading-snug line-clamp-2">
                                    {lead.name}
                                  </h4>
                                  {showSubtitle && (
                                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                                      {lead.company}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div
                                className={`flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                  lead.leadScore >= 80
                                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                                }`}
                                title={`Lead Score: ${lead.leadScore}/100`}
                              >
                                <Sparkles className="w-2.5 h-2.5" />
                                <span>{lead.leadScore}</span>
                              </div>
                            </div>

                            {/* Source & Niche Badges */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {renderSourceBadge(lead)}
                              {(lead.niche || lead.nicho) && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-900 text-slate-300 border border-slate-700/70 truncate max-w-[160px]">
                                  {lead.niche || lead.nicho}
                                </span>
                              )}
                            </div>

                            {/* Contact Details (single-line phone, Instagram, website) */}
                            <div className="space-y-1.5 text-[11px] bg-slate-900/60 border border-slate-800/70 rounded-lg px-2.5 py-2">
                              {hasPhone ? (
                                <div className="flex items-center gap-2 text-slate-200">
                                  <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  <span className="font-mono whitespace-nowrap truncate">
                                    {lead.phone}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 text-slate-500">
                                  <Phone className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                                  <span>Sem telefone cadastrado</span>
                                </div>
                              )}

                              {lead.instagram && (
                                <div className="flex items-center gap-2 text-pink-300">
                                  <Instagram className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                                  <span className="truncate font-mono">{lead.instagram}</span>
                                </div>
                              )}

                              {lead.website && (
                                <div className="flex items-center gap-2 text-blue-400">
                                  <Globe className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {lead.website.replace(/^https?:\/\/(www\.)?/, '')}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Footer: Value + WhatsApp + Stage Arrows */}
                            <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 gap-2">
                              <span className="text-xs font-extrabold text-slate-100 font-mono whitespace-nowrap">
                                {formatCurrencyBRL(lead.estimatedValue)}
                              </span>

                              <div
                                className="flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {hasPhone && (
                                  <a
                                    href={createWhatsAppWebUrl(
                                      lead.phone,
                                      `Olá ${lead.name.split(' ')[0]}! Tudo bem?`
                                    )}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/25 text-emerald-300 text-[10px] font-semibold flex items-center gap-1 transition-colors"
                                    title="Abrir conversa no WhatsApp Web"
                                  >
                                    <ExternalLink className="w-3 h-3" />
                                    <span>WhatsApp</span>
                                  </a>
                                )}

                                {prevStage && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateLeadStage(lead.id, prevStage)}
                                    className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                                    title={`Voltar para ${STAGE_CONFIG[prevStage].label}`}
                                  >
                                    <ArrowLeft className="w-3 h-3" />
                                  </button>
                                )}

                                {nextStage && (
                                  <button
                                    type="button"
                                    onClick={() => onUpdateLeadStage(lead.id, nextStage)}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white transition-colors cursor-pointer"
                                    title={`Avançar para ${STAGE_CONFIG[nextStage].label}`}
                                  >
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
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
                  <th className="py-3.5 px-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredLeads.map((lead) => {
                  const hasPhone = Boolean(lead.phone && lead.phone.trim());
                  return (
                    <tr
                      key={lead.id}
                      onClick={() => onSelectLead(lead)}
                      className="hover:bg-slate-800/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-100">{lead.name}</div>
                        {lead.company && lead.company.toLowerCase() !== lead.name.toLowerCase() && (
                          <div className="text-[11px] text-slate-400">{lead.company}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {hasPhone ? (
                          <div className="flex items-center gap-1.5 text-slate-200 font-mono whitespace-nowrap">
                            <Phone className="w-3 h-3 text-emerald-400" />
                            {lead.phone}
                          </div>
                        ) : (
                          <span className="text-slate-500 text-[11px]">Sem telefone</span>
                        )}
                        {lead.instagram && (
                          <div className="flex items-center gap-1.5 text-pink-400 mt-0.5">
                            <Instagram className="w-3 h-3" />
                            {lead.instagram}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-200 font-medium">{lead.niche || lead.nicho}</div>
                        <div className="mt-1">{renderSourceBadge(lead)}</div>
                      </td>
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        <select
                          value={lead.stage}
                          onChange={(e) => onUpdateLeadStage(lead.id, e.target.value as LeadStage)}
                          className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                        >
                          {STAGES.map((st) => (
                            <option key={st} value={st} className="bg-slate-900">
                              {STAGE_CONFIG[st].label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-200">{lead.leadScore}/100</td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-200 whitespace-nowrap">
                        {formatCurrencyBRL(lead.estimatedValue)}
                      </td>
                      <td className="py-3 px-4 text-slate-400 text-[11px]">
                        {formatRelativeDate(lead.lastContactAt)}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        {hasPhone ? (
                          <a
                            href={createWhatsAppWebUrl(
                              lead.phone,
                              `Olá ${lead.name.split(' ')[0]}!`
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 transition-colors"
                          >
                            <Phone className="w-3 h-3" />
                            <span>WhatsApp</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectLead(lead)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
                          >
                            Ver detalhes
                          </button>
                        )}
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
