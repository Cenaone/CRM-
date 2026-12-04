import React, { useState } from 'react';
import {
  X,
  Phone,
  Instagram,
  Mail,
  Send,
  ExternalLink,
  MessageSquare,
  Sparkles,
  Tag,
  DollarSign,
  AlertCircle,
  Copy,
  Check,
  Megaphone,
  UserCheck,
  MessageCircle,
} from 'lucide-react';
import { Lead, LeadStage, MessageTemplate, WhatsAppConnection } from '../types';
import {
  createWhatsAppWebUrl,
  formatCurrencyBRL,
  formatRelativeDate,
  renderMessageTemplate,
  STAGE_CONFIG,
} from '../utils/formatters';

interface LeadDetailModalProps {
  lead: Lead | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateLead: (updated: Lead) => void;
  templates: MessageTemplate[];
  whatsAppConfig: WhatsAppConnection;
}

export const LeadDetailModal: React.FC<LeadDetailModalProps> = ({
  lead,
  isOpen,
  onClose,
  onUpdateLead,
  templates,
  whatsAppConfig,
}) => {
  if (!isOpen || !lead) return null;

  const [activeTab, setActiveTab] = useState<'whatsapp' | 'info' | 'ad_intelligence'>('whatsapp');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [messageText, setMessageText] = useState<string>(() => {
    if (lead.adData?.recommendedPitch) {
      return lead.adData.recommendedPitch;
    }
    const defaultTmpl = templates.find((t) => t.category === 'ad_hook') || templates[0];
    return defaultTmpl ? renderMessageTemplate(defaultTmpl.content, lead) : '';
  });
  const [copied, setCopied] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [editingNotes, setEditingNotes] = useState(lead.notes);

  const handleSelectTemplate = (tmplId: string) => {
    setSelectedTemplateId(tmplId);
    const tmpl = templates.find((t) => t.id === tmplId);
    if (tmpl) {
      setMessageText(renderMessageTemplate(tmpl.content, lead));
    }
  };

  const handleInsertTag = (tag: string) => {
    setMessageText((prev) => prev + ' ' + tag);
  };

  const handleSendViaConnectedWhatsApp = () => {
    if (!messageText.trim()) return;
    setSendingMessage(true);

    setTimeout(() => {
      setSendingMessage(false);
      const newMessage = {
        id: `msg-${Date.now()}`,
        sender: 'user' as const,
        text: messageText,
        timestamp: new Date().toISOString(),
        status: 'sent' as const,
      };

      const nextStage: LeadStage = lead.stage === 'new' ? 'contacted' : lead.stage;

      const updated: Lead = {
        ...lead,
        stage: nextStage,
        lastContactAt: new Date().toISOString(),
        messagesHistory: [...lead.messagesHistory, newMessage],
      };

      onUpdateLead(updated);
    }, 800);
  };

  const handleSimulateLeadReply = () => {
    const replies = [
      'Olá! Tudo bem? Me explica melhor como funciona isso?',
      'Opa! Legal que você viu nosso anúncio. Quanto custa esse serviço?',
      'Oi! Vi a mensagem, podemos marcar uma chamada amanhã às 14h?',
      'Interessante! Vocês têm algum case de empresas do meu nicho?',
    ];
    const randomReply = replies[Math.floor(Math.random() * replies.length)];

    const replyMessage = {
      id: `msg-${Date.now()}`,
      sender: 'lead' as const,
      text: randomReply,
      timestamp: new Date().toISOString(),
      status: 'read' as const,
    };

    const updated: Lead = {
      ...lead,
      stage: 'negotiation',
      lastContactAt: new Date().toISOString(),
      messagesHistory: [...lead.messagesHistory, replyMessage],
    };

    onUpdateLead(updated);
  };

  const handleCopyText = () => {
    navigator.clipboard.writeText(messageText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddTag = () => {
    if (!newTagInput.trim()) return;
    if (!lead.tags.includes(newTagInput.trim())) {
      onUpdateLead({
        ...lead,
        tags: [...lead.tags, newTagInput.trim()],
      });
    }
    setNewTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onUpdateLead({
      ...lead,
      tags: lead.tags.filter((t) => t !== tagToRemove),
    });
  };

  const handleSaveNotes = () => {
    onUpdateLead({
      ...lead,
      notes: editingNotes,
    });
  };

  const currentStageConfig = STAGE_CONFIG[lead.stage];
  const waWebUrl = createWhatsAppWebUrl(lead.phone, messageText);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500/20 to-purple-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400 font-bold text-lg">
              {lead.name.charAt(0)}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-100">{lead.name}</h2>
                <span className="text-xs text-slate-400">•</span>
                <span className="text-sm font-medium text-slate-300">{lead.company}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {lead.niche || lead.nicho}
                </span>
              </div>
              <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-400">
                <span>Criado {formatRelativeDate(lead.createdAt)}</span>
                <span>•</span>
                <span>Último contato: {formatRelativeDate(lead.lastContactAt)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Stage Selector */}
            <select
              value={lead.stage}
              onChange={(e) => onUpdateLead({ ...lead, stage: e.target.value as LeadStage })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${currentStageConfig.bg} ${currentStageConfig.text} ${currentStageConfig.border} bg-slate-900 focus:outline-none cursor-pointer`}
            >
              {Object.entries(STAGE_CONFIG).map(([stg, cfg]) => (
                <option key={stg} value={stg} className="bg-slate-900 text-slate-200">
                  {cfg.label}
                </option>
              ))}
            </select>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Quick Contact & Score Bar */}
        <div className="px-6 py-3 bg-slate-950/40 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            {/* Phone */}
            <div className="flex items-center gap-1.5 text-slate-300">
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-mono">{lead.phone}</span>
            </div>

            {/* Instagram */}
            {lead.instagram && (
              <a
                href={`https://instagram.com/${lead.instagram.replace('@', '')}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-pink-400 hover:text-pink-300 font-medium transition-colors"
              >
                <Instagram className="w-3.5 h-3.5" />
                <span>{lead.instagram}</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
              </a>
            )}

            {/* Email */}
            {lead.email && (
              <div className="flex items-center gap-1.5 text-slate-400">
                <Mail className="w-3.5 h-3.5 text-indigo-400" />
                <span>{lead.email}</span>
              </div>
            )}

            {/* Website (Google Maps) */}
            {(lead.website || lead.mapsData?.website) && (
              <a
                href={lead.website || lead.mapsData?.website}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-blue-400 hover:text-blue-300 font-medium transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Site</span>
              </a>
            )}

            {/* Google Maps Link */}
            {lead.mapsData?.googleMapsUrl && (
              <a
                href={lead.mapsData.googleMapsUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-medium transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Google Maps</span>
              </a>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Lead Score */}
            <div className="flex items-center gap-1.5 bg-slate-800/80 px-2.5 py-1 rounded-md border border-slate-700">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-slate-400">Score:</span>
              <span
                className={`font-bold ${
                  lead.leadScore >= 80
                    ? 'text-emerald-400'
                    : lead.leadScore >= 60
                    ? 'text-amber-400'
                    : 'text-slate-400'
                }`}
              >
                {lead.leadScore}/100
              </span>
            </div>

            {/* Deal Value */}
            <div className="flex items-center gap-1.5 bg-slate-800/80 px-2.5 py-1 rounded-md border border-slate-700">
              <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-slate-300 font-semibold">
                {formatCurrencyBRL(lead.estimatedValue)}
              </span>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-800 px-6 bg-slate-900/80">
          <button
            onClick={() => setActiveTab('whatsapp')}
            className={`py-3 px-4 text-xs font-semibold flex items-center gap-2 border-b-2 transition-colors ${
              activeTab === 'whatsapp'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            WhatsApp Prospecção ({lead.messagesHistory.length})
          </button>

          {lead.adData && (
            <button
              onClick={() => setActiveTab('ad_intelligence')}
              className={`py-3 px-4 text-xs font-semibold flex items-center gap-2 border-b-2 transition-colors ${
                activeTab === 'ad_intelligence'
                  ? 'border-blue-500 text-blue-400'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Megaphone className="w-4 h-4 text-blue-400" />
              Inteligência da Ad Library
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-500/20 text-blue-300">
                Ativo {lead.adData.daysActive || 15}d
              </span>
            </button>
          )}

          <button
            onClick={() => setActiveTab('info')}
            className={`py-3 px-4 text-xs font-semibold flex items-center gap-2 border-b-2 transition-colors ${
              activeTab === 'info'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            Dados &amp; Notas
          </button>
        </div>

        {/* Tab Contents */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'whatsapp' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Message Composer (7 cols) */}
              <div className="lg:col-span-7 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                      Compor Mensagem de WhatsApp
                    </span>
                    {whatsAppConfig.status === 'connected' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        Disparo Ativo
                      </span>
                    ) : (
                      <span className="text-[11px] text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                        WhatsApp Desconectado (use wa.me)
                      </span>
                    )}
                  </div>
                </div>

                {/* Template Selector */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Carregar Template Pronto:
                  </label>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => handleSelectTemplate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="">Escolher Modelo de Abordagem...</option>
                    {templates.map((tmpl) => (
                      <option key={tmpl.id} value={tmpl.id}>
                        {tmpl.title}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Variable chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Inserir tag:</span>
                  {['{nome}', '{empresa}', '{instagram}', '{anuncio_titulo}', '{nicho}'].map(
                    (tag) => (
                      <button
                        key={tag}
                        onClick={() => handleInsertTag(tag)}
                        className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 font-mono transition-colors border border-slate-700"
                      >
                        {tag}
                      </button>
                    )
                  )}
                </div>

                {/* Text area */}
                <div className="relative">
                  <textarea
                    rows={7}
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="Escreva a mensagem personalizada para o cliente..."
                    className="w-full p-3.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-emerald-500 leading-relaxed font-sans"
                  />
                  <div className="absolute bottom-2.5 right-3 text-[10px] text-slate-500">
                    {messageText.length} caracteres
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    onClick={handleSendViaConnectedWhatsApp}
                    disabled={sendingMessage || !messageText.trim()}
                    className="flex-1 py-2.5 px-4 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-950/60 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingMessage ? 'Disparando...' : 'Enviar pelo WhatsApp Conectado'}
                  </button>

                  <a
                    href={waWebUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2.5 px-4 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                    Abrir no Web (wa.me)
                  </a>

                  <button
                    onClick={handleCopyText}
                    className="p-2.5 rounded-xl text-slate-300 hover:bg-slate-800 border border-slate-700 transition-colors"
                    title="Copiar texto"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Right Column: Message History Timeline (5 cols) */}
              <div className="lg:col-span-5 bg-slate-950/60 border border-slate-800 rounded-xl p-4 flex flex-col h-[340px]">
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <span className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                    Histórico de Conversa
                  </span>
                  <button
                    onClick={handleSimulateLeadReply}
                    className="text-[10px] text-indigo-400 hover:text-indigo-300 underline font-medium"
                    title="Simula uma resposta realista do lead para testar o funil"
                  >
                    + Simular Resposta
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto py-3 space-y-3">
                  {lead.messagesHistory.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-500">
                      <Send className="w-8 h-8 stroke-[1.5] mb-2 text-slate-600" />
                      <p className="text-xs">Nenhuma mensagem enviada ainda.</p>
                      <p className="text-[10px] mt-1 text-slate-600">
                        Envie a primeira abordagem usando o formulário ao lado.
                      </p>
                    </div>
                  ) : (
                    lead.messagesHistory.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          msg.sender === 'user' ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[88%] p-3 rounded-2xl text-xs leading-relaxed ${
                            msg.sender === 'user'
                              ? 'bg-emerald-700/80 text-emerald-50 rounded-br-xs'
                              : 'bg-slate-800 text-slate-200 rounded-bl-xs'
                          }`}
                        >
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                          <div
                            className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                              msg.sender === 'user' ? 'text-emerald-200/70' : 'text-slate-400'
                            }`}
                          >
                            <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            {msg.sender === 'user' && <span>✓✓</span>}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Ad Intelligence Tab */}
          {activeTab === 'ad_intelligence' && lead.adData && (
            <div className="space-y-6">
              <div className="p-4 bg-blue-950/20 border border-blue-900/40 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-blue-400" />
                    <span className="text-xs font-bold text-blue-300">
                      Anúncio Detectado na Biblioteca de Anúncios da Meta
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    🔥 Ativo há {lead.adData.daysActive || 28} dias (Alta Escala)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                  <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800">
                    <span className="text-[11px] text-slate-400">Formato:</span>
                    <p className="text-xs font-semibold text-slate-200 mt-0.5">
                      {lead.adData.creativeFormat || 'Vídeo Reel'}
                    </p>
                  </div>
                  <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800">
                    <span className="text-[11px] text-slate-400">Ângulo do Gancho:</span>
                    <p className="text-xs font-semibold text-slate-200 mt-0.5">
                      {lead.adData.hookAngle || 'Dor & Prova Social'}
                    </p>
                  </div>
                  <div className="bg-slate-900/80 p-3 rounded-lg border border-slate-800">
                    <span className="text-[11px] text-slate-400">Oferta Anunciada:</span>
                    <p className="text-xs font-semibold text-slate-200 mt-0.5 truncate">
                      {lead.adData.offerSummary || 'Serviço Premium'}
                    </p>
                  </div>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-lg border border-slate-800">
                  <span className="text-[11px] font-semibold text-slate-400 block mb-1">
                    Headline / Copy Principal do Anúncio:
                  </span>
                  <p className="text-xs text-slate-200 italic leading-relaxed">
                    "{lead.adData.headline}"
                  </p>
                </div>
              </div>

              {/* Weak spots to leverage */}
              {lead.adData.weaknessesAndGaps && lead.adData.weaknessesAndGaps.length > 0 && (
                <div className="p-4 bg-amber-950/20 border border-amber-900/40 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                    <AlertCircle className="w-4 h-4 text-amber-400" />
                    Oportunidades de Abordagem (Pontos Fracos do Concorrente / Anunciante):
                  </div>
                  <ul className="text-xs text-amber-200/90 space-y-1.5 list-disc list-inside">
                    {lead.adData.weaknessesAndGaps.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Recommended Pitch */}
              {lead.adData.recommendedPitch && (
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      Abordagem Recomendada por IA:
                    </span>
                    <button
                      onClick={() => {
                        setMessageText(lead.adData?.recommendedPitch || '');
                        setActiveTab('whatsapp');
                      }}
                      className="text-xs text-emerald-400 hover:underline font-semibold"
                    >
                      Usar no WhatsApp →
                    </button>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed bg-slate-900 p-3 rounded-lg border border-slate-800">
                    {lead.adData.recommendedPitch}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Info & Notes Tab */}
          {activeTab === 'info' && (
            <div className="space-y-6">
              {/* Instagram Card if available */}
              {lead.instagramData && (
                <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Instagram className="w-4 h-4 text-pink-400" />
                      <span className="text-xs font-bold text-slate-200">
                        Perfil do Instagram: {lead.instagramData.handle}
                      </span>
                    </div>
                    {lead.instagramData.followersCount && (
                      <span className="text-xs font-bold text-slate-300 bg-slate-800 px-2 py-0.5 rounded">
                        {lead.instagramData.followersCount.toLocaleString('pt-BR')} seguidores
                      </span>
                    )}
                  </div>
                  {lead.instagramData.bio && (
                    <p className="text-xs text-slate-400 bg-slate-900 p-3 rounded-lg border border-slate-800 leading-relaxed">
                      {lead.instagramData.bio}
                    </p>
                  )}
                </div>
              )}

              {/* Tags */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-indigo-400" />
                  Tags e Marcadores
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {lead.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-slate-800 text-slate-300 border border-slate-700"
                    >
                      {tag}
                      <button
                        onClick={() => handleRemoveTag(tag)}
                        className="text-slate-400 hover:text-rose-400 ml-1"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddTag()}
                      placeholder="Adicionar tag..."
                      className="px-2 py-1 bg-slate-950 border border-slate-700 rounded-md text-xs text-slate-200 focus:outline-none focus:border-indigo-500 w-28"
                    />
                    <button
                      onClick={handleAddTag}
                      className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-xs rounded text-slate-300"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {/* Notes */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-300">
                  Anotações Internas do Lead
                </label>
                <textarea
                  rows={4}
                  value={editingNotes}
                  onChange={(e) => setEditingNotes(e.target.value)}
                  onBlur={handleSaveNotes}
                  placeholder="Insira detalhes sobre conversas, objeções, perfil e próximos passos..."
                  className="w-full p-3 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-indigo-500 leading-relaxed"
                />
                <div className="flex justify-end">
                  <button
                    onClick={handleSaveNotes}
                    className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 rounded-lg transition-colors"
                  >
                    Salvar Notas
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
