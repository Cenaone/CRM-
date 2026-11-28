import React, { useState } from 'react';
import {
  Instagram,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  Sparkles,
  Phone,
  Mail,
  RefreshCw,
  ExternalLink,
  Plus,
  AlertCircle,
  Search,
  MapPin,
  BadgeCheck,
  Globe,
  Send,
  Database,
} from 'lucide-react';
import { Lead } from '../types';
import { ApiService, ExtractedFollower, InstagramProfileData } from '../services/api';
import { createWhatsAppWebUrl } from '../utils/formatters';

interface InstagramImporterViewProps {
  onImportLeads: (newLeads: Partial<Lead>[]) => void;
}

interface ScrapedProfile extends ExtractedFollower {
  id: string;
  selected: boolean;
}

export const InstagramImporterView: React.FC<InstagramImporterViewProps> = ({
  onImportLeads,
}) => {
  const [activeMode, setActiveMode] = useState<'profile_search' | 'instagram_scraper' | 'csv_upload'>(
    'profile_search'
  );

  // Real provider selector (Apify + RapidAPI)
  const [providerChoice, setProviderChoice] = useState<'auto' | 'apify' | 'rapidapi'>('auto');

  // Profile Search (Investigação & Levantamento Real de Perfil)
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchingProfile, setIsSearchingProfile] = useState(false);
  const [searchStep, setSearchStep] = useState('');
  const [profileData, setProfileData] = useState<InstagramProfileData | null>(null);
  const [profileSearchError, setProfileSearchError] = useState<string | null>(null);

  // Scraper controls (Seguidores Reais em Lote)
  const [targetProfile, setTargetProfile] = useState('');
  const [extractQuantity, setExtractQuantity] = useState(10);
  const [targetNiche, setTargetNiche] = useState('');
  const [onlyWithPhone, setOnlyWithPhone] = useState(false);
  const [onlyCommercial, setOnlyCommercial] = useState(false);
  const [enrichProfiles, setEnrichProfiles] = useState(true);
  const [isScraping, setIsScraping] = useState(false);
  const [scrapeStep, setScrapeStep] = useState<string>('');
  const [scrapeError, setScrapeError] = useState<string | null>(null);
  const [scrapeProviderUsed, setScrapeProviderUsed] = useState<'apify' | 'rapidapi' | null>(null);
  const [scrapedProfiles, setScrapedProfiles] = useState<ScrapedProfile[]>([]);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // CSV controls
  const [rawCsvText, setRawCsvText] = useState('');
  const [csvPreviewRows, setCsvPreviewRows] = useState<Partial<Lead>[]>([]);

  // 1. Real Search and Gather Profile Data (Apify + RapidAPI)
  const handleSearchProfile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setProfileSearchError(null);
    setSuccessNotice(null);

    const query = searchQuery.trim();
    if (!query) {
      setProfileSearchError('Digite o @ do perfil, URL do Instagram ou palavra-chave para buscar.');
      return;
    }

    setIsSearchingProfile(true);
    setProfileData(null);
    setSearchStep(`Consultando perfil real "${query}" via provedor configurado (Apify / RapidAPI)...`);

    const stepTimer = setTimeout(() => {
      setSearchStep('Extraindo bio pública, links e contatos divulgados oficialmente no perfil...');
    }, 1200);

    try {
      const data = await ApiService.searchInstagramProfile(query, {
        provider: providerChoice,
      });
      setProfileData(data);
      setTargetProfile(data.handle);
      if (data.niche) setTargetNiche(data.niche);
    } catch (err: any) {
      setProfileSearchError(
        err?.message || 'Falha ao consultar perfil real no Instagram.'
      );
    } finally {
      clearTimeout(stepTimer);
      setIsSearchingProfile(false);
      setSearchStep('');
    }
  };

  // Import single real gathered profile directly as Lead (NO fabricated phone/email)
  const handleImportSingleProfile = (profile: InstagramProfileData) => {
    const newLead: Partial<Lead> = {
      name: profile.name,
      company: profile.name,
      instagram: profile.handle,
      phone: profile.phone || '',
      email: profile.email || '',
      niche: profile.niche || 'Geral',
      stage: 'new',
      source: 'instagram_scrape',
      leadScore: profile.phone ? 90 : profile.email ? 80 : 65,
      estimatedValue: 4000,
      notes: `Perfil coletado no Instagram (${profile.sourceProvider || 'real'}).${
        profile.bio ? ` Bio: "${profile.bio}"` : ''
      }${profile.opportunity ? ` Oportunidade: ${profile.opportunity}` : ''}`,
      tags: [
        'Perfil Instagram',
        ...(profile.sourceProvider ? [profile.sourceProvider === 'apify' ? 'Apify' : 'RapidAPI'] : []),
        ...(profile.niche ? [profile.niche] : []),
      ],
      instagramData: {
        handle: profile.handle,
        bio: profile.bio || undefined,
        followersCount: profile.followersCount ?? undefined,
        followingCount: profile.followingCount ?? undefined,
        isVerified: profile.isVerified,
        businessCategory: profile.niche || undefined,
      },
    };

    onImportLeads([newLead]);
    setSuccessNotice(`Perfil ${profile.handle} importado para o Funil de Vendas do CRM!`);
  };

  // 2. Real Extract Followers in Bulk (Apify + RapidAPI)
  const handleStartScrape = async () => {
    setScrapeError(null);
    setSuccessNotice(null);

    const cleanTarget = targetProfile.replace(/^@+/, '').trim();
    if (!cleanTarget) {
      setScrapeError('Informe o @ de um perfil público do Instagram para extrair seguidores reais.');
      return;
    }

    setIsScraping(true);
    setScrapedProfiles([]);
    setScrapeProviderUsed(null);
    setScrapeStep(`Consultando seguidores reais de @${cleanTarget} (Apify / RapidAPI)...`);

    const stepTimer = setTimeout(() => {
      setScrapeStep(
        enrichProfiles
          ? 'Enriquecendo perfis públicos reais para ler bio e contatos divulgados...'
          : 'Organizando seguidores reais retornados pela API...'
      );
    }, 1500);

    try {
      const response = await ApiService.extractInstagramFollowers({
        handle: cleanTarget,
        count: extractQuantity,
        niche: targetNiche.trim() || undefined,
        onlyWithPhone,
        onlyCommercial,
        enrichProfiles,
        provider: providerChoice,
      });

      const formatted: ScrapedProfile[] = response.data.map((f, idx) => ({
        ...f,
        id: `scraped-${Date.now()}-${idx}`,
        selected: true,
      }));

      setScrapedProfiles(formatted);
      setScrapeProviderUsed(response.provider);
      if (formatted.length === 0) {
        setSuccessNotice(
          `A API retornou ${response.totalExtracted} seguidores reais, mas nenhum atendeu aos filtros ativos.`
        );
      } else {
        setSuccessNotice(
          `${formatted.length} seguidores reais extraídos de @${cleanTarget} via ${
            response.provider === 'apify' ? 'Apify' : 'RapidAPI'
          }!`
        );
      }
    } catch (err: any) {
      setScrapeError(
        err?.message || 'Erro ao extrair seguidores reais do Instagram.'
      );
    } finally {
      clearTimeout(stepTimer);
      setIsScraping(false);
      setScrapeStep('');
    }
  };

  const handleToggleSelectAll = (checked: boolean) => {
    setScrapedProfiles((prev) => prev.map((p) => ({ ...p, selected: checked })));
  };

  const handleToggleSingle = (id: string) => {
    setScrapedProfiles((prev) =>
      prev.map((p) => (p.id === id ? { ...p, selected: !p.selected } : p))
    );
  };

  const handleImportSelectedScraped = () => {
    const selected = scrapedProfiles.filter((p) => p.selected);
    if (selected.length === 0) return;

    const leadsToImport: Partial<Lead>[] = selected.map((p) => ({
      name: p.name,
      company: p.company || p.name,
      instagram: p.instagram,
      phone: p.phone || '',
      email: p.email || '',
      niche: p.niche || targetNiche || 'Geral',
      stage: 'new',
      source: 'instagram_scrape',
      leadScore: p.leadScore,
      estimatedValue: 3500,
      notes: `Seguidor real extraído de ${targetProfile}.${p.bio ? ` Bio: "${p.bio}"` : ''}`,
      tags: [
        'Seguidor Instagram',
        targetProfile,
        ...(p.sourceProvider ? [p.sourceProvider === 'apify' ? 'Apify' : 'RapidAPI'] : []),
      ],
      instagramData: {
        handle: p.instagram,
        bio: p.bio || undefined,
        followersCount: p.followersCount ?? undefined,
        isVerified: p.isVerified,
      },
    }));

    onImportLeads(leadsToImport);
    setSuccessNotice(`${selected.length} contatos reais do Instagram importados para o Funil CRM!`);
    setScrapedProfiles([]);
  };

  // CSV parser
  const handleParseCsv = (text: string) => {
    setRawCsvText(text);
    const lines = text.trim().split('\n');
    if (lines.length < 2) {
      setCsvPreviewRows([]);
      return;
    }

    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const rows: Partial<Lead>[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const values = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));

      const name = values[headers.indexOf('nome')] || values[0] || 'Lead Importado';
      const instagram = values[headers.indexOf('instagram')] || values[1] || '';
      const phone =
        values[headers.indexOf('telefone')] || values[headers.indexOf('whatsapp')] || values[2] || '';
      const email = values[headers.indexOf('email')] || values[3] || '';
      const company = values[headers.indexOf('empresa')] || values[4] || name;
      const niche = values[headers.indexOf('nicho')] || 'Geral';

      rows.push({
        name,
        instagram: instagram ? (instagram.startsWith('@') ? instagram : `@${instagram}`) : '',
        phone,
        email,
        company,
        niche,
        stage: 'new',
        source: 'csv_import',
        leadScore: 75,
        estimatedValue: 3000,
        notes: 'Importado via planilha CSV.',
        tags: ['Importação CSV'],
      });
    }

    setCsvPreviewRows(rows);
  };

  const handleImportCsvRows = () => {
    if (csvPreviewRows.length === 0) return;
    onImportLeads(csvPreviewRows);
    setSuccessNotice(`${csvPreviewRows.length} leads da planilha importados com sucesso!`);
    setCsvPreviewRows([]);
    setRawCsvText('');
  };

  const handleLoadSampleCsv = () => {
    const sample = `Nome,Instagram,Telefone,Email,Empresa,Nicho
Dra. Larissa Toledo,@dra.larissatoledo,+55 11 99123-4567,larissa@toledoclinica.com,Toledo Odonto Concept,Odontologia
Rodrigo Vianna,@rodrigovianna.imoveis,+55 21 99887-6543,rodrigo@viannaimoveis.com,Vianna Prime Properties,Imobiliário`;
    handleParseCsv(sample);
  };

  return (
    <div className="space-y-6">
      {/* Top Selector Modes */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex border-b border-slate-800 bg-slate-900/60 p-1.5 rounded-2xl gap-2 overflow-x-auto">
          <button
            onClick={() => {
              setActiveMode('profile_search');
              setSuccessNotice(null);
            }}
            className={`py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
              activeMode === 'profile_search'
                ? 'bg-gradient-to-r from-pink-600 via-rose-600 to-purple-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Search className="w-4 h-4" />
            Buscar Perfil Real
          </button>

          <button
            onClick={() => {
              setActiveMode('instagram_scraper');
              setSuccessNotice(null);
            }}
            className={`py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
              activeMode === 'instagram_scraper'
                ? 'bg-gradient-to-r from-pink-600 to-rose-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Instagram className="w-4 h-4" />
            Extrator Real de Seguidores
          </button>

          <button
            onClick={() => {
              setActiveMode('csv_upload');
              setSuccessNotice(null);
            }}
            className={`py-2.5 px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
              activeMode === 'csv_upload'
                ? 'bg-slate-800 text-white border border-slate-700 shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
            Planilha (CSV)
          </button>
        </div>

        {activeMode !== 'csv_upload' && (
          <div className="flex items-center gap-2 bg-slate-900/80 border border-slate-800 rounded-xl px-3 py-2 text-xs">
            <Database className="w-3.5 h-3.5 text-pink-400" />
            <span className="text-slate-400">Provedor:</span>
            <select
              value={providerChoice}
              onChange={(e) => setProviderChoice(e.target.value as 'auto' | 'apify' | 'rapidapi')}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-200 focus:outline-none cursor-pointer"
            >
              <option value="auto">Automático (Apify → RapidAPI)</option>
              <option value="apify">Apify</option>
              <option value="rapidapi">RapidAPI</option>
            </select>
          </div>
        )}
      </div>

      {successNotice && (
        <div className="p-4 bg-emerald-950/40 border border-emerald-800/60 rounded-2xl text-xs text-emerald-200 flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successNotice}</span>
          </div>
          <button
            onClick={() => setSuccessNotice(null)}
            className="text-xs text-emerald-400 hover:underline cursor-pointer"
          >
            Dispensar
          </button>
        </div>
      )}

      {/* Mode 1: Real Instagram Profile Search */}
      {activeMode === 'profile_search' && (
        <div className="space-y-6">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-pink-500/20 to-purple-500/20 border border-pink-500/30 flex items-center justify-center text-pink-400">
                <Search className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-100 flex items-center gap-2">
                  Busca Real de Perfil &amp; Contatos no Instagram
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-pink-500/15 text-pink-300 border border-pink-500/30">
                    Apify + RapidAPI
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Pesquise por @ do perfil, link do Instagram ou nome da empresa. Apenas dados públicos reais retornados pela API são exibidos (sem telefones ou e-mails fictícios).
                </p>
              </div>
            </div>

            <form onSubmit={handleSearchProfile} className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-pink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Digite o @perfil, link do Instagram ou termo de busca..."
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-pink-500 font-mono transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={isSearchingProfile}
                className="py-2.5 px-6 bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-pink-950/50 transition-all cursor-pointer whitespace-nowrap"
              >
                {isSearchingProfile ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Pesquisando Perfil Real...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Buscar Dados Reais</span>
                  </>
                )}
              </button>
            </form>

            {searchStep && (
              <div className="p-3 bg-pink-950/30 border border-pink-900/40 rounded-xl text-xs text-pink-300 flex items-center gap-2 animate-pulse">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>{searchStep}</span>
              </div>
            )}

            {profileSearchError && (
              <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{profileSearchError}</span>
              </div>
            )}
          </div>

          {/* Profile Result Card */}
          {profileData && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-6 animate-in fade-in">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-pink-500 via-rose-500 to-purple-600 p-[2px] shadow-lg shadow-pink-950/40 shrink-0">
                    {profileData.profilePicture ? (
                      <img
                        src={profileData.profilePicture}
                        alt={profileData.name}
                        className="w-full h-full object-cover rounded-2xl bg-slate-950"
                      />
                    ) : (
                      <div className="w-full h-full rounded-2xl bg-slate-950 flex items-center justify-center text-pink-400">
                        <Instagram className="w-7 h-7" />
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-1.5">
                        {profileData.name}
                        {profileData.isVerified && (
                          <BadgeCheck className="w-4 h-4 text-blue-400 fill-blue-400/20" />
                        )}
                      </h3>
                      <a
                        href={`https://instagram.com/${profileData.handle.replace('@', '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-pink-400 hover:text-pink-300 text-xs font-mono font-semibold flex items-center gap-1"
                      >
                        {profileData.handle}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      {profileData.sourceProvider && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          Fonte: {profileData.sourceProvider === 'apify' ? 'Apify' : 'RapidAPI'}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-400">
                      {profileData.niche && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-medium">
                          {profileData.niche}
                        </span>
                      )}
                      {profileData.city && (
                        <span className="flex items-center gap-1 text-slate-400">
                          <MapPin className="w-3 h-3 text-rose-400" />
                          {profileData.city}
                        </span>
                      )}
                      {profileData.followersCount !== null &&
                        profileData.followersCount !== undefined && (
                          <span className="text-slate-300 font-semibold">
                            • {profileData.followersCount.toLocaleString('pt-BR')} seguidores
                          </span>
                        )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full md:w-auto">
                  <button
                    type="button"
                    onClick={() => handleImportSingleProfile(profileData)}
                    className="flex-1 md:flex-initial py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Importar para o CRM</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTargetProfile(profileData.handle);
                      if (profileData.niche) setTargetNiche(profileData.niche);
                      setActiveMode('instagram_scraper');
                    }}
                    className="flex-1 md:flex-initial py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl flex items-center justify-center gap-2 border border-slate-700 transition-colors cursor-pointer"
                  >
                    <Instagram className="w-4 h-4 text-pink-400" />
                    <span>Extrair Seguidores Deste Perfil</span>
                  </button>
                </div>
              </div>

              {/* Bio & Public Contacts Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Biografia Pública do Perfil:
                  </span>
                  <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-wrap font-sans">
                    {profileData.bio || 'Sem biografia pública informada.'}
                  </p>
                </div>

                <div className="lg:col-span-6 space-y-2.5">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                    Canais de Contato Públicos Encontrados:
                  </span>

                  {profileData.phone ? (
                    <div className="p-3 bg-emerald-950/20 border border-emerald-800/40 rounded-xl flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                          <Phone className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-[10px] text-emerald-400/80 font-bold uppercase">
                            WhatsApp / Telefone
                          </span>
                          <div className="text-xs font-mono font-bold text-slate-100">
                            {profileData.phone}
                          </div>
                        </div>
                      </div>
                      <a
                        href={createWhatsAppWebUrl(
                          profileData.phone,
                          `Olá! Vi o perfil de vocês no Instagram (${profileData.handle}).`
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                      >
                        <Send className="w-3 h-3" />
                        Testar WhatsApp
                      </a>
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-400 flex items-center gap-2">
                      <Phone className="w-4 h-4 text-slate-500" />
                      <span>Nenhum telefone/WhatsApp público encontrado na bio ou conta comercial</span>
                    </div>
                  )}

                  {profileData.email ? (
                    <div className="p-3 bg-indigo-950/20 border border-indigo-800/40 rounded-xl flex items-center gap-2.5 text-xs">
                      <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[10px] text-indigo-400/80 font-bold uppercase">
                          E-mail Comercial
                        </span>
                        <div className="text-xs font-mono text-slate-100">{profileData.email}</div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-400 flex items-center gap-2">
                      <Mail className="w-4 h-4 text-slate-500" />
                      <span>Nenhum e-mail público encontrado</span>
                    </div>
                  )}

                  {profileData.externalLink && (
                    <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2.5 truncate">
                        <div className="w-8 h-8 rounded-lg bg-slate-800 text-slate-300 flex items-center justify-center shrink-0">
                          <Globe className="w-4 h-4" />
                        </div>
                        <div className="truncate">
                          <span className="text-[10px] text-slate-400 font-bold uppercase">
                            Link da Bio
                          </span>
                          <div className="text-xs text-slate-300 truncate font-mono">
                            {profileData.externalLink}
                          </div>
                        </div>
                      </div>
                      <a
                        href={
                          profileData.externalLink.startsWith('http')
                            ? profileData.externalLink
                            : `https://${profileData.externalLink}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {profileData.opportunity && (
                <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-xs space-y-1">
                  <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Ângulo Recomendado (Gemini 2.5 Flash com base na bio real):
                  </span>
                  <p className="text-slate-300 leading-relaxed font-sans">
                    {profileData.opportunity}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mode 2: Real Instagram Bulk Follower Scraper */}
      {activeMode === 'instagram_scraper' && (
        <div className="space-y-6">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-pink-500/10 border border-pink-500/20 flex items-center justify-center text-pink-400">
                <Instagram className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-100">
                  Extrator Real de Seguidores de Perfis Públicos (Apify + RapidAPI)
                </h2>
                <p className="text-xs text-slate-400">
                  Informe o @ de um perfil público para coletar seguidores reais. Contatos são exibidos somente quando divulgados publicamente no perfil.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Perfil Público Alvo do Instagram:
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-pink-400 font-bold">
                    @
                  </span>
                  <input
                    type="text"
                    value={targetProfile.replace(/^@+/, '')}
                    onChange={(e) => setTargetProfile(`@${e.target.value.replace(/^@+/, '')}`)}
                    placeholder="usuario_publico_instagram"
                    className="w-full pl-8 pr-4 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-pink-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Quantidade Máxima:
                </label>
                <select
                  value={extractQuantity}
                  onChange={(e) => setExtractQuantity(parseInt(e.target.value, 10))}
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-pink-500 cursor-pointer"
                >
                  <option value={5}>5 seguidores</option>
                  <option value={10}>10 seguidores</option>
                  <option value={20}>20 seguidores</option>
                  <option value={30}>30 seguidores</option>
                </select>
              </div>

              <div>
                <button
                  type="button"
                  onClick={handleStartScrape}
                  disabled={isScraping}
                  className="w-full py-2.5 px-4 bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 disabled:opacity-50 text-white font-semibold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-pink-950/50 transition-all cursor-pointer"
                >
                  {isScraping ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Extraindo Seguidores...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Extrair Seguidores Reais</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {scrapeStep && (
              <div className="p-3 bg-pink-950/30 border border-pink-900/40 rounded-xl text-xs text-pink-300 flex items-center gap-2 animate-pulse">
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>{scrapeStep}</span>
              </div>
            )}

            {scrapeError && (
              <div className="p-3.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{scrapeError}</span>
              </div>
            )}

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-6 pt-2 border-t border-slate-800 text-xs">
              <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={enrichProfiles}
                  onChange={(e) => setEnrichProfiles(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-pink-600 focus:ring-0"
                />
                <span>Enriquecer bio e contatos públicos dos perfis</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={onlyWithPhone}
                  onChange={(e) => setOnlyWithPhone(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-pink-600 focus:ring-0"
                />
                <span>Filtrar apenas com WhatsApp / Telefone público</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={onlyCommercial}
                  onChange={(e) => setOnlyCommercial(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-950 text-pink-600 focus:ring-0"
                />
                <span>Priorizar contas comerciais / verificadas</span>
              </label>
            </div>
          </div>

          {/* Results Table */}
          {scrapedProfiles.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl space-y-4 p-5 animate-in fade-in">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-bold text-slate-200">
                    {scrapedProfiles.filter((p) => p.selected).length} de {scrapedProfiles.length} perfis selecionados
                  </span>
                  {scrapeProviderUsed && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Fonte: {scrapeProviderUsed === 'apify' ? 'Apify' : 'RapidAPI'}
                    </span>
                  )}
                  <button
                    onClick={() => handleToggleSelectAll(true)}
                    className="text-[11px] text-pink-400 hover:underline cursor-pointer"
                  >
                    Marcar Todos
                  </button>
                  <span className="text-slate-600">•</span>
                  <button
                    onClick={() => handleToggleSelectAll(false)}
                    className="text-[11px] text-slate-400 hover:underline cursor-pointer"
                  >
                    Desmarcar
                  </button>
                </div>

                <button
                  onClick={handleImportSelectedScraped}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/50 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Importar Selecionados para o CRM
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/60 text-slate-400 uppercase font-semibold">
                    <tr>
                      <th className="py-2.5 px-3 w-8">
                        <input
                          type="checkbox"
                          checked={scrapedProfiles.every((p) => p.selected)}
                          onChange={(e) => handleToggleSelectAll(e.target.checked)}
                          className="rounded border-slate-700 bg-slate-950 text-pink-600"
                        />
                      </th>
                      <th className="py-2.5 px-3">Lead / Perfil</th>
                      <th className="py-2.5 px-3">WhatsApp &amp; E-mail Públicos</th>
                      <th className="py-2.5 px-3">Bio / Segmento</th>
                      <th className="py-2.5 px-3">Seguidores</th>
                      <th className="py-2.5 px-3">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {scrapedProfiles.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-800/40">
                        <td className="py-3 px-3">
                          <input
                            type="checkbox"
                            checked={p.selected}
                            onChange={() => handleToggleSingle(p.id)}
                            className="rounded border-slate-700 bg-slate-950 text-pink-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-100 flex items-center gap-1">
                            <span>{p.name}</span>
                            {p.isVerified && <BadgeCheck className="w-3.5 h-3.5 text-blue-400" />}
                          </div>
                          <a
                            href={`https://instagram.com/${p.instagram.replace('@', '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-pink-400 font-medium hover:underline text-[11px] inline-flex items-center gap-1"
                          >
                            {p.instagram}
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5 text-slate-200 font-mono">
                            <Phone className="w-3 h-3 text-emerald-400" />
                            <span>{p.phone || 'Não divulgado'}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-slate-400 text-[11px]">
                            <Mail className="w-3 h-3 text-indigo-400" />
                            <span>{p.email || 'Não divulgado'}</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 max-w-[240px]">
                          <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                            {p.bio || 'Sem bio pública'}
                          </p>
                          {p.niche && (
                            <span className="text-[10px] text-slate-400 font-semibold mt-0.5 inline-block">
                              {p.niche}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-semibold text-slate-200">
                          {p.followersCount !== null && p.followersCount !== undefined
                            ? p.followersCount.toLocaleString('pt-BR')
                            : '—'}
                        </td>
                        <td className="py-3 px-3 font-bold text-emerald-400">
                          {p.leadScore}/100
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mode 3: CSV Upload */}
      {activeMode === 'csv_upload' && (
        <div className="space-y-6">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-100">
                    Importação em Lote via Planilha CSV
                  </h2>
                  <p className="text-xs text-slate-400">
                    Carregue seus contatos existentes com colunas: Nome, Instagram, Telefone, Email, Empresa, Nicho
                  </p>
                </div>
              </div>

              <button
                onClick={handleLoadSampleCsv}
                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Carregar Exemplo Modelo
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cole o conteúdo CSV ou digite abaixo:
              </label>
              <textarea
                rows={6}
                value={rawCsvText}
                onChange={(e) => handleParseCsv(e.target.value)}
                placeholder="Nome,Instagram,Telefone,Email,Empresa,Nicho&#10;Dr. André,@drandre,+55 11 98888-7777,contato@clinica.com,Clínica André,Odontologia"
                className="w-full p-3.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 font-mono placeholder-slate-600 focus:outline-none focus:border-emerald-500 leading-relaxed"
              />
            </div>

            {csvPreviewRows.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-400">
                    ✓ {csvPreviewRows.length} contatos mapeados com sucesso
                  </span>
                  <button
                    onClick={handleImportCsvRows}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs rounded-xl flex items-center gap-2 shadow-md shadow-emerald-950/50 transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Confirmar Importação de {csvPreviewRows.length} Leads
                  </button>
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-slate-400 uppercase font-semibold">
                      <tr>
                        <th className="py-2 px-3">Nome</th>
                        <th className="py-2 px-3">Instagram</th>
                        <th className="py-2 px-3">Telefone</th>
                        <th className="py-2 px-3">Empresa</th>
                        <th className="py-2 px-3">Nicho</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {csvPreviewRows.map((r, idx) => (
                        <tr key={idx} className="hover:bg-slate-900/40">
                          <td className="py-2 px-3 font-semibold text-slate-200">{r.name}</td>
                          <td className="py-2 px-3 text-pink-400">{r.instagram}</td>
                          <td className="py-2 px-3 font-mono text-slate-300">{r.phone}</td>
                          <td className="py-2 px-3 text-slate-400">{r.company}</td>
                          <td className="py-2 px-3 text-slate-400">{r.niche}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
