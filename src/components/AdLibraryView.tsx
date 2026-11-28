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
  Globe,
  Database,
} from 'lucide-react';
import { AdLibraryItem, Lead } from '../types';
import {
  ApiService,
  AdAnalysisResponse,
  RealMetaAdResult,
} from '../services/api';

interface AdLibraryViewProps {
  ads: AdLibraryItem[];
  leads: Lead[];
  onImportAdAsLead: (ad: AdLibraryItem) => void;
  onSelectLeadByInstagram: (instagram: string) => void;
}

export const AdLibraryView: React.FC<AdLibraryViewProps> = ({
  ads,
  leads,
  onImportAdAsLead,
  onSelectLeadByInstagram,
}) => {
  // Real Meta Ad Library live search state (Apify + Meta Ad Library API)
  const [liveQuery, setLiveQuery] = useState('');
  const [liveCountry, setLiveCountry] = useState('BR');
  const [liveActiveStatus, setLiveActiveStatus] = useState<'active' | 'inactive' | 'all'>('active');
  const [liveProvider, setLiveProvider] = useState<'auto' | 'apify' | 'meta_api'>('auto');
  const [liveLimit, setLiveLimit] = useState(12);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [liveAds, setLiveAds] = useState<RealMetaAdResult[]>([]);
  const [liveProviderUsed, setLiveProviderUsed] = useState<'apify' | 'meta_ad_library_api' | null>(null);
  const [liveSearchError, setLiveSearchError] = useState<string | null>(null);
  const [hasSearchedLive, setHasSearchedLive] = useState(false);

  // Local filter state for monitored ads
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNiche, setSelectedNiche] = useState('all');
  const [onlyScalingAds, setOnlyScalingAds] = useState(false);

  // AI live analyzer state
  const [inputUrl, setInputUrl] = useState('');
  const [inputBrandName, setInputBrandName] = useState('');
  const [inputRawCopy, setInputRawCopy] = useState('');
  const [inputDaysActive, setInputDaysActive] = useState<number | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStep, setAnalysisStep] = useState<string>('');
  const [analysisResult, setAnalysisResult] = useState<AdAnalysisResponse | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const importedInstagrams = new Set(
    leads.map((l) => l.instagram.toLowerCase()).filter(Boolean)
  );
  const importedCompanies = new Set(
    leads.map((l) => l.company.toLowerCase()).filter(Boolean)
  );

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

  const handleLiveMetaSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanInput = liveQuery.trim();
    if (!cleanInput) {
      setLiveSearchError('Informe uma palavra-chave, nome de anunciante ou URL da Biblioteca de Anúncios da Meta.');
      return;
    }

    setIsSearchingLive(true);
    setLiveSearchError(null);
    setHasSearchedLive(true);

    try {
      const isUrl = /^https?:\/\//i.test(cleanInput);
      const response = await ApiService.searchMetaAds({
        query: isUrl ? undefined : cleanInput,
        url: isUrl ? cleanInput : undefined,
        country: liveCountry,
        activeStatus: liveActiveStatus,
        limit: liveLimit,
        provider: liveProvider,
      });

      setLiveAds(response.data);
      setLiveProviderUsed(response.provider);
    } catch (err: any) {
      setLiveAds([]);
      setLiveProviderUsed(null);
      setLiveSearchError(
        err?.message || 'Falha ao consultar a Biblioteca de Anúncios da Meta.'
      );
    } finally {
      setIsSearchingLive(false);
    }
  };

  const handleAnalyzeLiveAd = async (ad: RealMetaAdResult) => {
    setInputUrl(ad.adUrl);
    setInputBrandName(ad.brandName);
    setInputRawCopy(ad.copy || ad.headline);
    setInputDaysActive(ad.daysActive);
    await runAiAnalysis({
      url: ad.adUrl,
      brandName: ad.brandName,
      rawText: ad.copy || ad.headline,
      niche: ad.targetNiche || 'Geral',
      daysActive: ad.daysActive,
    });
  };

  const handleImportRealMetaAd = (ad: RealMetaAdResult) => {
    const newAdItem: AdLibraryItem = {
      id: `ad-real-${ad.id}`,
      brandName: ad.brandName,
      instagramHandle: ad.instagramHandle || '',
      pageName: ad.pageName,
      pageCategory: ad.pageCategory,
      headline: ad.headline,
      copy: ad.copy,
      mediaType: ad.mediaType,
      mediaThumbnail: ad.mediaThumbnail || '',
      startDate: ad.startDate || '',
      daysActive: ad.daysActive ?? 0,
      platforms: ad.platforms,
      estimatedSpend: ad.estimatedSpend || 'Não divulgado pela Meta',
      hookAngle: ad.ctaText || 'Campanha Meta Ads',
      targetNiche: ad.targetNiche || ad.pageCategory || 'Meta Ads',
      adUrl: ad.adUrl,
      weaknesses: [],
      suggestedAngle: '',
      suggestedPitch: '',
      phone: ad.phone || '',
      email: ad.email || '',
      sourceProvider: ad.sourceProvider,
    };

    onImportAdAsLead(newAdItem);
  };

  const runAiAnalysis = async (params: {
    url: string;
    brandName: string;
    rawText: string;
    niche: string;
    daysActive: number | null;
  }) => {
    setIsAnalyzing(true);
    setAnalysisError(null);
    setAnalysisResult(null);
    setAnalysisStep('Conectando ao motor de IA (Gemini 2.5 Flash)...');

    const stepTimer1 = setTimeout(() => {
      setAnalysisStep('Analisando copy, ganchos e dados reais do anúncio...');
    }, 900);

    const stepTimer2 = setTimeout(() => {
      setAnalysisStep('Mapeando oportunidades comerciais e gerando pitch de WhatsApp...');
    }, 2000);

    try {
      const result = await ApiService.analyzeAd({
        url: params.url || undefined,
        rawText: params.rawText || undefined,
        brandName: params.brandName || undefined,
        niche: params.niche,
        daysActive: params.daysActive,
        fetchLive: Boolean(params.url && !params.rawText),
      });
      setAnalysisResult(result);
    } catch (err: any) {
      setAnalysisError(
        err?.message || 'Falha ao analisar anúncio com Gemini 2.5 Flash.'
      );
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
      setIsAnalyzing(false);
      setAnalysisStep('');
    }
  };

  const handleRunAiAnalysis = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const targetUrl = inputUrl.trim();
    const targetBrand = inputBrandName.trim();
    const targetCopy = inputRawCopy.trim();

    if (!targetUrl && !targetCopy && !targetBrand) {
      setAnalysisError('Informe o link da Biblioteca de Anúncios, o nome da marca ou o texto do anúncio.');
      return;
    }

    await runAiAnalysis({
      url: targetUrl,
      brandName: targetBrand,
      rawText: targetCopy,
      niche: selectedNiche !== 'all' ? selectedNiche : 'Geral',
      daysActive: inputDaysActive,
    });
  };

  const handleImportAnalysisResult = () => {
    if (!analysisResult) return;
    const formatLower = (analysisResult.creativeFormat || '').toLowerCase();
    const mediaType: 'video' | 'carousel' | 'image' = formatLower.includes('vídeo') || formatLower.includes('video')
      ? 'video'
      : formatLower.includes('carrossel') || formatLower.includes('carousel')
        ? 'carousel'
        : 'image';

    const newAdItem: AdLibraryItem = {
      id: `ad-custom-${Date.now()}`,
      brandName: analysisResult.brandName,
      instagramHandle: analysisResult.instagramHandle || '',
      pageName: analysisResult.brandName,
      pageCategory: analysisResult.targetAudience,
      headline: analysisResult.headline,
      copy: analysisResult.offerSummary,
      mediaType,
      mediaThumbnail: analysisResult.mediaThumbnail || '',
      startDate: '',
      daysActive: analysisResult.estimatedDaysActive ?? 0,
      platforms: ['instagram', 'facebook'],
      estimatedSpend: analysisResult.estimatedSpend || 'Não divulgado',
      hookAngle: analysisResult.hookAngle,
      targetNiche: selectedNiche !== 'all' ? selectedNiche : 'Segmento Analisado',
      adUrl: inputUrl || 'https://www.facebook.com/ads/library/',
      weaknesses: analysisResult.weaknessesAndGaps || [],
      suggestedAngle: analysisResult.pitchAngle,
      suggestedPitch: analysisResult.recommendedWhatsappMessage,
      phone: analysisResult.phone || '',
      email: analysisResult.email || '',
      sourceProvider: analysisResult.sourceProvider || undefined,
    };

    onImportAdAsLead(newAdItem);
    setAnalysisResult(null);
  };

  return (
    <div className="space-y-8">
      {/* Top Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-blue-950/60 via-slate-900 to-indigo-950/50 border border-blue-900/40 p-6 md:p-8">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30">
            <Megaphone className="w-3.5 h-3.5" />
            Meta Ad Library • Busca Real (Apify + Meta API) &amp; Gemini 2.5 Flash
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
            Busca Real e Análise da Biblioteca de Anúncios da Meta
          </h1>
          <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
            Pesquise anúncios reais ativos na Biblioteca de Anúncios da Meta via Apify ou Meta Ad Library API, analise criativos com Gemini 2.5 Flash e importe anunciantes para o CRM sem dados simulados.
          </p>
        </div>
      </div>

      {/* Real Meta Ad Library Search Panel */}
      <div className="bg-slate-900/90 border border-blue-900/50 rounded-2xl p-6 shadow-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                Busca Real na Biblioteca de Anúncios da Meta
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Dados Reais
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Consulte por palavra-chave (ex: "implante dentário", "clínica estética") ou cole uma URL direta da Meta Ad Library
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleLiveMetaSearch} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Palavra-chave, Marca ou URL da Ad Library:
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-blue-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={liveQuery}
                  onChange={(e) => setLiveQuery(e.target.value)}
                  placeholder="Ex: odontologia implantes ou https://www.facebook.com/ads/library/?..."
                  className="w-full pl-9 pr-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">País:</label>
              <select
                value={liveCountry}
                onChange={(e) => setLiveCountry(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="BR">Brasil (BR)</option>
                <option value="PT">Portugal (PT)</option>
                <option value="US">Estados Unidos (US)</option>
                <option value="ALL">Todos (ALL)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">Status:</label>
              <select
                value={liveActiveStatus}
                onChange={(e) => setLiveActiveStatus(e.target.value as 'active' | 'inactive' | 'all')}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="active">Somente Ativos</option>
                <option value="all">Todos</option>
                <option value="inactive">Inativos</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <label className="block text-xs font-semibold text-slate-300 mb-1">Provedor Real:</label>
              <select
                value={liveProvider}
                onChange={(e) => setLiveProvider(e.target.value as 'auto' | 'apify' | 'meta_api')}
                className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="auto">Automático (Apify → Meta API)</option>
                <option value="apify">Apify (Facebook Ads Scraper)</option>
                <option value="meta_api">Meta Ad Library API Oficial</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>Limite de anúncios:</span>
              <select
                value={liveLimit}
                onChange={(e) => setLiveLimit(parseInt(e.target.value, 10))}
                className="px-2.5 py-1 bg-slate-950 border border-slate-700 rounded-lg text-xs text-slate-200 cursor-pointer"
              >
                <option value={6}>6</option>
                <option value={12}>12</option>
                <option value={20}>20</option>
                <option value={30}>30</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={isSearchingLive}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center gap-2 transition-all shadow-md shadow-blue-950/50 cursor-pointer"
            >
              {isSearchingLive ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Consultando Biblioteca Real da Meta...</span>
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5" />
                  <span>Buscar Anúncios Reais</span>
                </>
              )}
            </button>
          </div>
        </form>

        {liveSearchError && (
          <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Não foi possível completar a busca real</p>
              <p className="text-rose-300/90">{liveSearchError}</p>
            </div>
          </div>
        )}

        {/* Real Search Results */}
        {hasSearchedLive && !isSearchingLive && !liveSearchError && (
          <div className="space-y-4 pt-2 border-t border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-100">
                <Database className="w-4 h-4 text-emerald-400" />
                <span>Resultados Reais Encontrados ({liveAds.length})</span>
                {liveProviderUsed && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Fonte: {liveProviderUsed === 'apify' ? 'Apify' : 'Meta Ad Library API'}
                  </span>
                )}
              </div>
            </div>

            {liveAds.length === 0 ? (
              <div className="p-6 bg-slate-950 border border-slate-800 rounded-xl text-center text-xs text-slate-400">
                Nenhum anúncio real retornado para essa busca. Tente outra palavra-chave, altere o status ou selecione outro país.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {liveAds.map((ad) => {
                  const isImported =
                    (ad.instagramHandle &&
                      importedInstagrams.has(ad.instagramHandle.toLowerCase())) ||
                    importedCompanies.has(ad.pageName.toLowerCase());

                  return (
                    <div
                      key={ad.id}
                      className="bg-slate-950 border border-slate-800 hover:border-blue-700/60 rounded-2xl overflow-hidden flex flex-col justify-between transition-all"
                    >
                      <div className="relative h-40 bg-slate-900 overflow-hidden flex items-center justify-center">
                        {ad.mediaThumbnail ? (
                          <img
                            src={ad.mediaThumbnail}
                            alt={ad.headline}
                            className="w-full h-full object-cover opacity-90"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-slate-500 gap-1.5">
                            <Megaphone className="w-7 h-7 text-slate-600" />
                            <span className="text-[10px]">Sem prévia de imagem</span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent" />

                        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/75 text-slate-200 border border-white/10">
                            {ad.mediaType.toUpperCase()}
                          </span>
                          {ad.daysActive !== null && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600/90 text-white flex items-center gap-1">
                              <Flame className="w-2.5 h-2.5" />
                              {ad.daysActive}d ativo
                            </span>
                          )}
                        </div>

                        <a
                          href={ad.adUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="absolute top-2.5 right-2.5 p-1.5 rounded-full bg-black/70 text-slate-300 hover:text-white transition-colors"
                          title="Abrir na Biblioteca de Anúncios da Meta"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>

                        <div className="absolute bottom-2.5 left-3 right-3">
                          <h4 className="text-sm font-bold text-white line-clamp-1">
                            {ad.brandName}
                          </h4>
                          {ad.instagramHandle ? (
                            <span className="text-[11px] text-pink-400 font-mono">
                              {ad.instagramHandle}
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">
                              {ad.platforms.join(' • ').toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                        <div className="space-y-2">
                          <p className="text-xs font-semibold text-slate-200 line-clamp-2">
                            {ad.headline}
                          </p>
                          {ad.copy && (
                            <p className="text-[11px] text-slate-400 line-clamp-3 leading-relaxed">
                              {ad.copy}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 border-t border-slate-800 pt-2">
                            <span>
                              Início: {ad.startDate || 'Não informado'}
                            </span>
                            {ad.estimatedSpend && (
                              <span className="text-emerald-400 font-semibold">
                                {ad.estimatedSpend}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleAnalyzeLiveAd(ad)}
                            className="w-full py-1.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-blue-300 font-semibold text-xs flex items-center justify-center gap-1.5 border border-slate-700 transition-colors cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Analisar com Gemini 2.5 Flash
                          </button>

                          {isImported && ad.instagramHandle ? (
                            <button
                              type="button"
                              onClick={() => onSelectLeadByInstagram(ad.instagramHandle!)}
                              className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 font-semibold text-xs flex items-center justify-center gap-1.5 border border-emerald-500/30 transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                              Lead Já no CRM
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleImportRealMetaAd(ad)}
                              className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Importar Anunciante Real
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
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
                Analisador Inteligente de Anúncio (Gemini 2.5 Flash)
              </h2>
              <p className="text-xs text-slate-400">
                Cole o link ou copy de um anúncio real para extrair dores, público-alvo e abordagem de WhatsApp
              </p>
            </div>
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
                onChange={(e) => {
                  setInputUrl(e.target.value);
                  setInputDaysActive(null);
                }}
                placeholder="https://www.facebook.com/ads/library/?id=..."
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
                placeholder="Nome real da empresa ou página"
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
              placeholder="Cole a copy real do anúncio (opcional se a URL da Ad Library puder ser consultada via Apify/Meta API)..."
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
                  <span>Analisando com Gemini 2.5 Flash...</span>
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
                <span className="text-slate-400 text-[11px]">Tempo Ativo:</span>
                <p className="font-semibold text-emerald-400 mt-0.5">
                  {analysisResult.estimatedDaysActive !== null
                    ? `${analysisResult.estimatedDaysActive} dias ativo`
                    : 'Não informado no anúncio'}
                </p>
              </div>
            </div>

            {analysisResult.weaknessesAndGaps?.length > 0 && (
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
          </div>
        )}
      </div>

      {/* Saved / Monitored Ads Reference Library */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-blue-400" />
              Anúncios Salvos no Monitoramento ({filteredAds.length})
            </h3>
            <p className="text-xs text-slate-400">
              Lista local de anúncios salvos para referência rápida e comparação de ofertas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar lista local..."
                className="pl-8 pr-3 py-1.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-blue-500 w-48"
              />
            </div>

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
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredAds.map((ad) => {
            const isImported =
              ad.instagramHandle &&
              importedInstagrams.has(ad.instagramHandle.toLowerCase());

            return (
              <div
                key={ad.id}
                className="bg-slate-900/80 border border-slate-800 hover:border-slate-700 rounded-2xl overflow-hidden shadow-lg flex flex-col justify-between transition-all group"
              >
                <div className="relative h-44 bg-slate-950 overflow-hidden">
                  {ad.mediaThumbnail ? (
                    <img
                      src={ad.mediaThumbnail}
                      alt={ad.headline}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-90"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-600">
                      <Megaphone className="w-8 h-8" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent" />

                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-black/70 backdrop-blur-md text-slate-200 border border-white/10">
                      {ad.mediaType.toUpperCase()}
                    </span>
                    {ad.daysActive > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/80 backdrop-blur-md text-white flex items-center gap-1">
                        <Flame className="w-2.5 h-2.5" />
                        {ad.daysActive} dias ativo
                      </span>
                    )}
                  </div>

                  <a
                    href={ad.adUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="absolute top-3 right-3 p-1.5 rounded-full bg-black/60 text-slate-300 hover:text-white backdrop-blur-md transition-colors"
                    title="Ver Anúncio Original na Biblioteca de Anúncios da Meta"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <div className="absolute bottom-3 left-3 right-3">
                    <h4 className="text-sm font-bold text-white line-clamp-1">{ad.brandName}</h4>
                    <span className="text-[11px] text-pink-400 font-medium">
                      {ad.instagramHandle}
                    </span>
                  </div>
                </div>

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

                    {ad.weaknesses[0] && (
                      <div className="bg-amber-950/20 border border-amber-900/30 p-2.5 rounded-xl space-y-1">
                        <span className="text-[10px] font-bold text-amber-300 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          Oportunidade Comercial:
                        </span>
                        <p className="text-[11px] text-amber-200/90 leading-tight">
                          {ad.weaknesses[0]}
                        </p>
                      </div>
                    )}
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
