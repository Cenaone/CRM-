import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Play,
  Pause,
  RotateCcw,
  Plus,
  Clock,
  ShieldCheck,
  CheckCircle2,
  FileText,
  AlertTriangle,
  Smartphone,
  Sparkles,
  Layers,
  ChevronRight,
} from 'lucide-react';
import {
  Campaign,
  Lead,
  LeadStage,
  LeadSource,
  MessageTemplate,
  WhatsAppConnection,
} from '../types';
import { renderMessageTemplate, formatRelativeDate } from '../utils/formatters';
import { ApiService } from '../services/api';

interface WhatsAppCampaignsViewProps {
  leads: Lead[];
  templates: MessageTemplate[];
  campaigns: Campaign[];
  whatsAppConfig: WhatsAppConnection;
  onUpdateCampaigns: (campaigns: Campaign[]) => void;
  onUpdateTemplates: (templates: MessageTemplate[]) => void;
  onUpdateLead: (lead: Lead) => void;
  onOpenWhatsAppModal: () => void;
}

export const WhatsAppCampaignsView: React.FC<WhatsAppCampaignsViewProps> = ({
  leads,
  templates,
  campaigns,
  whatsAppConfig,
  onUpdateCampaigns,
  onUpdateTemplates,
  onUpdateLead,
  onOpenWhatsAppModal,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'campaigns' | 'templates'>('campaigns');

  // New Campaign Form
  const [campaignTitle, setCampaignTitle] = useState('Prospecção Anúncios Ativos - Meta');
  const [targetStage, setTargetStage] = useState<LeadStage | 'all'>('new');
  const [targetSource, setTargetSource] = useState<LeadSource | 'all'>('ad_library');
  const [selectedTemplateId, setSelectedTemplateId] = useState(templates[0]?.id || '');
  const [delaySeconds, setDelaySeconds] = useState(20);

  // Active Runner State
  const [activeCampaign, setActiveCampaign] = useState<Campaign | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [currentLeadIndex, setCurrentLeadIndex] = useState(0);
  const [queueLeads, setQueueLeads] = useState<Lead[]>([]);
  const [countdown, setCountdown] = useState(0);
  const [logs, setLogs] = useState<string[]>([]);

  // Template Editor State
  const [newTemplateTitle, setNewTemplateTitle] = useState('');
  const [newTemplateCategory, setNewTemplateCategory] = useState<MessageTemplate['category']>('ad_hook');
  const [newTemplateContent, setNewTemplateContent] = useState('');

  // Target Leads Count
  const eligibleLeads = leads.filter((l) => {
    const matchStage = targetStage === 'all' || l.stage === targetStage;
    const matchSource = targetSource === 'all' || l.source === targetSource;
    return matchStage && matchSource && l.phone;
  });

  // Start new campaign
  const handleLaunchCampaign = () => {
    if (whatsAppConfig.status !== 'connected') {
      onOpenWhatsAppModal();
      return;
    }

    if (eligibleLeads.length === 0) {
      alert('Nenhum lead encontrado com os filtros selecionados.');
      return;
    }

    const newCamp: Campaign = {
      id: `camp-${Date.now()}`,
      title: campaignTitle,
      targetStage,
      targetSource,
      templateId: selectedTemplateId,
      status: 'running',
      totalLeads: eligibleLeads.length,
      sentCount: 0,
      repliedCount: 0,
      createdAt: new Date().toISOString(),
      delayPerMessage: delaySeconds,
    };

    setActiveCampaign(newCamp);
    setQueueLeads(eligibleLeads);
    setCurrentLeadIndex(0);
    setIsRunning(true);
    setCountdown(3);
    setLogs([
      `Iniciando campanha: "${newCamp.title}"`,
      `Total de leads elegíveis: ${eligibleLeads.length}`,
      `Intervalo anti-bloqueio: ${delaySeconds} segundos`,
    ]);
  };

  // Execution Timer Loop
  useEffect(() => {
    if (!isRunning || !activeCampaign || queueLeads.length === 0) return;

    if (currentLeadIndex >= queueLeads.length) {
      setIsRunning(false);
      const finished: Campaign = {
        ...activeCampaign,
        status: 'completed',
        sentCount: queueLeads.length,
      };
      setActiveCampaign(finished);
      onUpdateCampaigns([finished, ...campaigns]);
      setLogs((prev) => [`🎉 Campanha concluída com sucesso! ${queueLeads.length} mensagens disparadas.`, ...prev]);
      return;
    }

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev > 1) {
          return prev - 1;
        }

        // Trigger real dispatch via backend WhatsApp gateway
        const currentLead = queueLeads[currentLeadIndex];
        const template = templates.find((t) => t.id === activeCampaign.templateId) || templates[0];
        const formattedText = renderMessageTemplate(template.content, currentLead);
        const timeStr = new Date().toLocaleTimeString();

        void ApiService.sendWhatsAppMessage({
          phone: currentLead.phone,
          text: formattedText,
        })
          .then(() => {
            const updatedLead: Lead = {
              ...currentLead,
              stage: 'contacted',
              lastContactAt: new Date().toISOString(),
              messagesHistory: [
                ...currentLead.messagesHistory,
                {
                  id: `msg-camp-${Date.now()}`,
                  sender: 'user',
                  text: formattedText,
                  timestamp: new Date().toISOString(),
                  status: 'sent',
                },
              ],
            };
            onUpdateLead(updatedLead);
            setLogs((prev) => [
              `[${timeStr}] ✓ Enviado via WhatsApp para ${currentLead.name} (${currentLead.phone})`,
              ...prev.slice(0, 40),
            ]);
            setActiveCampaign((c) => (c ? { ...c, sentCount: c.sentCount + 1 } : null));
          })
          .catch((err: any) => {
            setLogs((prev) => [
              `[${timeStr}] ✗ Falha ao enviar para ${currentLead.name}: ${
                err?.message || 'Gateway não conectado'
              }`,
              ...prev.slice(0, 40),
            ]);
            setIsRunning(false);
          });

        // Advance queue index
        setCurrentLeadIndex((idx) => idx + 1);

        // Randomize delay with anti-ban variance (+/- 4s)
        const variance = Math.floor(Math.random() * 8) - 4;
        const nextDelay = Math.max(10, activeCampaign.delayPerMessage + variance);
        return nextDelay;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isRunning, activeCampaign, currentLeadIndex, queueLeads]);

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTemplateTitle || !newTemplateContent) return;

    const newTmpl: MessageTemplate = {
      id: `tmpl-${Date.now()}`,
      title: newTemplateTitle,
      category: newTemplateCategory,
      content: newTemplateContent,
      variables: ['{nome}', '{empresa}', '{instagram}'],
    };

    onUpdateTemplates([...templates, newTmpl]);
    setNewTemplateTitle('');
    setNewTemplateContent('');
  };

  return (
    <div className="space-y-6">
      {/* Top Banner Navigation */}
      <div className="flex border-b border-slate-800 bg-slate-900/60 p-1.5 rounded-2xl gap-2 max-w-md">
        <button
          onClick={() => setActiveSubTab('campaigns')}
          className={`flex-1 py-2 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
            activeSubTab === 'campaigns'
              ? 'bg-emerald-600 text-white shadow-md'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Send className="w-3.5 h-3.5" />
          Disparador em Lote
        </button>

        <button
          onClick={() => setActiveSubTab('templates')}
          className={`flex-1 py-2 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
            activeSubTab === 'templates'
              ? 'bg-slate-800 text-white border border-slate-700 shadow-md'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-3.5 h-3.5 text-emerald-400" />
          Modelos de Mensagens ({templates.length})
        </button>
      </div>

      {activeSubTab === 'campaigns' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Create & Configure Campaign (5 cols) */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                    <Send className="w-4 h-4" />
                  </div>
                  <h2 className="text-sm font-bold text-slate-100">Configurar Nova Campanha</h2>
                </div>
                {whatsAppConfig.status === 'connected' ? (
                  <span className="text-[11px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20 font-semibold">
                    ✓ WhatsApp Conectado
                  </span>
                ) : (
                  <button
                    onClick={onOpenWhatsAppModal}
                    className="text-[11px] text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20 font-semibold hover:underline"
                  >
                    Conectar WhatsApp
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nome da Campanha:
                </label>
                <input
                  type="text"
                  value={campaignTitle}
                  onChange={(e) => setCampaignTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Filtro por Etapa:
                  </label>
                  <select
                    value={targetStage}
                    onChange={(e) => setTargetStage(e.target.value as any)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="all">Todas as Etapas</option>
                    <option value="new">Novos Leads</option>
                    <option value="qualified">Qualificados</option>
                    <option value="contacted">Contato Feito</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Origem dos Leads:
                  </label>
                  <select
                    value={targetSource}
                    onChange={(e) => setTargetSource(e.target.value as any)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="all">Todas as Origens</option>
                    <option value="google_maps">Google Maps</option>
                    <option value="ad_library">Biblioteca de Anúncios</option>
                    <option value="instagram_scrape">Seguidores Instagram</option>
                    <option value="csv_import">Planilha CSV</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Modelo de Abordagem (Template):
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {templates.map((tmpl) => (
                    <option key={tmpl.id} value={tmpl.id}>
                      {tmpl.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Anti-Ban Delay Selector */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Intervalo Anti-Bloqueio:
                  </span>
                  <span className="font-mono text-emerald-400 font-bold">
                    {delaySeconds} segundos
                  </span>
                </div>
                <input
                  type="range"
                  min="15"
                  max="60"
                  step="5"
                  value={delaySeconds}
                  onChange={(e) => setDelaySeconds(parseInt(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </div>

              {/* Eligible Leads Summary */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-400">Leads encontrados na fila:</span>
                <span className="font-bold text-slate-100 font-mono">
                  {eligibleLeads.length} contatos prontos
                </span>
              </div>

              <button
                onClick={handleLaunchCampaign}
                disabled={isRunning || eligibleLeads.length === 0}
                className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/60 transition-all"
              >
                <Play className="w-4 h-4 fill-white" />
                {isRunning ? 'Disparos em Andamento...' : 'Iniciar Disparador em Lote'}
              </button>
            </div>
          </div>

          {/* Right Column: Live Campaign Monitor & Activity Logs (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Live Progress Card */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold text-slate-200">
                    Monitor de Disparos em Tempo Real
                  </span>
                </div>
                {isRunning ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                    Enviando... Próximo em {countdown}s
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">Parado / Aguardando</span>
                )}
              </div>

              {activeCampaign ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">{activeCampaign.title}</span>
                    <span className="text-slate-400 font-mono">
                      {currentLeadIndex} de {queueLeads.length} leads
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-3 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                      style={{
                        width: `${
                          queueLeads.length > 0
                            ? (currentLeadIndex / queueLeads.length) * 100
                            : 0
                        }%`,
                      }}
                    />
                  </div>

                  {/* Controls */}
                  <div className="flex items-center gap-2 pt-1">
                    {isRunning ? (
                      <button
                        onClick={() => setIsRunning(false)}
                        className="py-1.5 px-3 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-500/30"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        Pausar
                      </button>
                    ) : (
                      currentLeadIndex < queueLeads.length && (
                        <button
                          onClick={() => setIsRunning(true)}
                          className="py-1.5 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-emerald-500"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" />
                          Retomar
                        </button>
                      )
                    )}
                  </div>
                </div>
              ) : (
                <div className="py-6 text-center text-slate-500 text-xs">
                  Nenhuma campanha em execução no momento. Inicie uma nova pelo formulário.
                </div>
              )}

              {/* Logs terminal */}
              <div className="space-y-1 pt-2">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Log de Atividades do WhatsApp:
                </span>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 h-48 overflow-y-auto font-mono text-[11px] text-slate-300 space-y-1">
                  {logs.length === 0 ? (
                    <span className="text-slate-600">Aguardando início...</span>
                  ) : (
                    logs.map((log, idx) => (
                      <div
                        key={idx}
                        className={log.includes('✓') ? 'text-emerald-400' : 'text-slate-300'}
                      >
                        {log}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Previous Campaigns */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
              <h3 className="text-xs font-bold text-slate-200">Campanhas Recentes</h3>
              <div className="space-y-2">
                {campaigns.map((camp) => (
                  <div
                    key={camp.id}
                    className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-200">{camp.title}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatRelativeDate(camp.createdAt)} • {camp.sentCount} disparadas
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        camp.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {camp.status === 'completed' ? 'Concluída' : camp.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Templates Manager SubTab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Create Template (5 cols) */}
          <div className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-400" />
              Criar Novo Modelo de Mensagem
            </h2>

            <form onSubmit={handleCreateTemplate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Título do Template:
                </label>
                <input
                  type="text"
                  value={newTemplateTitle}
                  onChange={(e) => setNewTemplateTitle(e.target.value)}
                  placeholder="Ex: Abordagem Específica de Odonto"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Categoria:
                </label>
                <select
                  value={newTemplateCategory}
                  onChange={(e) => setNewTemplateCategory(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
                >
                  <option value="ad_hook">Gancho de Anúncio (Meta Ad Library)</option>
                  <option value="instagram_direct">Instagram &amp; Seguidores</option>
                  <option value="quick_question">Pergunta Rápida</option>
                  <option value="followup">Follow-up</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Conteúdo da Mensagem:
                </label>
                <textarea
                  rows={6}
                  value={newTemplateContent}
                  onChange={(e) => setNewTemplateContent(e.target.value)}
                  placeholder="Olá {nome}! Vi seu anúncio para {empresa}..."
                  className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-emerald-500 leading-relaxed font-sans"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-slate-400">Variáveis:</span>
                {['{nome}', '{empresa}', '{instagram}', '{anuncio_titulo}', '{nicho}'].map(
                  (v) => (
                    <button
                      type="button"
                      key={v}
                      onClick={() => setNewTemplateContent((prev) => prev + ' ' + v)}
                      className="px-2 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300 font-mono hover:bg-slate-700"
                    >
                      {v}
                    </button>
                  )
                )}
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 shadow-md shadow-emerald-950/50 transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                Salvar Modelo
              </button>
            </form>
          </div>

          {/* List of Templates (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            <h3 className="text-sm font-bold text-slate-200">Modelos Cadastrados</h3>
            <div className="space-y-4">
              {templates.map((tmpl) => (
                <div
                  key={tmpl.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5 shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-100">{tmpl.title}</h4>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-300">
                      {tmpl.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 whitespace-pre-wrap bg-slate-950 p-3 rounded-xl border border-slate-800 leading-relaxed font-sans">
                    {tmpl.content}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
