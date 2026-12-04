import React, { useState } from 'react';
import {
  Search,
  Sparkles,
  Megaphone,
  DollarSign,
  AlertCircle,
  Plus,
  ExternalLink,
  Flame,
  CheckCircle2,
  RefreshCw,
  Send,
  Zap,
} from 'lucide-react';
import { AdLibraryItem, Lead } from '../types';
import { ApiService, AdAnalysisResponse } from '../services/api';

interface AdLibraryViewProps {
  ads: AdLibraryItem[];
  leads: Lead[];
  onImportAdAsLead: (ad: AdLibraryItem) => void;
  onSelectLeadByInstagram: (instagram: string) => void;
  onAddDiscoveredAds?: (discoveredAds: AdLibraryItem[]) => void;
}

export const AdLibraryView: React.FC<AdLibraryViewProps> = ({
  ads,
  leads,
  onImportAdAsLead,
  onSelectLeadByInstagram,
  onAddDiscoveredAds,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNiche, setSelectedNiche] = useState('all');
  const [onlyScalingAds, setOnlyScalingAds] = useState(false);
  const [isSearchingAds, setIsSearchingAds] = useState(false);
  const [adSearchError, setAdSearchError] = useState<string | null>(null);
  const [adSearchSources, setAdSearchSources] = useState<{ title: string; url: string }[]>([]);

  // AI live analyzer state
  const [inputUrl, setInputUrl] = useState('https://www.facebook.com/ads/library/?id=98218731293');
  const [inputBrandName, setInputBrandName] = useState('Dra. Luiza Martins Odontologia');
  const [inputRawCopy, setInputRawCopy] = useState(
    'Transforme seu sorriso em até 3 consultas com escaneamento 3D. Avaliação personalizada para implantes e alinhadores em São Paulo. Fale com nossa equipe no WhatsApp.'
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState<string>('');
  const [analysisResult, setAnalysisResult] = useState<AdAnalysisResponse | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  // Check which ads are already imported as leads
  const importedInstagrams = new Set(leads.map((l) => l.instagram.toLowerCase()));

  const niches = Array.from(new Set(ads.map((a) => a.targetNiche)));

  const filteredAds = ads.filter((ad) => {
    const matchesSearch =
      ad.brandName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ad.headline.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ad.copy.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ad.instagramHandle.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ad.targetNiche.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesNiche = selectedNiche === 'all' || ad.targetNiche === selectedNiche;
    const matchesScaling = !onlyScalingAds || ad.daysActive >= 25;

    return matchesSearch && matchesNiche && matchesScaling;
  });

  const handleLiveGoogleAdSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = searchQuery.trim();
    const niche = selectedNiche !== 'all' ? selectedNiche : '';

    if (!query && !niche) {
      setAdSearchError('Digite um termo, marca ou nicho no campo de busca para consultar no Google.');
      return;
    }

    setIsSearchingAds(true);
    setAdSearchError(null);
    setAdSearchSources([]);

    try {
      const result = await ApiService.searchAds({ query, niche });
      if (result.ads.length > 0 && onAddDiscoveredAds) {
        onAddDiscoveredAds(result.ads);
      }
      setAdSearchSources(result.sources || []);
    } catch (err: any) {
      console.warn('Google ad search error:', err);
      setAdSearchError(
        err?.message || 'Não foi possível buscar anunciantes via Google AI. Verifique o token da API.'
      );
    } finally {
      setIsSearchingAds(false);
    }
  };

  const handleRunAiAnalysis = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    let targetUrl = inputUrl.trim();
    let targetBrand = inputBrandName.trim();
    let targetCopy = inputRawCopy.trim();

    if (!targetUrl && !targetCopy && !targetBrand) {
      setAnalysisError('Informe o link do anúncio, nome do anunciante ou texto da copy para analisar.');
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);
    setAnalysisStep('Conectando ao Google Gemini com Busca em tempo real...');

    const step1 = window.setTimeout(() => {
      setAnalysisStep('Pesquisando anunciante no Google e analisando copy e ganchos...');
    }, 1000);

    const step2 = window.setTimeout(() => {
      setAnalysisStep('Mapeando brechas de conversão e gerando pitch de WhatsApp...');
    }, 2400);

    try {
      const result = await ApiService.analyzeAd({
        url: targetUrl,
        rawText: targetCopy,
        brandName: targetBrand,
        niche: selectedNiche !== 'all' ? selectedNiche : 'Geral',
      });
      setAnalysisResult(result);
    } catch (err: any) {
      console.warn('API analyze error:', err);
      setAnalysisResult(null);
      setAnalysisError(
        err?.message || 'Falha ao analisar anúncio com a API do Google. Verifique a configuração do token.'
      );
    } finally {
      window.clearTimeout(step1);
      window.clearTimeout(step2);
      setIsAnalyzing(false);
      setAnalysisStep('');
    }
  };

  const handleImportAnalysisResult = () => {
    if (!analysisResult) return;
    const newAdItem: AdLibraryItem = {
      id: `ad-custom-${Date.now()}`,
      brandName: analysisResult.brandName,
      instagramHandle: `@${analysisResult.brandName.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '')}`,
      pageName: analysisResult.brandName,
      pageCategory: analysisResult.targetAudience,
      headline: analysisResult.headline,
      copy: analysisResult.offerSummary,
      mediaType: 'video',
      mediaThumbnail: 'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=600&q=80',
      startDate: new Date().toISOString().slice(0, 10),
      daysActive: analysisResult.estimatedDaysActive || 24,
      platforms: ['instagram', 'facebook'],
      estimatedSpend: 'R$ 6.000 - R$ 12.000 / mês',
      hookAngle: analysisResult.hookAngle,
      targetNiche: 'Segmento Analisado',
      adUrl: inputUrl || 'https://www.facebook.com/ads/library',
      weaknesses: analysisResult.weaknessesAndGaps,
      suggestedAngle: analysisResult.pitchAngle,
      suggestedPitch: analysisResult.recommendedWhatsappMessage,
    };

    onImportAdAsLead(newAdItem);
    setAnalysisResult(null);
  };

  const handleLoadSample = (sampleType: 'odonto' | 'imoveis' | 'estetica') => {
    if (sampleType === 'odonto') {
      setInputUrl('https://www.facebook.com/ads/library/?id=98218731293');
      setInputBrandName('Dra. Luiza Martins Odontologia');
      setInputRawCopy('Transforme seu sorriso em até 3 consultas com escaneamento 3D sem dor. Avaliação personalizada para implantes e alinhadores em SP.');
    } else if (sampleType === 'imoveis') {
      setInputUrl('https://www.facebook.com/ads/library/?id=44810294112');
      setInputBrandName('Alphaville Prime Imóveis');
      setInputRawCopy('Casas inteligentes com 4 a 6 suítes e lazer completo a 25 min da Faria Lima. Agende uma visita VIP com nosso consultor especialista.');
    } else {
      setInputUrl('https://www.facebook.com/ads/library/?id=33109281729');
      setInputBrandName('Instituto Harmonique Estética');
      setInputRawCopy('Preenchimento labial e Botox com efeito natural e duradouro. Mais de 3.200 pacientes atendidas. Envie uma mensagem e receba o catálogo.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Banner / Explanation */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-blue-950/60 via-slate-900 to-indigo-950/50 border border-blue-900/40 p-6 md:p-8">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30">
            <Megaphone className="w-3.5 h-3.5" />
            Meta Ad Library Intelligence Engine
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
            Análise e Importação da Biblioteca de Anúncios
          </h1>
          <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
            Identifique empresas investindo pesado em anúncios na Meta, descubra suas brechas de atendimento no WhatsApp e importe contatos já qualificados diretamente para o funil comercial com argumentos irrecusáveis.
          </p>
        </div>
      </div>

      {/* AI Live Inspector Form */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                Analisador Inteligente de Anúncio (Meta / Instagram)
              </h2>
              <p className="text-xs text-slate-400">
                Cole o link ou texto de qualquer anúncio para extrair dores, público-alvo e abordagem de WhatsApp
              </p>
            </div>
          </div>

          {/* Quick presets */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-500 text-[11px]">Exemplos:</span>
            <button
              type="button"
              onClick={() => handleLoadSample('odonto')}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-300 text-[11px] font-medium border border-slate-700 cursor-pointer"
            >
              Odonto 3D
            </button>
            <button
              type="button"
              onClick={() => handleLoadSample('imoveis')}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-300 text-[11px] font-medium border border-slate-700 cursor-pointer"
            >
              Imóveis Luxo
            </button>
            <button
              type="button"
              onClick={() => handleLoadSample('estetica')}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-blue-300 text-[11px] font-medium border border-slate-700 cursor-pointer"
            >
              Estética
            </button>
          </div>
        </div>

        <form onSubmit={handleRunAiAnalysis} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Link da Biblioteca de Anúncios (Facebook Ad Library) ou ID:
              </label>
              <input
                type="text"
                value={inputUrl}
                onChange={(e) => setInputUrl(e.target.value)}
                placeholder="https://www.facebook.com/ads/library/?id=123456789..."
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Nome do Anunciante / Marca:
              </label>
              <input
                type="text"
                value={inputBrandName}
                onChange={(e) => setInputBrandName(e.target.value)}
                placeholder="Ex: Dra. Mariana Odonto, Alpha Prime..."
                className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Texto ou Transcrição da Copy do Anúncio:
            </label>
            <textarea
              rows={2}
              value={inputRawCopy}
              onChange={(e) => setInputRawCopy(e.target.value)}
              placeholder="Ex: Cansado de sofrer com dores no joelho? Conheça nosso tratamento inovador..."
              className="w-full px-3.5 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>

          {analysisStep && (
            <div className="p-3 bg-blue-950/30 border border-blue-900/40 rounded-xl text-xs text-blue-300 flex items-center gap-2 animate-pulse">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>{analysisStep}</span>
            </div>
          )}

          {analysisError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{analysisError}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isAnalyzing}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center gap-2 transition-all shadow-md shadow-blue-950/50 cursor-pointer"
            >
              {isAnalyzing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Analisando Anúncio com IA...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-blue-200" />
                  <span>Extrair Inteligência do Anúncio</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* AI Analysis Result Card */}
        {analysisResult && (
          <div className="mt-4 p-5 bg-slate-950 border border-emerald-500/30 rounded-2xl space-y-4 animate-in fade-in">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4" />
                <span>Análise Concluída: {analysisResult.brandName}</span>
              </div>
              <button
                type="button"
                onClick={handleImportAnalysisResult}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/40 transition-all cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Importar como Lead no CRM Agora
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-400 text-[11px]">Formato &amp; Ângulo:</span>
                <p className="font-semibold text-slate-200 mt-0.5">
                  {analysisResult.hookAngle} • {analysisResult.creativeFormat}
                </p>
              </div>
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-400 text-[11px]">Público Alvo:</span>
                <p className="font-semibold text-slate-200 mt-0.5 truncate">
                  {analysisResult.targetAudience}
                </p>
              </div>
              <div className="bg-slate-900 p-3 rounded-xl border border-slate-800">
                <span className="text-slate-400 text-[11px]">Tempo Ativo Estimado:</span>
                <p className="font-semibold text-emerald-400 mt-0.5">
                  ~{analysisResult.estimatedDaysActive} dias em escala
                </p>
              </div>
            </div>

            {analysisResult.weaknessesAndGaps.length > 0 && (
              <div className="p-3 bg-amber-950/20 border border-amber-900/40 rounded-xl text-xs space-y-1">
                <span className="font-bold text-amber-300">Oportunidades de Venda (Brechas Identificadas):</span>
                <ul className="list-disc list-inside text-amber-200/80 space-y-0.5">
                  {analysisResult.weaknessesAndGaps.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl text-xs space-y-1.5">
              <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                <Send className="w-3 h-3" />
                Pitch Recomendado para Enviar no WhatsApp:
              </span>
              <p className="text-slate-200 bg-slate-950 p-3 rounded-lg border border-slate-800 font-sans leading-relaxed">
                {analysisResult.recommendedWhatsappMessage}
              </p>
            </div>

            {analysisResult.sources && analysisResult.sources.length > 0 && (
              <div className="p-3 bg-slate-900/70 border border-slate-800 rounded-xl text-xs space-y-1.5">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Fontes encontradas no Google:
                </span>
                <div className="flex flex-wrap gap-2">
                  {analysisResult.sources.map((src, idx) => (
                    <a
                      key={idx}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-blue-300 inline-flex items-center gap-1 max-w-xs truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{src.title}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Database of Scraped Meta Ads */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-blue-400" />
              Anúncios Monitorados na Biblioteca da Meta ({filteredAds.length})
            </h3>
            <p className="text-xs text-slate-400">
              Filtre a lista local ou pesquise novos anunciantes em tempo real usando o token do Google
            </p>
          </div>

          <form onSubmit={handleLiveGoogleAdSearch} className="flex flex-wrap items-center gap-2.5">
            {/* Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar anunciante ou nicho..."
                className="pl-8 pr-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 w-52"
              />
            </div>

            {/* Live Google Search trigger */}
            <button
              type="submit"
              disabled={isSearchingAds}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors cursor-pointer"
            >
              {isSearchingAds ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Buscando...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Buscar no Google</span>
                </>
              )}
            </button>

            {/* Niche */}
            <select
              value={selectedNiche}
              onChange={(e) => setSelectedNiche(e.target.value)}
              className="px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-300 focus:outline-none cursor-pointer"
            >
              <option value="all">Todos os Nichos</option>
              {niches.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>

            {/* Scaling filter toggle */}
            <button
              type="button"
              onClick={() => setOnlyScalingAds(!onlyScalingAds)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                onlyScalingAds
                  ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>&gt;25 Dias Ativo</span>
            </button>
          </form>
        </div>

        {adSearchError && (
          <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{adSearchError}</span>
          </div>
        )}

        {adSearchSources.length > 0 && (
          <div className="p-3 bg-slate-900/70 border border-slate-800 rounded-xl text-xs flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-400">Fontes Google:</span>
            {adSearchSources.map((src, idx) => (
              <a
                key={idx}
                href={src.url}
                target="_blank"
                rel="noreferrer"
                className="px-2 py-0.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-blue-300 inline-flex items-center gap-1 max-w-[200px] truncate"
              >
                <ExternalLink className="w-3 h-3 shrink-0" />
                <span className="truncate">{src.title}</span>
              </a>
            ))}
          </div>
        )}

        {/* Ad Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredAds.map((ad) => {
            const isImported = importedInstagrams.has(ad.instagramHandle.toLowerCase());

            return (
              <div
                key={ad.id}
                className="bg-slate-900/80 border border-slate-800 hover:border-slate-700 rounded-2xl overflow-hidden shadow-lg flex flex-col justify-between transition-all group"
              >
                {/* Media Preview Thumbnail & Badges */}
                <div className="relative h-44 bg-slate-950 overflow-hidden">
                  <img
                    src={ad.mediaThumbnail}
                    alt={ad.headline}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-90"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent" />

                  {/* Top Left Format */}
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/70 backdrop-blur-md text-slate-200 border border-white/10">
                      {ad.mediaType.toUpperCase()}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/80 backdrop-blur-md text-white flex items-center gap-1">
                      <Flame className="w-2.5 h-2.5" />
                      {ad.daysActive} dias ativo
                    </span>
                  </div>

                  {/* Top Right Ad Library Link */}
                  <a
                    href={ad.adUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 text-slate-300 hover:text-white backdrop-blur-md transition-colors"
                    title="Ver Anúncio Original na Biblioteca de Anúncios da Meta"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  {/* Bottom Brand Info */}
                  <div className="absolute bottom-3 left-3 right-3">
                    <h4 className="text-sm font-bold text-white line-clamp-1">{ad.brandName}</h4>
                    <span className="text-[11px] text-pink-400 font-medium">
                      {ad.instagramHandle}
                    </span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-slate-200 line-clamp-2 leading-relaxed">
                      "{ad.headline}"
                    </p>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 border-y border-slate-800/80 py-2">
                      <span className="flex items-center gap-1">
                        <DollarSign className="w-3 h-3 text-emerald-400" />
                        {ad.estimatedSpend}
                      </span>
                      <span className="bg-slate-800 px-2 py-0.5 rounded text-[10px] text-slate-300">
                        {ad.targetNiche}
                      </span>
                    </div>

                    <div className="bg-amber-950/20 border border-amber-900/30 p-2.5 rounded-xl space-y-1">
                      <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        Oportunidade Comercial:
                      </span>
                      <p className="text-[11px] text-amber-200/90 leading-tight">
                        {ad.weaknesses[0] || 'Otimizar conversão do WhatsApp pós-clique'}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2">
                    {isImported ? (
                      <button
                        type="button"
                        onClick={() => onSelectLeadByInstagram(ad.instagramHandle)}
                        className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 font-semibold text-xs flex items-center justify-center gap-1.5 border border-emerald-500/30 transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        Lead Já no CRM (Ver Detalhes)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onImportAdAsLead(ad)}
                        className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-all shadow-md shadow-blue-950/50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Importar Anunciante para o Funil
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
