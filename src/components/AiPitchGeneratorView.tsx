import React, { useState } from 'react';
import {
  Sparkles,
  Send,
  Copy,
  Check,
  ExternalLink,
  Plus,
  RefreshCw,
  MessageSquare,
  Flame,
  Lightbulb,
} from 'lucide-react';
import { ApiService, PitchVariation } from '../services/api';
import { MessageTemplate } from '../types';
import { createWhatsAppWebUrl } from '../utils/formatters';

interface AiPitchGeneratorViewProps {
  onSaveAsTemplate: (tmpl: MessageTemplate) => void;
}

export const AiPitchGeneratorView: React.FC<AiPitchGeneratorViewProps> = ({
  onSaveAsTemplate,
}) => {
  const [contactName, setContactName] = useState('Dr. Marcelo Castro');
  const [companyName, setCompanyName] = useState('Castro Odontologia Digital');
  const [instagram, setInstagram] = useState('@castro.odonto');
  const [niche, setNiche] = useState('Odontologia & Lentes de Resina');
  const [adReference, setAdReference] = useState('Anúncio ativo há 35 dias oferecendo avaliação gratuita de lentes');
  const [customGoal, setCustomGoal] = useState('Agendar uma call de 15 minutos para apresentar o sistema de triagem WhatsApp');
  const [tone, setTone] = useState('Humano, consultivo, cordial e sem parecer vendedor chato');

  const [testPhone, setTestPhone] = useState('+55 11 99999-8888');

  const [isLoading, setIsLoading] = useState(false);
  const [pitches, setPitches] = useState<PitchVariation[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const results = await ApiService.generatePitches({
        contactName,
        companyName,
        instagram,
        niche,
        adReference,
        customGoal,
        tone,
      });
      setPitches(results);
    } catch (err: any) {
      setPitches([]);
      setErrorMessage(
        err?.message || 'Falha ao gerar abordagens com Gemini 2.5 Flash.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSave = (pitch: PitchVariation) => {
    const tmpl: MessageTemplate = {
      id: `tmpl-ai-${Date.now()}`,
      title: `✨ IA: ${pitch.title}`,
      category: 'ad_hook',
      content: pitch.text,
      variables: ['{nome}', '{empresa}', '{instagram}'],
    };
    onSaveAsTemplate(tmpl);
    setSavedId(pitch.id);
    setTimeout(() => setSavedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-purple-950/60 via-slate-900 to-indigo-950/50 border border-purple-900/40 rounded-3xl p-6 md:p-8 space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30">
          <Sparkles className="w-3.5 h-3.5 text-purple-400" />
          Laboratório de Copywriting com Gemini 2.5 Flash
        </div>
        <h1 className="text-2xl font-extrabold text-white tracking-tight">
          Gerador de Abordagens Persuasivas para WhatsApp
        </h1>
        <p className="text-xs md:text-sm text-slate-300 leading-relaxed max-w-2xl">
          Crie mensagens de prospecção fria que geram empatia imediata, citam dados reais do anúncio ou do perfil e incentivam respostas naturais.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form (5 cols) */}
        <div className="lg:col-span-5 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-purple-400" />
            Parâmetros do Lead
          </h2>

          <form onSubmit={handleGenerate} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nome do Lead / Decisor:
                </label>
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Empresa:
                </label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Instagram (@):
                </label>
                <input
                  type="text"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-purple-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Nicho:
                </label>
                <input
                  type="text"
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-purple-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Referência do Anúncio / O que eles anunciam:
              </label>
              <textarea
                rows={2}
                value={adReference}
                onChange={(e) => setAdReference(e.target.value)}
                className="w-full p-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Objetivo do Primeiro Contato:
              </label>
              <input
                type="text"
                value={customGoal}
                onChange={(e) => setCustomGoal(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-purple-500"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 px-4 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-purple-950/60 transition-all cursor-pointer"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Gerando com Gemini 2.5 Flash...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Gerar 3 Variações de Mensagem
                </>
              )}
            </button>

            {errorMessage && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300">
                {errorMessage}
              </div>
            )}
          </form>
        </div>

        {/* Right Pitches List (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-purple-400" />
              Abordagens Estratégicas Geradas
            </h3>
            {pitches.length > 0 && (
              <span className="text-xs text-emerald-400 font-semibold">
                ✓ {pitches.length} variações prontas
              </span>
            )}
          </div>

          {pitches.length === 0 && !isLoading && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
                <Sparkles className="w-6 h-6" />
              </div>
              <p className="text-xs text-slate-400 max-w-sm">
                Preencha os dados do lead ao lado e clique em "Gerar 3 Variações" para receber copys otimizadas para prospecção no WhatsApp.
              </p>
            </div>
          )}

          {pitches.map((pitch) => (
            <div
              key={pitch.id}
              className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3 shadow-lg"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-purple-300">{pitch.title}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleCopy(pitch.id, pitch.text)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 text-xs flex items-center gap-1 transition-colors"
                    title="Copiar texto"
                  >
                    {copiedId === pitch.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => handleSave(pitch)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 text-xs flex items-center gap-1 transition-colors"
                    title="Salvar nos Modelos do CRM"
                  >
                    {savedId === pitch.id ? (
                      <span className="text-purple-400">Salvo!</span>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Salvar Template</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Message Bubble */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs text-slate-100 font-sans leading-relaxed whitespace-pre-wrap">
                {pitch.text}
              </div>

              {/* Pitch Explanation & Test Button */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <span className="text-[11px] text-slate-400 italic">
                  💡 {pitch.explanation}
                </span>

                <a
                  href={createWhatsAppWebUrl(testPhone, pitch.text)}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 font-semibold flex items-center gap-1.5 border border-emerald-500/30 transition-colors"
                >
                  <Send className="w-3 h-3" />
                  <span>Testar no WhatsApp</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
