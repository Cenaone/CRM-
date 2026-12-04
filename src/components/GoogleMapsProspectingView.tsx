import React, { useState, useEffect, useRef } from 'react';
import {
  MapPin,
  Search,
  RefreshCw,
  Phone,
  Globe,
  Instagram,
  Star,
  ExternalLink,
  Download,
  Plus,
  Cloud,
  Trash2,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Send,
  Copy,
  Check,
  FolderOpen,
  Building2,
} from 'lucide-react';
import { Lead, MapsProspect, MapsProspectReport, MapsSearchEngine } from '../types';
import { ApiService, GroundingSource } from '../services/api';
import { MapsCloudService } from '../services/mapsSupabase';
import { createWhatsAppWebUrl, formatRelativeDate } from '../utils/formatters';

interface GoogleMapsProspectingViewProps {
  onImportLeads: (newLeads: Partial<Lead>[]) => void;
  existingLeads: Lead[];
}

interface SelectableProspect extends MapsProspect {
  selected: boolean;
}

declare global {
  interface Window {
    google?: any;
    L?: any;
    __adleadMapsPromise?: Promise<any>;
    __adleadLeafletPromise?: Promise<any>;
  }
}

const ENGINE_LABELS: Record<MapsSearchEngine, string> = {
  places_api: 'Google Places API (Oficial)',
  serper: 'Serper.dev (Google Maps)',
  openstreetmap: 'OpenStreetMap (100% Grátis)',
  google_search_gemini: 'Google Search (Gemini IA)',
};

function loadGoogleMapsScript(apiKey: string): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.google?.maps) return Promise.resolve(window.google);
  if (window.__adleadMapsPromise) return window.__adleadMapsPromise;

  window.__adleadMapsPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&language=pt-BR&region=BR`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google?.maps) resolve(window.google);
      else reject(new Error('Google Maps JS API não inicializou.'));
    };
    script.onerror = () => {
      window.__adleadMapsPromise = undefined;
      reject(new Error('Falha ao carregar script do Google Maps JS API.'));
    };
    document.head.appendChild(script);
  });

  return window.__adleadMapsPromise;
}

function loadLeaflet(): Promise<any> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.L) return Promise.resolve(window.L);
  if (window.__adleadLeafletPromise) return window.__adleadLeafletPromise;

  window.__adleadLeafletPromise = new Promise((resolve, reject) => {
    if (!document.getElementById('adlead-leaflet-css')) {
      const link = document.createElement('link');
      link.id = 'adlead-leaflet-css';
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(link);
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.L) resolve(window.L);
      else reject(new Error('Leaflet não inicializou.'));
    };
    script.onerror = () => {
      window.__adleadLeafletPromise = undefined;
      reject(new Error('Falha ao carregar mapa gratuito (Leaflet/OpenStreetMap).'));
    };
    document.head.appendChild(script);
  });

  return window.__adleadLeafletPromise;
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = value == null ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const GoogleMapsProspectingView: React.FC<GoogleMapsProspectingViewProps> = ({
  onImportLeads,
  existingLeads,
}) => {
  const [subTab, setSubTab] = useState<'search' | 'reports'>('search');

  // Search controls
  const [niche, setNiche] = useState('Clínica Odontológica');
  const [city, setCity] = useState('São Paulo, SP');
  const [maxResults, setMaxResults] = useState(15);
  const [selectedProvider, setSelectedProvider] = useState<'auto' | MapsSearchEngine>('auto');
  const [onlyWithoutOwnSite, setOnlyWithoutOwnSite] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [engineUsed, setEngineUsed] = useState<MapsSearchEngine | null>(null);
  const [searchSources, setSearchSources] = useState<GroundingSource[]>([]);

  // Results & selection
  const [prospects, setProspects] = useState<SelectableProspect[]>([]);
  const [activeProspectId, setActiveProspectId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Outreach message generator per prospect
  const [generatingPitchForId, setGeneratingPitchForId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Cloud Reports (Supabase)
  const [reports, setReports] = useState<MapsProspectReport[]>([]);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudWarning, setCloudWarning] = useState<string | null>(null);
  const [isSavingReport, setIsSavingReport] = useState(false);

  // Interactive Map canvas (Google Maps JS when key configured, or free Leaflet + OpenStreetMap!)
  const [mapsBrowserKey, setMapsBrowserKey] = useState('');
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const mapTypeRef = useRef<'google' | 'leaflet' | null>(null);
  const markersRef = useRef<any[]>([]);

  const existingPlaceIds = new Set(
    existingLeads.map((l) => l.googlePlaceId || l.mapsData?.googlePlaceId).filter(Boolean)
  );
  const existingNames = new Set(existingLeads.map((l) => l.company.toLowerCase()));

  // Load saved reports & public Maps JS key on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [key, loaded] = await Promise.all([
        ApiService.getPublicMapsApiKey(),
        MapsCloudService.loadReports(),
      ]);
      if (!mounted) return;
      setMapsBrowserKey(key);
      setReports(loaded.reports);
      setCloudConnected(loaded.cloudConnected);
      if (loaded.warning) setCloudWarning(loaded.warning);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Render interactive map markers (Google Maps JS if key present, otherwise free Leaflet/OpenStreetMap)
  const geocodedProspects = prospects.filter(
    (p) => typeof p.latitude === 'number' && typeof p.longitude === 'number'
  );

  useEffect(() => {
    if (geocodedProspects.length === 0 || !mapContainerRef.current) return;
    let cancelled = false;

    const first = geocodedProspects[0];

    if (mapsBrowserKey) {
      loadGoogleMapsScript(mapsBrowserKey)
        .then((google) => {
          if (cancelled || !mapContainerRef.current) return;
          setMapLoadError(null);

          if (mapTypeRef.current === 'leaflet' && mapInstanceRef.current) {
            mapInstanceRef.current.remove();
            mapInstanceRef.current = null;
          }

          const center = { lat: first.latitude!, lng: first.longitude! };
          if (!mapInstanceRef.current || mapTypeRef.current !== 'google') {
            mapInstanceRef.current = new google.maps.Map(mapContainerRef.current, {
              center,
              zoom: 12,
              mapTypeControl: false,
              streetViewControl: false,
              fullscreenControl: true,
            });
            mapTypeRef.current = 'google';
          }

          const map = mapInstanceRef.current;
          for (const m of markersRef.current) {
            if (typeof m.setMap === 'function') m.setMap(null);
          }
          markersRef.current = [];

          const bounds = new google.maps.LatLngBounds();
          for (const p of geocodedProspects) {
            const pos = { lat: p.latitude!, lng: p.longitude! };
            bounds.extend(pos);
            const marker = new google.maps.Marker({ position: pos, map, title: p.name });
            marker.addListener('click', () => setActiveProspectId(p.id));
            markersRef.current.push(marker);
          }

          if (geocodedProspects.length > 1) map.fitBounds(bounds);
          else {
            map.setCenter(center);
            map.setZoom(14);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setMapLoadError(err?.message || 'Não foi possível carregar o Google Maps.');
          }
        });
    } else {
      loadLeaflet()
        .then((L) => {
          if (cancelled || !mapContainerRef.current) return;
          setMapLoadError(null);

          if (mapTypeRef.current === 'google') {
            mapInstanceRef.current = null;
            mapContainerRef.current.innerHTML = '';
          }

          if (!mapInstanceRef.current || mapTypeRef.current !== 'leaflet') {
            mapInstanceRef.current = L.map(mapContainerRef.current, {
              zoomControl: true,
            }).setView([first.latitude!, first.longitude!], 12);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
              attribution: '&copy; OpenStreetMap',
              maxZoom: 19,
            }).addTo(mapInstanceRef.current);
            mapTypeRef.current = 'leaflet';
          }

          const map = mapInstanceRef.current;
          for (const m of markersRef.current) {
            if (typeof m.remove === 'function') m.remove();
          }
          markersRef.current = [];

          const latLngs: [number, number][] = [];
          for (const p of geocodedProspects) {
            const ll: [number, number] = [p.latitude!, p.longitude!];
            latLngs.push(ll);
            const marker = L.circleMarker(ll, {
              radius: 8,
              fillColor: '#10b981',
              color: '#064e3b',
              weight: 2,
              opacity: 1,
              fillOpacity: 0.9,
            })
              .addTo(map)
              .bindTooltip(p.name, { direction: 'top' });
            marker.on('click', () => setActiveProspectId(p.id));
            markersRef.current.push(marker);
          }

          if (latLngs.length > 1) {
            map.fitBounds(latLngs, { padding: [24, 24] });
          } else {
            map.setView(latLngs[0], 14);
          }
          window.setTimeout(() => map.invalidateSize(), 150);
        })
        .catch((err) => {
          if (!cancelled) {
            setMapLoadError(err?.message || 'Não foi possível carregar o mapa interativo.');
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [mapsBrowserKey, prospects]);

  // Pan map when user selects a prospect row
  useEffect(() => {
    if (!activeProspectId || !mapInstanceRef.current) return;
    const target = prospects.find((p) => p.id === activeProspectId);
    if (target && typeof target.latitude === 'number' && typeof target.longitude === 'number') {
      if (mapTypeRef.current === 'google') {
        mapInstanceRef.current.panTo({ lat: target.latitude, lng: target.longitude });
        mapInstanceRef.current.setZoom(15);
      } else if (mapTypeRef.current === 'leaflet') {
        mapInstanceRef.current.setView([target.latitude, target.longitude], 15, { animate: true });
      }
    }
  }, [activeProspectId, prospects]);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSearchError(null);
    setNotice(null);
    setSearchSources([]);

    const cleanNiche = niche.trim();
    const cleanCity = city.trim();
    if (!cleanNiche || !cleanCity) {
      setSearchError('Informe o nicho/segmento e a cidade para pesquisar.');
      return;
    }

    setIsSearching(true);
    try {
      const result = await ApiService.searchGoogleMaps({
        niche: cleanNiche,
        city: cleanCity,
        maxResults,
        enrichSocial: true,
        provider: selectedProvider,
        onlyWithoutOwnSite,
      });

      const list: SelectableProspect[] = result.prospects.map((p) => ({
        ...p,
        importedToCrm: Boolean(
          p.importedToCrm ||
            (p.googlePlaceId && existingPlaceIds.has(p.googlePlaceId)) ||
            existingNames.has(p.name.toLowerCase())
        ),
        selected: true,
      }));

      setProspects(list);
      setEngineUsed(result.engine);
      setSearchSources(result.sources || []);
      setActiveProspectId(list[0]?.id || null);
      setNotice(
        `🎉 ${list.length} empresas encontradas para "${cleanNiche}" em ${cleanCity} (${ENGINE_LABELS[result.engine]}).`
      );
    } catch (err: any) {
      setSearchError(err?.message || 'Erro ao buscar empresas.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleUpdateSocialHandle = (id: string, value: string) => {
    const clean = value.trim();
    const formatted = clean ? (clean.startsWith('@') ? clean : `@${clean}`) : '';
    setProspects((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              socialHandle: formatted,
              socialUrl: formatted
                ? `https://www.instagram.com/${formatted.replace(/^@/, '')}/`
                : '',
            }
          : p
      )
    );
  };

  const handleGenerateOutreach = async (prospect: SelectableProspect) => {
    setGeneratingPitchForId(prospect.id);
    setSearchError(null);
    try {
      const pitches = await ApiService.generatePitches({
        contactName: prospect.name,
        companyName: prospect.name,
        instagram: prospect.socialHandle || prospect.website || 'Google Maps',
        niche: prospect.category || niche,
        adReference: `Empresa localizada no Google Maps em ${prospect.city}${
          prospect.rating ? ` (avaliação ${prospect.rating} estrelas)` : ''
        }`,
        customGoal: 'Apresentar solução de prospecção e conversão no WhatsApp',
        tone: 'Humano, cordial e direto',
      });

      const bestText =
        pitches[0]?.text ||
        `Olá equipe ${prospect.name}! Encontrei vocês pelo Google Maps em ${prospect.city}. Podemos conversar rapidamente sobre como aumentar o retorno dos contatos no WhatsApp?`;

      setProspects((prev) =>
        prev.map((p) => (p.id === prospect.id ? { ...p, outreachMessage: bestText } : p))
      );
      setActiveProspectId(prospect.id);
    } catch (err: any) {
      setSearchError(
        err?.message || 'Não foi possível gerar a mensagem com o Google Gemini.'
      );
    } finally {
      setGeneratingPitchForId(null);
    }
  };

  const handleCopyMessage = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const handleExportCsv = () => {
    if (prospects.length === 0) return;
    const headers = [
      'Nome',
      'Categoria',
      'Telefone',
      'Rede Social',
      'Site',
      'Endereço',
      'Cidade',
      'Avaliação',
      'Avaliações',
      'Link Google Maps',
      'Mensagem Prospecção',
    ];
    const rows = prospects.map((p) =>
      [
        p.name,
        p.category,
        p.phone,
        p.socialHandle,
        p.website,
        p.address,
        p.city,
        p.rating ?? '',
        p.reviewsCount ?? 0,
        p.googleMapsUrl,
        p.outreachMessage || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prospeccao-google-maps-${niche.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveCloudReport = async () => {
    if (prospects.length === 0) return;
    setIsSavingReport(true);
    setNotice(null);
    try {
      const result = await MapsCloudService.saveReport({
        title: `${niche} — ${city}`,
        niche,
        city,
        query: `${niche} em ${city}`,
        engine: engineUsed || 'places_api',
        totalResults: prospects.length,
        prospects: prospects.map(({ selected: _sel, ...rest }) => rest),
      });

      setReports((prev) => [result.report, ...prev.filter((r) => r.id !== result.report.id)]);
      if (result.syncedToCloud) {
        setCloudConnected(true);
        setCloudWarning(null);
        setNotice(`☁️ Relatório "${result.report.title}" salvo no Supabase com sucesso!`);
      } else {
        if (result.warning) setCloudWarning(result.warning);
        setNotice(`💾 Relatório "${result.report.title}" salvo localmente.`);
      }
    } finally {
      setIsSavingReport(false);
    }
  };

  const handleOpenSavedReport = (report: MapsProspectReport) => {
    setNiche(report.niche);
    setCity(report.city);
    setEngineUsed(report.engine);
    setProspects(report.prospects.map((p) => ({ ...p, selected: true })));
    setActiveProspectId(report.prospects[0]?.id || null);
    setSubTab('search');
    setNotice(`📂 Relatório "${report.title}" carregado (${report.prospects.length} empresas).`);
  };

  const handleDeleteSavedReport = async (reportId: string) => {
    await MapsCloudService.deleteReport(reportId);
    setReports((prev) => prev.filter((r) => r.id !== reportId));
  };

  const handleImportSelectedToCrm = () => {
    const selected = prospects.filter((p) => p.selected);
    if (selected.length === 0) return;

    const leadsToImport: Partial<Lead>[] = selected.map((p) => ({
      name: p.name,
      company: p.name,
      instagram: p.socialHandle || '',
      phone: p.phone || '',
      email: '',
      niche: p.category || niche,
      stage: 'new',
      source: 'google_maps',
      leadScore: p.phone && p.website ? 90 : p.phone ? 84 : 74,
      estimatedValue: 3800,
      website: p.website || '',
      address: p.address || '',
      googlePlaceId: p.googlePlaceId,
      notes: [
        `Prospectado via Google Maps (${p.city}).`,
        p.address ? `Endereço: ${p.address}.` : '',
        p.website ? `Site: ${p.website}.` : '',
        p.rating ? `Avaliação: ${p.rating}⭐ (${p.reviewsCount || 0} avaliações).` : '',
        p.outreachMessage ? `Abordagem sugerida: ${p.outreachMessage}` : '',
      ]
        .filter(Boolean)
        .join(' '),
      tags: ['Google Maps', p.city, p.category || niche].filter(Boolean),
      mapsData: {
        googlePlaceId: p.googlePlaceId,
        address: p.address,
        city: p.city,
        website: p.website,
        googleMapsUrl: p.googleMapsUrl,
        rating: p.rating,
        reviewsCount: p.reviewsCount,
        category: p.category,
        latitude: p.latitude,
        longitude: p.longitude,
      },
    }));

    onImportLeads(leadsToImport);
    setProspects((prev) =>
      prev.map((p) => (p.selected ? { ...p, importedToCrm: true, selected: false } : p))
    );
    setNotice(`🎉 ${selected.length} empresas enviadas para o Funil CRM!`);
  };

  const activeProspect = prospects.find((p) => p.id === activeProspectId) || null;
  const selectedCount = prospects.filter((p) => p.selected).length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-emerald-950/60 via-slate-900 to-teal-950/50 border border-emerald-900/40 p-6 md:p-7 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-2 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <MapPin className="w-3.5 h-3.5" />
            Prospecção Local • Google Maps Platform + Supabase
          </div>
          <h1 className="text-xl md:text-2xl font-extrabold text-white tracking-tight">
            Busca de Empresas no Google Maps &amp; Relatórios na Nuvem
          </h1>
          <p className="text-xs md:text-sm text-slate-300 leading-relaxed">
            Encontre empresas reais por nicho e cidade, extraia telefone, site, endereço e Instagram, gere abordagens com IA, exporte em CSV e salve relatórios sincronizados no Supabase.
          </p>
        </div>

        {/* Sub-tab switch */}
        <div className="flex bg-slate-950/80 p-1 rounded-xl border border-slate-800 shrink-0 self-start md:self-center">
          <button
            type="button"
            onClick={() => setSubTab('search')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === 'search'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Nova Busca
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === 'reports'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Relatórios Salvos ({reports.length})
          </button>
        </div>
      </div>

      {cloudWarning && (
        <div className="p-3.5 bg-amber-950/30 border border-amber-800/50 rounded-2xl text-xs text-amber-200 flex items-center gap-2.5">
          <Cloud className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{cloudWarning}</span>
        </div>
      )}

      {notice && (
        <div className="p-3.5 bg-emerald-950/40 border border-emerald-800/60 rounded-2xl text-xs text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-400 hover:underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {subTab === 'search' ? (
        <div className="space-y-6">
          {/* Search Form */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 text-[11px]">Sugestões rápidas:</span>
              {[
                { n: 'Clínica Odontológica', c: 'São Paulo, SP' },
                { n: 'Corretora de Seguros', c: 'Curitiba, PR' },
                { n: 'Clínica de Estética', c: 'Belo Horizonte, MG' },
                { n: 'Imobiliária Alto Padrão', c: 'Florianópolis, SC' },
              ].map((preset) => (
                <button
                  key={`${preset.n}-${preset.c}`}
                  type="button"
                  onClick={() => {
                    setNiche(preset.n);
                    setCity(preset.c);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 text-[11px] border border-slate-700 transition-colors cursor-pointer"
                >
                  {preset.n} • {preset.c}
                </button>
              ))}
            </div>

            <form onSubmit={handleSearch} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Nicho / Tipo de Empresa:
                  </label>
                  <input
                    type="text"
                    value={niche}
                    onChange={(e) => setNiche(e.target.value)}
                    placeholder="Ex: Clínica Odontológica, Corretora de Seguros..."
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Cidade / Região:
                  </label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Ex: São Paulo, SP"
                    className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    Fonte de Busca:
                  </label>
                  <select
                    value={selectedProvider}
                    onChange={(e) => setSelectedProvider(e.target.value as 'auto' | MapsSearchEngine)}
                    className="w-full px-2.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="auto">Automático (Melhor)</option>
                    <option value="serper">Serper Maps (2.500 grátis)</option>
                    <option value="places_api">Google Places (Oficial)</option>
                    <option value="openstreetmap">OpenStreetMap (Grátis)</option>
                    <option value="google_search_gemini">Gemini Search (IA)</option>
                  </select>
                </div>

                <div className="md:col-span-1">
                  <label className="block text-xs font-semibold text-slate-300 mb-1">Qtd:</label>
                  <select
                    value={maxResults}
                    onChange={(e) => setMaxResults(parseInt(e.target.value, 10))}
                    className="w-full px-2.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value={10}>10</option>
                    <option value={15}>15</option>
                    <option value={20}>20</option>
                  </select>
                </div>

                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={isSearching}
                    className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition-all cursor-pointer"
                  >
                    {isSearching ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Buscando...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>Buscar</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-slate-300 hover:text-white">
                  <input
                    type="checkbox"
                    checked={onlyWithoutOwnSite}
                    onChange={(e) => setOnlyWithoutOwnSite(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-emerald-600 focus:ring-0"
                  />
                  <span>
                    Apenas empresas sem site próprio{' '}
                    <span className="text-slate-500">(Instagram, Linktree e WhatsApp contam como sem site)</span>
                  </span>
                </label>
              </div>
            </form>

            {searchError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{searchError}</span>
              </div>
            )}
          </div>

          {/* Interactive Map + Selected Prospect Detail */}
          {prospects.length > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Map Panel (7 cols) */}
              <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl flex flex-col">
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-200 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    Mapa Interativo ({geocodedProspects.length} pontos geolocalizados •{' '}
                    {mapsBrowserKey ? 'Google Maps' : 'OpenStreetMap Grátis'})
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-emerald-300 border border-slate-700">
                    {engineUsed ? ENGINE_LABELS[engineUsed] : 'Google Maps'}
                  </span>
                </div>

                {geocodedProspects.length > 0 && !mapLoadError ? (
                  <div ref={mapContainerRef} className="w-full h-72 bg-slate-950 z-0" />
                ) : (
                  <div className="h-72 bg-slate-950/90 p-5 flex flex-col items-center justify-center text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                      <MapPin className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 max-w-md">
                      <p className="text-xs font-semibold text-slate-200">
                        {mapLoadError
                          ? mapLoadError
                          : 'Resultados sem coordenadas lat/lng nesta fonte'}
                      </p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Use <strong className="text-emerald-300">Serper Maps</strong> (2.500 buscas grátis sem cartão),{' '}
                        <strong className="text-emerald-300">OpenStreetMap</strong> (100% grátis) ou{' '}
                        <strong className="text-emerald-300">Google Places</strong> para visualizar todos os pinos clicáveis diretamente no mapa.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Active Prospect Outreach Card (5 cols) */}
              <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col justify-between space-y-4">
                {activeProspect ? (
                  <>
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-white">{activeProspect.name}</h3>
                          <p className="text-[11px] text-slate-400">{activeProspect.category}</p>
                        </div>
                        {activeProspect.rating && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1 shrink-0">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            {activeProspect.rating.toFixed(1)} ({activeProspect.reviewsCount || 0})
                          </span>
                        )}
                      </div>

                      <div className="space-y-1.5 text-xs text-slate-300">
                        {activeProspect.address && (
                          <div className="flex items-start gap-2">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span>{activeProspect.address}</span>
                          </div>
                        )}
                        {activeProspect.phone && (
                          <div className="flex items-center gap-2 font-mono">
                            <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span>{activeProspect.phone}</span>
                          </div>
                        )}
                        {activeProspect.website && (
                          <a
                            href={activeProspect.website}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-2 text-blue-400 hover:underline truncate"
                          >
                            <Globe className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{activeProspect.website}</span>
                          </a>
                        )}
                      </div>

                      {/* AI Outreach Message Box */}
                      <div className="space-y-2 pt-2 border-t border-slate-800">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-emerald-400 flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" />
                            Abordagem Personalizada (WhatsApp / IA)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleGenerateOutreach(activeProspect)}
                            disabled={generatingPitchForId === activeProspect.id}
                            className="px-2.5 py-1 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            {generatingPitchForId === activeProspect.id ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <Sparkles className="w-3 h-3" />
                            )}
                            <span>Gerar com IA</span>
                          </button>
                        </div>

                        {activeProspect.outreachMessage ? (
                          <div className="space-y-2">
                            <p className="text-xs text-slate-200 bg-slate-950 p-3 rounded-xl border border-slate-800 whitespace-pre-wrap leading-relaxed max-h-28 overflow-y-auto">
                              {activeProspect.outreachMessage}
                            </p>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyMessage(activeProspect.id, activeProspect.outreachMessage!)
                                }
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                {copiedId === activeProspect.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    <span>Copiado</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copiar</span>
                                  </>
                                )}
                              </button>

                              {activeProspect.phone && (
                                <a
                                  href={createWhatsAppWebUrl(
                                    activeProspect.phone,
                                    activeProspect.outreachMessage
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold flex items-center gap-1"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Abrir no WhatsApp</span>
                                </a>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                            Clique em "Gerar com IA" para criar uma mensagem personalizada para {activeProspect.name}.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                      <a
                        href={activeProspect.googleMapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-400 hover:underline flex items-center gap-1 font-medium"
                      >
                        <span>Abrir no Google Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-500 text-center py-10">
                    Selecione uma empresa na tabela para ver detalhes e gerar a mensagem de prospecção.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Results Table & Bulk Actions */}
          {prospects.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-bold text-slate-200">
                    {selectedCount} de {prospects.length} empresas selecionadas
                  </span>
                  <button
                    type="button"
                    onClick={() => setProspects((prev) => prev.map((p) => ({ ...p, selected: true })))}
                    className="text-[11px] text-emerald-400 hover:underline cursor-pointer"
                  >
                    Marcar Todas
                  </button>
                  <span className="text-slate-600">•</span>
                  <button
                    type="button"
                    onClick={() => setProspects((prev) => prev.map((p) => ({ ...p, selected: false })))}
                    className="text-[11px] text-slate-400 hover:underline cursor-pointer"
                  >
                    Desmarcar
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveCloudReport}
                    disabled={isSavingReport}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    {isSavingReport ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Cloud className="w-3.5 h-3.5" />
                    )}
                    <span>Salvar Relatório ({cloudConnected ? 'Supabase' : 'Nuvem'})</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Exportar CSV</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleImportSelectedToCrm}
                    disabled={selectedCount === 0}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-950/50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Enviar {selectedCount} para o Funil CRM</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/70 text-slate-400 uppercase font-semibold">
                    <tr>
                      <th className="py-2.5 px-3 w-8">
                        <input
                          type="checkbox"
                          checked={prospects.length > 0 && prospects.every((p) => p.selected)}
                          onChange={(e) =>
                            setProspects((prev) =>
                              prev.map((p) => ({ ...p, selected: e.target.checked }))
                            )
                          }
                          className="rounded border-slate-700 bg-slate-950 text-emerald-600"
                        />
                      </th>
                      <th className="py-2.5 px-3">Empresa / Categoria</th>
                      <th className="py-2.5 px-3">Telefone / WhatsApp</th>
                      <th className="py-2.5 px-3">Rede Social (editável)</th>
                      <th className="py-2.5 px-3">Site &amp; Endereço</th>
                      <th className="py-2.5 px-3">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {prospects.map((p) => (
                      <tr
                        key={p.id}
                        onClick={() => setActiveProspectId(p.id)}
                        className={`cursor-pointer transition-colors ${
                          activeProspectId === p.id ? 'bg-emerald-950/20' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={p.selected}
                            onChange={() =>
                              setProspects((prev) =>
                                prev.map((item) =>
                                  item.id === p.id ? { ...item, selected: !item.selected } : item
                                )
                              )
                            }
                            className="rounded border-slate-700 bg-slate-950 text-emerald-600 cursor-pointer"
                          />
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-100 flex flex-wrap items-center gap-1.5">
                            <span>{p.name}</span>
                            {p.importedToCrm && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                No CRM
                              </span>
                            )}
                            {p.hasOwnWebsite === false && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                Sem site próprio
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                            <span>{p.category}</span>
                            {p.rating && (
                              <span className="text-amber-300 font-semibold">
                                ★ {p.rating.toFixed(1)} ({p.reviewsCount || 0})
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3 px-3 font-mono" onClick={(e) => e.stopPropagation()}>
                          {p.phone ? (
                            <a
                              href={createWhatsAppWebUrl(
                                p.phone,
                                p.outreachMessage || `Olá ${p.name}, tudo bem?`
                              )}
                              target="_blank"
                              rel="noreferrer"
                              className="text-emerald-300 hover:underline flex items-center gap-1.5"
                            >
                              <Phone className="w-3 h-3 shrink-0" />
                              <span>{p.phone}</span>
                            </a>
                          ) : (
                            <span className="text-slate-500">Não informado</span>
                          )}
                        </td>

                        <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1.5">
                            <Instagram className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                            <input
                              type="text"
                              value={p.socialHandle}
                              onChange={(e) => handleUpdateSocialHandle(p.id, e.target.value)}
                              placeholder="@instagram"
                              className="w-36 px-2 py-1 bg-slate-950 border border-slate-700 rounded-lg text-[11px] text-pink-300 font-mono focus:outline-none focus:border-pink-500"
                            />
                          </div>
                        </td>

                        <td className="py-3 px-3 max-w-[240px]" onClick={(e) => e.stopPropagation()}>
                          {p.website ? (
                            <a
                              href={p.website}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-400 hover:underline flex items-center gap-1 truncate text-[11px]"
                            >
                              <Globe className="w-3 h-3 shrink-0" />
                              <span className="truncate">{p.website.replace(/^https?:\/\//, '')}</span>
                            </a>
                          ) : (
                            <span className="text-slate-500 text-[11px]">Sem site</span>
                          )}
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {p.address || p.city}
                          </div>
                        </td>

                        <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleGenerateOutreach(p)}
                              disabled={generatingPitchForId === p.id}
                              title="Gerar abordagem com IA"
                              className="px-2 py-1 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              {generatingPitchForId === p.id ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3" />
                              )}
                              <span>IA</span>
                            </button>

                            <a
                              href={p.googleMapsUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir no Google Maps"
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {searchSources.length > 0 && (
                <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-[11px] font-bold text-slate-400">Fontes Google:</span>
                  {searchSources.map((s, idx) => (
                    <a
                      key={idx}
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-0.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-emerald-300 inline-flex items-center gap-1 max-w-[200px] truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{s.title}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Saved Cloud Reports SubTab */
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-emerald-400" />
              <h2 className="text-sm font-bold text-slate-100">
                Relatórios de Prospecção Salvos ({reports.length})
              </h2>
            </div>
            <span className="text-[11px] text-slate-400">
              {cloudConnected ? '☁️ Sincronizado com Supabase' : '💾 Armazenamento local'}
            </span>
          </div>

          {reports.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Building2 className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-xs text-slate-400">
                Nenhum relatório salvo ainda. Faça uma busca na aba "Nova Busca" e clique em "Salvar Relatório".
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  className="bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-white truncate">{rep.title}</h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                        {rep.prospects.length} empresas
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {rep.niche} • {rep.city}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      Salvo {formatRelativeDate(rep.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => handleOpenSavedReport(rep)}
                      className="flex-1 py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      Abrir Relatório
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedReport(rep.id)}
                      title="Excluir relatório"
                      className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-800 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
