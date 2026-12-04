import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  Circle,
  Square,
  Hand,
  Crosshair,
  Layers,
  X,
  Compass,
  Table,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  Lead,
  MapSearchArea,
  MapsProspect,
  MapsProspectReport,
  MapsSearchEngine,
} from '../types';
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

type DrawMode = 'pan' | 'circle' | 'rectangle';
type MapStyleId = 'streets' | 'dark' | 'satellite';

declare global {
  interface Window {
    L?: any;
    __adleadLeafletPromise?: Promise<any>;
  }
}

const ENGINE_LABELS: Record<MapsSearchEngine, string> = {
  places_api: 'Google Places API (Oficial)',
  serper: 'Serper.dev (Google Maps)',
  openstreetmap: 'OpenStreetMap (100% Grátis)',
  google_search_gemini: 'Google Search (Gemini IA)',
};

const RADIUS_PRESETS = [
  { label: '500m', meters: 500 },
  { label: '1 km', meters: 1000 },
  { label: '2 km', meters: 2000 },
  { label: '5 km', meters: 5000 },
  { label: '10 km', meters: 10000 },
  { label: '15 km', meters: 15000 },
];

const BRAZIL_CITY_COORDS: Record<string, [number, number]> = {
  'sao paulo': [-23.5505, -46.6333],
  'rio de janeiro': [-22.9068, -43.1729],
  'belo horizonte': [-19.9167, -43.9345],
  curitiba: [-25.4284, -49.2733],
  florianopolis: [-27.5954, -48.548],
  'porto alegre': [-30.0346, -51.2177],
  brasilia: [-15.7939, -47.8828],
  salvador: [-12.9714, -38.5014],
  fortaleza: [-3.7172, -38.5433],
  recife: [-8.0476, -34.877],
  goiania: [-16.6869, -49.2648],
  campinas: [-22.9099, -47.0626],
  niteroi: [-22.8832, -43.1034],
  marica: [-22.9194, -42.8186],
  santos: [-23.9608, -46.3336],
  vitoria: [-20.3155, -40.3128],
  manaus: [-3.119, -60.0217],
  belem: [-1.4558, -48.5044],
  natal: [-5.7945, -35.211],
  'joao pessoa': [-7.1195, -34.845],
  maceio: [-9.6498, -35.7089],
  'sao luis': [-2.5307, -44.3068],
  cuiaba: [-15.6014, -56.0979],
  'campo grande': [-20.4697, -54.6201],
  'ribeirao preto': [-21.1775, -47.8103],
  sorocaba: [-23.5015, -47.4526],
  uberlandia: [-18.9186, -48.2772],
  joinville: [-26.3045, -48.8487],
  londrina: [-23.3045, -51.1696],
  maringa: [-23.4205, -51.9333],
  'sao jose dos campos': [-23.2237, -45.9009],
  'balneario camboriu': [-26.9906, -48.6352],
  blumenau: [-26.9194, -49.0661],
  guarulhos: [-23.4538, -46.5333],
  osasco: [-23.5325, -46.7917],
  'santo andre': [-23.6639, -46.5383],
  'sao bernardo do campo': [-23.6914, -46.5646],
  'cabo frio': [-22.8894, -42.0286],
  'armacao dos buzios': [-22.7469, -41.8817],
  buzios: [-22.7469, -41.8817],
  'arraial do cabo': [-22.9661, -42.0278],
  macae: [-22.3708, -41.7869],
  petropolis: [-22.505, -43.1786],
  'nova friburgo': [-22.2819, -42.5311],
  'juiz de fora': [-21.7642, -43.3503],
};

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function lookupStaticCityCoords(cityInput: string): [number, number] | null {
  const clean = normalizeText(cityInput).replace(/[,\-\/]\s*[a-z]{2}$/i, '').trim();
  if (BRAZIL_CITY_COORDS[clean]) return BRAZIL_CITY_COORDS[clean];
  for (const [key, coords] of Object.entries(BRAZIL_CITY_COORDS)) {
    if (clean.includes(key)) return coords;
  }
  return null;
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
      reject(new Error('Falha ao carregar o motor do mapa interativo (Leaflet).'));
    };
    document.head.appendChild(script);
  });

  return window.__adleadLeafletPromise;
}

function createTeardropPinHtml(
  index: number,
  options: { active: boolean; hovered: boolean; noSite: boolean; inCrm: boolean }
): string {
  const fill = options.inCrm
    ? '#6366f1'
    : options.noSite
    ? '#f59e0b'
    : '#10b981';
  const stroke = options.active || options.hovered ? '#ffffff' : '#0f172a';
  const scale = options.active ? 1.24 : options.hovered ? 1.14 : 1;
  const ring = options.active
    ? `<span style="position:absolute;inset:-6px;border-radius:9999px;background:${fill}44;animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></span>`
    : '';

  return `
    <div style="position:relative;width:32px;height:40px;transform:scale(${scale});transform-origin:bottom center;transition:transform 150ms ease;filter:drop-shadow(0 4px 6px rgba(0,0,0,0.45));">
      ${ring}
      <svg viewBox="0 0 32 40" width="32" height="40" xmlns="http://www.w3.org/2000/svg">
        <path d="M16 1C8.268 1 2 7.268 2 15c0 9.6 12.1 22.4 13.1 23.45a1.25 1.25 0 0 0 1.8 0C17.9 37.4 30 24.6 30 15 30 7.268 23.732 1 16 1z" fill="${fill}" stroke="${stroke}" stroke-width="${options.active ? 2.6 : 2}"/>
        <circle cx="16" cy="14.5" r="8.5" fill="rgba(15,23,42,0.28)"/>
        <text x="16" y="18.2" text-anchor="middle" fill="#ffffff" font-family="Inter,system-ui,sans-serif" font-size="11" font-weight="800">${index}</text>
      </svg>
    </div>
  `;
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = value == null ? '' : String(value);
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatRadiusLabel(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(meters % 1000 === 0 ? 0 : 1)} km` : `${meters}m`;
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
  const [isLocatingCity, setIsLocatingCity] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [engineUsed, setEngineUsed] = useState<MapsSearchEngine | null>(null);
  const [searchSources, setSearchSources] = useState<GroundingSource[]>([]);

  // Interactive Drawing & Map Style state
  const [drawMode, setDrawMode] = useState<DrawMode>('pan');
  const [circleRadius, setCircleRadius] = useState(3000);
  const [drawnArea, setDrawnArea] = useState<MapSearchArea | null>(null);
  const [mapMovedSinceSearch, setMapMovedSinceSearch] = useState(false);
  const [mapStyle, setMapStyle] = useState<MapStyleId>('streets');
  const [mapReady, setMapReady] = useState(false);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [showFullTable, setShowFullTable] = useState(true);

  // Results & selection
  const [prospects, setProspects] = useState<SelectableProspect[]>([]);
  const [activeProspectId, setActiveProspectId] = useState<string | null>(null);
  const [hoveredProspectId, setHoveredProspectId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Outreach message generator per prospect
  const [generatingPitchForId, setGeneratingPitchForId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Cloud Reports (Supabase)
  const [reports, setReports] = useState<MapsProspectReport[]>([]);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudWarning, setCloudWarning] = useState<string | null>(null);
  const [isSavingReport, setIsSavingReport] = useState(false);

  // Leaflet refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const tileLayersRef = useRef<any[]>([]);
  const markersLayerRef = useRef<any>(null);
  const shapeLayerRef = useRef<any>(null);
  const drawModeRef = useRef<DrawMode>(drawMode);
  const circleRadiusRef = useRef<number>(circleRadius);
  const rectStartRef = useRef<any>(null);
  const tempRectRef = useRef<any>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  drawModeRef.current = drawMode;
  circleRadiusRef.current = circleRadius;

  const existingPlaceIds = new Set(
    existingLeads.map((l) => l.googlePlaceId || l.mapsData?.googlePlaceId).filter(Boolean)
  );
  const existingNames = new Set(existingLeads.map((l) => l.company.toLowerCase()));

  // Load saved reports on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      const loaded = await MapsCloudService.loadReports();
      if (!mounted) return;
      setReports(loaded.reports);
      setCloudConnected(loaded.cloudConnected);
      if (loaded.warning) setCloudWarning(loaded.warning);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Helper to apply 100% free key-less tile layers (OpenStreetMap Standard, Dark OSM, or Esri Satellite)
  const applyTileStyle = useCallback((L: any, map: any, style: MapStyleId) => {
    for (const layer of tileLayersRef.current) {
      map.removeLayer(layer);
    }
    tileLayersRef.current = [];

    if (style === 'streets') {
      const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);
      tileLayersRef.current.push(osm);
    } else if (style === 'dark') {
      const osmDark = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
        className: 'adlead-dark-tiles',
      }).addTo(map);
      tileLayersRef.current.push(osmDark);
    } else {
      const imagery = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri',
          maxZoom: 19,
        }
      ).addTo(map);
      const labels = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
        {
          maxZoom: 19,
          pane: 'overlayPane',
        }
      ).addTo(map);
      tileLayersRef.current.push(imagery, labels);
    }
  }, []);

  // Initialize interactive Leaflet map IMMEDIATELY when on Search tab
  useEffect(() => {
    if (subTab !== 'search') return;
    let cancelled = false;

    loadLeaflet()
      .then((L) => {
        if (cancelled || !mapContainerRef.current) return;
        if (mapInstanceRef.current) {
          mapInstanceRef.current.invalidateSize();
          return;
        }

        setMapLoadError(null);
        const initialCoords = lookupStaticCityCoords(city) || [-23.5505, -46.6333];
        const map = L.map(mapContainerRef.current, {
          zoomControl: false,
          doubleClickZoom: true,
        }).setView(initialCoords, 13);

        L.control.zoom({ position: 'bottomright' }).addTo(map);
        applyTileStyle(L, map, mapStyle);

        markersLayerRef.current = L.layerGroup().addTo(map);
        shapeLayerRef.current = L.layerGroup().addTo(map);

        map.on('moveend', () => {
          setMapMovedSinceSearch(true);
        });

        // Click to place a search circle in Circle mode
        map.on('click', (ev: any) => {
          if (drawModeRef.current !== 'circle') return;
          const { lat, lng } = ev.latlng;
          setDrawnArea({
            type: 'circle',
            lat,
            lng,
            radiusMeters: circleRadiusRef.current,
          });
          setMapMovedSinceSearch(false);
        });

        // Drag-to-draw rectangle in Rectangle mode
        map.on('mousedown', (ev: any) => {
          if (drawModeRef.current !== 'rectangle') return;
          rectStartRef.current = ev.latlng;
          if (tempRectRef.current) {
            tempRectRef.current.remove();
            tempRectRef.current = null;
          }
          tempRectRef.current = L.rectangle([ev.latlng, ev.latlng], {
            color: '#10b981',
            weight: 2.5,
            dashArray: '6 4',
            fillColor: '#10b981',
            fillOpacity: 0.16,
          }).addTo(map);
        });

        map.on('mousemove', (ev: any) => {
          if (drawModeRef.current !== 'rectangle' || !rectStartRef.current || !tempRectRef.current) {
            return;
          }
          tempRectRef.current.setBounds(L.latLngBounds(rectStartRef.current, ev.latlng));
        });

        const finishRectangle = (ev?: any) => {
          if (drawModeRef.current !== 'rectangle' || !rectStartRef.current) return;
          const endLatLng = ev?.latlng;
          const startLatLng = rectStartRef.current;
          rectStartRef.current = null;

          if (tempRectRef.current) {
            tempRectRef.current.remove();
            tempRectRef.current = null;
          }

          if (!endLatLng) return;
          const bounds = L.latLngBounds(startLatLng, endLatLng);
          const south = bounds.getSouth();
          const north = bounds.getNorth();
          const west = bounds.getWest();
          const east = bounds.getEast();

          // Ignore tiny accidental clicks
          if (Math.abs(north - south) < 0.001 || Math.abs(east - west) < 0.001) {
            return;
          }

          setDrawnArea({ type: 'bounds', south, west, north, east });
          setDrawMode('pan');
          setMapMovedSinceSearch(false);
        };

        map.on('mouseup', finishRectangle);

        mapInstanceRef.current = map;
        setMapReady(true);
        window.setTimeout(() => {
          map.invalidateSize();
          const pts = prospects
            .filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number')
            .map((p) => [p.latitude!, p.longitude!] as [number, number]);
          if (pts.length > 1) {
            map.fitBounds(pts, { padding: [48, 48], maxZoom: 15 });
          } else if (pts.length === 1) {
            map.setView(pts[0], 15);
          }
        }, 140);
      })
      .catch((err) => {
        if (!cancelled) {
          setMapLoadError(err?.message || 'Não foi possível carregar o mapa interativo.');
        }
      });

    const handleWindowMouseUp = () => {
      if (drawModeRef.current === 'rectangle' && rectStartRef.current) {
        rectStartRef.current = null;
        if (tempRectRef.current) {
          tempRectRef.current.remove();
          tempRectRef.current = null;
        }
      }
    };
    window.addEventListener('mouseup', handleWindowMouseUp);

    return () => {
      cancelled = true;
      window.removeEventListener('mouseup', handleWindowMouseUp);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
        markersLayerRef.current = null;
        shapeLayerRef.current = null;
        tileLayersRef.current = [];
        setMapReady(false);
      }
    };
  }, [subTab]);

  // Switch tile layers smoothly when user toggles Mapa / Escuro / Satélite
  useEffect(() => {
    if (!mapReady || !mapInstanceRef.current || !window.L) return;
    applyTileStyle(window.L, mapInstanceRef.current, mapStyle);
  }, [mapStyle, mapReady, applyTileStyle]);

  // Toggle Leaflet map dragging when switching to/from Rectangle drawing mode
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const container = map.getContainer();
    if (drawMode === 'rectangle') {
      map.dragging.disable();
      container.style.cursor = 'crosshair';
    } else if (drawMode === 'circle') {
      map.dragging.enable();
      container.style.cursor = 'crosshair';
    } else {
      map.dragging.enable();
      container.style.cursor = '';
    }
  }, [drawMode, mapReady]);

  // Sync circle radius live if a circle is currently drawn
  useEffect(() => {
    if (drawnArea?.type === 'circle' && drawnArea.radiusMeters !== circleRadius) {
      setDrawnArea({ ...drawnArea, radiusMeters: circleRadius });
    }
  }, [circleRadius]);

  // Render drawn shape (Circle with draggable center OR Rectangle) on Leaflet map
  useEffect(() => {
    if (!mapReady || !shapeLayerRef.current || !window.L) return;
    const L = window.L;
    const layer = shapeLayerRef.current;
    layer.clearLayers();

    if (!drawnArea) return;

    if (drawnArea.type === 'circle') {
      L.circle([drawnArea.lat, drawnArea.lng], {
        radius: drawnArea.radiusMeters,
        color: '#10b981',
        weight: 2.5,
        fillColor: '#10b981',
        fillOpacity: 0.14,
      }).addTo(layer);

      const handleIcon = L.divIcon({
        className: 'adlead-circle-center',
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:#10b981;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.45);cursor:grab;"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      const centerMarker = L.marker([drawnArea.lat, drawnArea.lng], {
        icon: handleIcon,
        draggable: true,
        zIndexOffset: 900,
      })
        .addTo(layer)
        .bindTooltip('Arraste para mover o centro do raio', { direction: 'top', offset: [0, -10] });

      centerMarker.on('dragend', (ev: any) => {
        const pos = ev.target.getLatLng();
        setDrawnArea((prev) =>
          prev?.type === 'circle' ? { ...prev, lat: pos.lat, lng: pos.lng } : prev
        );
      });
    } else if (drawnArea.type === 'bounds') {
      L.rectangle(
        [
          [drawnArea.south, drawnArea.west],
          [drawnArea.north, drawnArea.east],
        ],
        {
          color: '#10b981',
          weight: 2.5,
          dashArray: '6 4',
          fillColor: '#10b981',
          fillOpacity: 0.14,
        }
      ).addTo(layer);
    }
  }, [drawnArea, mapReady]);

  // Render custom Google Maps-style numbered teardrop pins
  const geocodedProspects = prospects.filter(
    (p) => typeof p.latitude === 'number' && typeof p.longitude === 'number'
  );

  useEffect(() => {
    if (!mapReady || !markersLayerRef.current || !window.L) return;
    const L = window.L;
    const layer = markersLayerRef.current;
    layer.clearLayers();

    prospects.forEach((p, idx) => {
      if (typeof p.latitude !== 'number' || typeof p.longitude !== 'number') return;
      const isActive = p.id === activeProspectId;
      const isHovered = p.id === hoveredProspectId;
      const icon = L.divIcon({
        className: 'adlead-map-pin',
        html: createTeardropPinHtml(idx + 1, {
          active: isActive,
          hovered: isHovered,
          noSite: p.hasOwnWebsite === false,
          inCrm: Boolean(p.importedToCrm),
        }),
        iconSize: [32, 40],
        iconAnchor: [16, 40],
        tooltipAnchor: [0, -38],
      });

      const marker = L.marker([p.latitude, p.longitude], {
        icon,
        zIndexOffset: isActive ? 1000 : isHovered ? 700 : idx,
      })
        .addTo(layer)
        .bindTooltip(
          `<div style="font-weight:700;font-size:12px;">${idx + 1}. ${p.name.replace(/</g, '&lt;')}</div>${
            p.phone ? `<div style="font-size:11px;color:#059669;">${p.phone}</div>` : ''
          }`,
          { direction: 'top', offset: [0, -4] }
        );

      marker.on('click', () => {
        setActiveProspectId(p.id);
        const card = cardRefs.current[p.id];
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      });
    });
  }, [prospects, activeProspectId, hoveredProspectId, mapReady]);

  // Smooth pan when clicking a business in the sidebar
  const focusProspectOnMap = (p: SelectableProspect) => {
    setActiveProspectId(p.id);
    if (
      mapInstanceRef.current &&
      typeof p.latitude === 'number' &&
      typeof p.longitude === 'number'
    ) {
      mapInstanceRef.current.flyTo([p.latitude, p.longitude], Math.max(15, mapInstanceRef.current.getZoom()), {
        duration: 0.65,
      });
    }
  };

  // Fly map to typed city (static instant lookup + Nominatim fallback)
  const handleFlyToCity = async (targetCity?: string) => {
    const query = (targetCity ?? city).trim();
    if (!query || !mapInstanceRef.current) return;

    const quick = lookupStaticCityCoords(query);
    if (quick) {
      mapInstanceRef.current.flyTo(quick, 13, { duration: 0.8 });
      setMapMovedSinceSearch(true);
      return;
    }

    setIsLocatingCity(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(query)}`,
        { headers: { Accept: 'application/json' } }
      );
      const data = await res.json();
      if (Array.isArray(data) && data[0]?.lat && data[0]?.lon) {
        mapInstanceRef.current.flyTo([Number(data[0].lat), Number(data[0].lon)], 13, {
          duration: 0.85,
        });
        setMapMovedSinceSearch(true);
      } else {
        setSearchError(`Não foi possível centralizar "${query}" no mapa. Você pode arrastar o mapa manualmente.`);
      }
    } catch {
      setSearchError('Não foi possível localizar a cidade automaticamente. Arraste o mapa até a região desejada.');
    } finally {
      setIsLocatingCity(false);
    }
  };

  // Center on browser GPS location, with automatic IP-city fallback (/api/geo/me) if GPS is blocked
  const handleMyLocation = () => {
    if (!mapInstanceRef.current) return;
    setSearchError(null);
    setNotice(null);

    const fallbackToIpGeo = async () => {
      try {
        const res = await fetch('/api/geo/me', { headers: { Accept: 'application/json' } });
        const data = await res.json().catch(() => ({}));
        if (
          data?.available &&
          typeof data.latitude === 'number' &&
          typeof data.longitude === 'number' &&
          mapInstanceRef.current
        ) {
          mapInstanceRef.current.flyTo([data.latitude, data.longitude], 13, { duration: 0.8 });
          setDrawnArea({
            type: 'circle',
            lat: data.latitude,
            lng: data.longitude,
            radiusMeters: circleRadius,
          });
          if (data.city) setCity(data.city);
          setNotice(
            `📍 Mapa centralizado em ${data.city || 'sua região'} (via localização aproximada, pois o GPS do navegador está bloqueado).`
          );
          return;
        }
      } catch {
        // Ignore network error and show manual guidance
      }
      setSearchError(
        'Localização bloqueada no navegador. Clique no ícone de ajustes ao lado do endereço do site → Localização → Permitir, ou digite sua cidade e clique em "Ir".'
      );
    };

    if (!navigator.geolocation) {
      void fallbackToIpGeo();
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        mapInstanceRef.current?.flyTo([latitude, longitude], 14, { duration: 0.8 });
        setDrawnArea({ type: 'circle', lat: latitude, lng: longitude, radiusMeters: circleRadius });
        setNotice('📍 Mapa centralizado na sua localização exata (GPS) com raio de busca pronto.');
      },
      () => {
        void fallbackToIpGeo();
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
    );
  };

  // Core search runner (supports City search, Drawn Circle/Rectangle, or Visible Map Viewport!)
  const runSearch = async (overrideArea?: MapSearchArea | null) => {
    setSearchError(null);
    setNotice(null);
    setSearchSources([]);

    const cleanNiche = niche.trim();
    const cleanCity = city.trim();
    const effectiveArea = overrideArea !== undefined ? overrideArea : drawnArea;

    if (!cleanNiche) {
      setSearchError('Informe o nicho/tipo de empresa para pesquisar.');
      return;
    }
    if (!cleanCity && !effectiveArea) {
      setSearchError('Informe uma cidade ou desenhe uma área no mapa.');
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
        area: effectiveArea || undefined,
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
      setMapMovedSinceSearch(false);

      // Fit map bounds to results if we searched by city name (no drawn area)
      const pts = list
        .filter((p) => typeof p.latitude === 'number' && typeof p.longitude === 'number')
        .map((p) => [p.latitude!, p.longitude!] as [number, number]);
      if (pts.length > 0 && mapInstanceRef.current && !effectiveArea) {
        if (pts.length === 1) {
          mapInstanceRef.current.flyTo(pts[0], 15, { duration: 0.7 });
        } else {
          mapInstanceRef.current.fitBounds(pts, { padding: [48, 48], maxZoom: 15 });
        }
      }

      const areaSuffix =
        effectiveArea?.type === 'circle'
          ? `no raio de ${formatRadiusLabel(effectiveArea.radiusMeters)}`
          : effectiveArea?.type === 'bounds'
          ? 'na área selecionada do mapa'
          : `em ${cleanCity}`;

      setNotice(
        `🎉 ${list.length} empresas encontradas para "${cleanNiche}" ${areaSuffix} (${ENGINE_LABELS[result.engine]}).`
      );
    } catch (err: any) {
      setSearchError(err?.message || 'Erro ao buscar empresas.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch();
  };

  const handleClearSearch = () => {
    setNiche('');
    setCity('');
    setOnlyWithoutOwnSite(false);
    setProspects([]);
    setActiveProspectId(null);
    setHoveredProspectId(null);
    setDrawnArea(null);
    setDrawMode('pan');
    setSearchError(null);
    setNotice(null);
    setSearchSources([]);
    setEngineUsed(null);
    setMapMovedSinceSearch(false);
  };

  // Floating Google Maps "Buscar nesta área" button action
  const handleSearchThisMapArea = () => {
    if (drawnArea) {
      runSearch(drawnArea);
      return;
    }
    if (!mapInstanceRef.current) return;
    const b = mapInstanceRef.current.getBounds();
    const viewportBounds: MapSearchArea = {
      type: 'bounds',
      south: b.getSouth(),
      west: b.getWest(),
      north: b.getNorth(),
      east: b.getEast(),
    };
    runSearch(viewportBounds);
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
        adReference: `Empresa localizada no mapa em ${prospect.city}${
          prospect.rating ? ` (avaliação ${prospect.rating} estrelas)` : ''
        }`,
        customGoal: 'Apresentar solução de prospecção e conversão no WhatsApp',
        tone: 'Humano, cordial e direto',
      });

      const bestText =
        pitches[0]?.text ||
        `Olá equipe ${prospect.name}! Encontrei vocês pelo mapa em ${prospect.city}. Podemos conversar rapidamente sobre como aumentar o retorno dos contatos no WhatsApp?`;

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
      'Link Mapa',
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
    a.download = `prospeccao-mapa-${niche.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveCloudReport = async () => {
    if (prospects.length === 0) return;
    setIsSavingReport(true);
    setNotice(null);
    try {
      const result = await MapsCloudService.saveReport({
        title: `${niche} — ${city || 'Área no Mapa'}`,
        niche,
        city: city || 'Área no Mapa',
        query: `${niche} em ${city || 'Área no Mapa'}`,
        engine: engineUsed || 'openstreetmap',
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
    setDrawnArea(null);
    setProspects(report.prospects.map((p) => ({ ...p, selected: true })));
    setActiveProspectId(report.prospects[0]?.id || null);
    setSubTab('search');
    setNotice(`📂 Relatório "${report.title}" carregado (${report.prospects.length} empresas).`);
  };

  const handleDeleteSavedReport = async (reportId: string) => {
    await MapsCloudService.deleteReport(reportId);
    setReports((prev) => prev.filter((r) => r.id !== reportId));
  };

  const buildLeadPayload = (p: SelectableProspect): Partial<Lead> => ({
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
      `Prospectado via Mapa (${p.city}).`,
      p.address ? `Endereço: ${p.address}.` : '',
      p.website ? `Site: ${p.website}.` : 'Sem site próprio.',
      p.rating ? `Avaliação: ${p.rating}⭐ (${p.reviewsCount || 0} avaliações).` : '',
      p.outreachMessage ? `Abordagem sugerida: ${p.outreachMessage}` : '',
    ]
      .filter(Boolean)
      .join(' '),
    tags: ['Mapa', p.city, p.category || niche].filter(Boolean),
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
  });

  const handleImportSingleToCrm = (prospect: SelectableProspect) => {
    onImportLeads([buildLeadPayload(prospect)]);
    setProspects((prev) =>
      prev.map((p) => (p.id === prospect.id ? { ...p, importedToCrm: true, selected: false } : p))
    );
    setNotice(`🎉 "${prospect.name}" enviada para o Funil CRM!`);
  };

  const handleImportSelectedToCrm = () => {
    const selected = prospects.filter((p) => p.selected);
    if (selected.length === 0) return;

    onImportLeads(selected.map(buildLeadPayload));
    setProspects((prev) =>
      prev.map((p) => (p.selected ? { ...p, importedToCrm: true, selected: false } : p))
    );
    setNotice(`🎉 ${selected.length} empresas enviadas para o Funil CRM!`);
  };

  const activeProspect = prospects.find((p) => p.id === activeProspectId) || null;
  const selectedCount = prospects.filter((p) => p.selected).length;

  return (
    <div className="space-y-4">
      {/* Compact Header Bar */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-950/60 via-slate-900 to-teal-950/50 border border-emerald-900/40 px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <MapPin className="w-3 h-3" />
              Mapa Interativo de Prospecção
            </span>
            <span className="text-[11px] text-slate-400">
              Desenhe um raio, retângulo ou navegue pelo mapa e clique em <strong className="text-emerald-300">Buscar nesta área</strong>
            </span>
          </div>
          <h1 className="text-lg md:text-xl font-extrabold text-white tracking-tight">
            Busca Visual no Mapa &amp; Relatórios na Nuvem
          </h1>
        </div>

        {/* Sub-tab switch */}
        <div className="flex bg-slate-950/80 p-1 rounded-xl border border-slate-800 shrink-0 self-start md:self-center">
          <button
            type="button"
            onClick={() => setSubTab('search')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subTab === 'search'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Mapa &amp; Busca
          </button>
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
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
        <div className="p-3 bg-amber-950/30 border border-amber-800/50 rounded-xl text-xs text-amber-200 flex items-center gap-2.5">
          <Cloud className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{cloudWarning}</span>
        </div>
      )}

      {notice && (
        <div className="p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-xl text-xs text-emerald-200 flex items-center justify-between gap-3">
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
        <div className="space-y-4">
          {/* Google Maps-Style Interactive Split Workspace (ALWAYS VISIBLE) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col lg:flex-row lg:h-[690px]">
            {/* LEFT SIDEBAR (Google Maps style search + numbered results list) */}
            <div className="w-full lg:w-[400px] xl:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 flex flex-col bg-slate-950/70 max-h-[580px] lg:max-h-none">
              {/* Search Form */}
              <form onSubmit={handleFormSubmit} className="p-4 border-b border-slate-800 space-y-2.5 bg-slate-900/90">
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={niche}
                      onChange={(e) => setNiche(e.target.value)}
                      placeholder="Nicho: Clínica Odontológica, Estética..."
                      className="w-full pl-8 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Cidade, UF (ou desenhe no mapa)"
                        className="w-full pl-8 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleFlyToCity()}
                      disabled={isLocatingCity}
                      title="Centralizar mapa nesta cidade"
                      className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 rounded-xl text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {isLocatingCity ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                      ) : (
                        <Compass className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      <span>Ir</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-12 gap-1.5">
                    <select
                      value={selectedProvider}
                      onChange={(e) => setSelectedProvider(e.target.value as 'auto' | MapsSearchEngine)}
                      className="col-span-6 px-2.5 py-2 bg-slate-950 border border-slate-700 rounded-xl text-[11px] text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      <option value="auto">Automático (Melhor)</option>
                      <option value="openstreetmap">OpenStreetMap (Grátis)</option>
                      <option value="serper">Serper Maps (2.500 grátis)</option>
                      <option value="places_api">Google Places (Oficial)</option>
                      <option value="google_search_gemini">Gemini Search (IA)</option>
                    </select>

                    <select
                      value={maxResults}
                      onChange={(e) => setMaxResults(parseInt(e.target.value, 10))}
                      className="col-span-2 px-1.5 py-2 bg-slate-950 border border-slate-700 rounded-xl text-[11px] text-slate-200 focus:outline-none focus:border-emerald-500 cursor-pointer"
                    >
                      <option value={10}>10</option>
                      <option value={15}>15</option>
                      <option value={20}>20</option>
                    </select>

                    <button
                      type="submit"
                      disabled={isSearching}
                      className="col-span-4 py-2 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-md shadow-emerald-950/50 transition-all cursor-pointer"
                    >
                      {isSearching ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      <span>{isSearching ? 'Buscando' : 'Buscar'}</span>
                    </button>
                  </div>
                </div>

                {/* Filter + Clear Search + Active Drawn Area Pill */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-300 hover:text-white">
                    <input
                      type="checkbox"
                      checked={onlyWithoutOwnSite}
                      onChange={(e) => setOnlyWithoutOwnSite(e.target.checked)}
                      className="rounded border-slate-700 bg-slate-950 text-emerald-600 focus:ring-0"
                    />
                    <span>Só sem site próprio</span>
                  </label>

                  <div className="flex items-center gap-1.5">
                    {drawnArea && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-semibold text-emerald-300">
                        {drawnArea.type === 'circle'
                          ? `⭕ Raio ${formatRadiusLabel(drawnArea.radiusMeters)}`
                          : '⬜ Área desenhada'}
                        <button
                          type="button"
                          onClick={() => setDrawnArea(null)}
                          className="ml-0.5 hover:text-white cursor-pointer"
                          title="Remover área desenhada"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={handleClearSearch}
                      disabled={isSearching}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-500/20 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      title="Limpar campos, resultados e área desenhada no mapa"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Limpar pesquisa</span>
                    </button>
                  </div>
                </div>

                {searchError && (
                  <div className="p-2.5 bg-rose-500/10 border border-rose-500/25 rounded-xl text-[11px] text-rose-300 flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{searchError}</span>
                  </div>
                )}
              </form>

              {/* Results Header */}
              <div className="px-4 py-2 border-b border-slate-800/80 flex items-center justify-between text-[11px] bg-slate-900/40">
                <span className="font-semibold text-slate-300">
                  {prospects.length > 0
                    ? `${prospects.length} resultados (${geocodedProspects.length} pinos no mapa)`
                    : 'Pronto para explorar o mapa'}
                </span>
                {engineUsed && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-emerald-300 border border-slate-700 truncate max-w-[165px]">
                    {ENGINE_LABELS[engineUsed]}
                  </span>
                )}
              </div>

              {/* Scrollable Google Maps-Style List */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
                {prospects.length === 0 ? (
                  <div className="p-6 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 mx-auto">
                      <MapPin className="w-6 h-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-slate-200">
                        Explore e desenhe direto no mapa
                      </p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        1. Navegue até o bairro desejado e clique em <strong className="text-emerald-300">Buscar nesta área</strong>.<br />
                        2. Ou use as ferramentas <strong className="text-emerald-300">Raio</strong> / <strong className="text-emerald-300">Desenhar Área</strong> no topo do mapa.<br />
                        3. Pinos <span className="text-amber-300 font-semibold">amarelos</span> indicam empresas sem site próprio!
                      </p>
                    </div>
                  </div>
                ) : (
                  prospects.map((p, idx) => {
                    const isActive = p.id === activeProspectId;
                    const pinColor = p.importedToCrm
                      ? 'bg-indigo-600'
                      : p.hasOwnWebsite === false
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-emerald-600 text-white';

                    return (
                      <div
                        key={p.id}
                        ref={(el) => {
                          cardRefs.current[p.id] = el;
                        }}
                        onClick={() => focusProspectOnMap(p)}
                        onMouseEnter={() => setHoveredProspectId(p.id)}
                        onMouseLeave={() => setHoveredProspectId((cur) => (cur === p.id ? null : cur))}
                        className={`p-3.5 cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-emerald-950/35 border-l-2 border-l-emerald-400'
                            : 'hover:bg-slate-900/70'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          {/* Checkbox + Pin Index */}
                          <div className="flex flex-col items-center gap-1.5 pt-0.5 shrink-0">
                            <span
                              className={`w-6 h-6 rounded-full text-[11px] font-extrabold flex items-center justify-center shadow ${pinColor}`}
                            >
                              {idx + 1}
                            </span>
                            <input
                              type="checkbox"
                              checked={p.selected}
                              onClick={(e) => e.stopPropagation()}
                              onChange={() =>
                                setProspects((prev) =>
                                  prev.map((item) =>
                                    item.id === p.id
                                      ? { ...item, selected: !item.selected }
                                      : item
                                  )
                                )
                              }
                              className="rounded border-slate-700 bg-slate-950 text-emerald-600 cursor-pointer"
                            />
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-xs font-bold text-slate-100 leading-snug truncate">
                                {p.name}
                              </h3>
                              {p.rating && (
                                <span className="text-[10px] font-bold text-amber-300 flex items-center gap-0.5 shrink-0">
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                  {p.rating.toFixed(1)}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] text-slate-400 truncate max-w-[140px]">
                                {p.category}
                              </span>
                              {p.hasOwnWebsite === false && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                  Sem site próprio
                                </span>
                              )}
                              {p.importedToCrm && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                                  No CRM
                                </span>
                              )}
                            </div>

                            {p.address && (
                              <p className="text-[10px] text-slate-400 truncate">{p.address}</p>
                            )}

                            <div
                              className="flex flex-wrap items-center gap-2.5 pt-1 text-[11px]"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {p.phone ? (
                                <a
                                  href={createWhatsAppWebUrl(
                                    p.phone,
                                    p.outreachMessage || `Olá ${p.name}, tudo bem?`
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-emerald-400 hover:underline font-mono flex items-center gap-1"
                                >
                                  <Phone className="w-3 h-3" />
                                  <span>{p.phone}</span>
                                </a>
                              ) : (
                                <span className="text-slate-500 text-[10px]">Sem telefone</span>
                              )}

                              {p.socialHandle && (
                                <span className="text-pink-300 font-mono text-[10px] flex items-center gap-0.5">
                                  <Instagram className="w-3 h-3" />
                                  {p.socialHandle}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Sticky Sidebar Bulk Actions Footer */}
              {prospects.length > 0 && (
                <div className="p-3 border-t border-slate-800 bg-slate-900/95 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-semibold">
                      {selectedCount} de {prospects.length} selecionadas
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setProspects((prev) => prev.map((p) => ({ ...p, selected: true })))}
                        className="text-emerald-400 hover:underline cursor-pointer"
                      >
                        Todas
                      </button>
                      <span className="text-slate-600">•</span>
                      <button
                        type="button"
                        onClick={() => setProspects((prev) => prev.map((p) => ({ ...p, selected: false })))}
                        className="text-slate-400 hover:underline cursor-pointer"
                      >
                        Limpar
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleImportSelectedToCrm}
                      disabled={selectedCount === 0}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Enviar {selectedCount} p/ CRM</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveCloudReport}
                      disabled={isSavingReport}
                      title={`Salvar relatório (${cloudConnected ? 'Supabase' : 'Local'})`}
                      className="p-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 cursor-pointer"
                    >
                      {isSavingReport ? (
                        <RefreshCw className="w-4 h-4 animate-spin" />
                      ) : (
                        <Cloud className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      title="Exportar CSV"
                      className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-400 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT INTERACTIVE MAP CANVAS (Google Maps Style) */}
            <div className="relative flex-1 min-h-[520px] lg:min-h-0 bg-slate-950">
              {/* Leaflet Container */}
              {!mapLoadError ? (
                <div ref={mapContainerRef} className="w-full h-full min-h-[520px] z-0" />
              ) : (
                <div className="w-full h-full min-h-[520px] flex flex-col items-center justify-center p-6 text-center space-y-2">
                  <AlertCircle className="w-8 h-8 text-rose-400" />
                  <p className="text-xs text-rose-300 font-semibold">{mapLoadError}</p>
                </div>
              )}

              {/* TOP-LEFT FLOATING DRAWING TOOLBAR */}
              <div className="absolute top-3 left-3 z-[400] flex flex-col gap-2">
                <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/90 backdrop-blur-md border border-slate-700/80 shadow-xl">
                  <button
                    type="button"
                    onClick={() => setDrawMode('pan')}
                    title="Navegar pelo mapa"
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      drawMode === 'pan'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Navegar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDrawMode('circle')}
                    title="Clique no mapa para desenhar um círculo/raio de busca"
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      drawMode === 'circle'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Circle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Raio</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDrawMode('rectangle')}
                    title="Clique e arraste no mapa para desenhar uma área retangular"
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                      drawMode === 'rectangle'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Desenhar Área</span>
                  </button>

                  {drawnArea && (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawnArea(null);
                        setDrawMode('pan');
                      }}
                      title="Limpar desenho do mapa"
                      className="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Contextual Hint / Radius Selector when drawing */}
                {(drawMode === 'circle' || drawnArea?.type === 'circle') && (
                  <div className="p-2 rounded-xl bg-slate-950/90 backdrop-blur-md border border-emerald-500/40 shadow-xl space-y-1.5 max-w-[270px]">
                    <div className="text-[10px] font-semibold text-emerald-300">
                      {drawnArea?.type === 'circle'
                        ? 'Raio ativo (arraste o ponto central ou ajuste):'
                        : 'Clique em qualquer ponto do mapa para posicionar o raio:'}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {RADIUS_PRESETS.map((preset) => (
                        <button
                          key={preset.meters}
                          type="button"
                          onClick={() => setCircleRadius(preset.meters)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                            circleRadius === preset.meters
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {drawMode === 'rectangle' && (
                  <div className="px-3 py-1.5 rounded-xl bg-slate-950/90 backdrop-blur-md border border-emerald-500/40 shadow-xl text-[11px] font-semibold text-emerald-300">
                    Clique e arraste no mapa para desenhar o retângulo de busca
                  </div>
                )}
              </div>

              {/* TOP-CENTER FLOATING GOOGLE MAPS "BUSCAR NESTA ÁREA" BUTTON */}
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[400] hidden md:block">
                {(mapMovedSinceSearch || drawnArea || prospects.length === 0) && (
                  <button
                    type="button"
                    onClick={handleSearchThisMapArea}
                    disabled={isSearching}
                    className="px-4 py-2 rounded-full bg-white hover:bg-emerald-50 text-slate-900 font-bold text-xs shadow-xl border border-slate-200 flex items-center gap-2 transition-all hover:scale-[1.02] cursor-pointer disabled:opacity-60"
                  >
                    {isSearching ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                    ) : (
                      <Search className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                    <span>
                      {drawnArea?.type === 'circle'
                        ? `Buscar no raio (${formatRadiusLabel(drawnArea.radiusMeters)})`
                        : drawnArea?.type === 'bounds'
                        ? 'Buscar na área desenhada'
                        : 'Buscar nesta área'}
                    </span>
                  </button>
                )}
              </div>

              {/* TOP-RIGHT MAP STYLE SWITCHER + GPS */}
              <div className="absolute top-3 right-3 z-[400] flex items-center gap-1.5">
                <div className="flex items-center p-1 rounded-xl bg-slate-950/90 backdrop-blur-md border border-slate-700/80 shadow-xl text-[11px]">
                  <Layers className="w-3.5 h-3.5 text-slate-400 mx-1.5 hidden sm:block" />
                  {(
                    [
                      { id: 'streets', label: 'Mapa' },
                      { id: 'dark', label: 'Escuro' },
                      { id: 'satellite', label: 'Satélite' },
                    ] as const
                  ).map((layer) => (
                    <button
                      key={layer.id}
                      type="button"
                      onClick={() => setMapStyle(layer.id)}
                      className={`px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                        mapStyle === layer.id
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {layer.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleMyLocation}
                  title="Usar minha localização atual"
                  className="p-2 rounded-xl bg-slate-950/90 hover:bg-slate-800 backdrop-blur-md border border-slate-700/80 text-emerald-400 shadow-xl cursor-pointer"
                >
                  <Crosshair className="w-4 h-4" />
                </button>
              </div>

              {/* MOBILE "BUSCAR NESTA ÁREA" BUTTON */}
              <div className="absolute bottom-3 left-3 z-[400] md:hidden">
                <button
                  type="button"
                  onClick={handleSearchThisMapArea}
                  disabled={isSearching}
                  className="px-3.5 py-2 rounded-full bg-white text-slate-900 font-bold text-xs shadow-xl border border-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  {isSearching ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                  ) : (
                    <Search className="w-3.5 h-3.5 text-emerald-600" />
                  )}
                  <span>
                    {drawnArea ? 'Buscar na área' : 'Buscar aqui'}
                  </span>
                </button>
              </div>

              {/* PIN LEGEND (Bottom Left on Desktop when no floating card open) */}
              {!activeProspect && prospects.length > 0 && (
                <div className="hidden md:flex absolute bottom-3 left-3 z-[400] items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-950/85 backdrop-blur-md border border-slate-700/80 text-[10px] text-slate-300 shadow-lg">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Com site
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Sem site próprio
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Já no CRM
                  </span>
                </div>
              )}

              {/* FLOATING SELECTED PROSPECT CARD (Bottom overlay on map, Google Maps style) */}
              {activeProspect && (
                <div className="absolute bottom-3 left-3 right-14 z-[400] max-w-xl bg-slate-950/95 backdrop-blur-md border border-slate-700 rounded-2xl p-4 shadow-2xl space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-white truncate">{activeProspect.name}</h3>
                        {activeProspect.rating && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                            <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                            {activeProspect.rating.toFixed(1)} ({activeProspect.reviewsCount || 0})
                          </span>
                        )}
                        {activeProspect.hasOwnWebsite === false && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            Sem site próprio
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate">
                        {activeProspect.category}
                        {activeProspect.address ? ` • ${activeProspect.address}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveProspectId(null)}
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
                      title="Fechar card"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Contact row */}
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    {activeProspect.phone && (
                      <a
                        href={createWhatsAppWebUrl(
                          activeProspect.phone,
                          activeProspect.outreachMessage || `Olá ${activeProspect.name}, tudo bem?`
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="text-emerald-400 hover:underline font-mono flex items-center gap-1"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{activeProspect.phone}</span>
                      </a>
                    )}
                    {activeProspect.website && (
                      <a
                        href={activeProspect.website}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-400 hover:underline flex items-center gap-1 max-w-[200px] truncate"
                      >
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{activeProspect.website.replace(/^https?:\/\//, '')}</span>
                      </a>
                    )}
                    <div className="flex items-center gap-1">
                      <Instagram className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                      <input
                        type="text"
                        value={activeProspect.socialHandle}
                        onChange={(e) => handleUpdateSocialHandle(activeProspect.id, e.target.value)}
                        placeholder="@instagram"
                        className="w-28 px-2 py-0.5 bg-slate-900 border border-slate-700 rounded-md text-[11px] text-pink-300 font-mono focus:outline-none focus:border-pink-500"
                      />
                    </div>
                  </div>

                  {/* AI Message Preview if generated */}
                  {activeProspect.outreachMessage && (
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 space-y-2">
                      <p className="text-[11px] text-slate-200 whitespace-pre-wrap leading-relaxed max-h-20 overflow-y-auto">
                        {activeProspect.outreachMessage}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyMessage(activeProspect.id, activeProspect.outreachMessage!)
                          }
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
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
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center gap-1"
                          >
                            <Send className="w-3 h-3" />
                            <span>Enviar no WhatsApp</span>
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Quick Actions Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleGenerateOutreach(activeProspect)}
                        disabled={generatingPitchForId === activeProspect.id}
                        className="px-2.5 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/30 text-purple-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        {generatingPitchForId === activeProspect.id ? (
                          <RefreshCw className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3" />
                        )}
                        <span>Gerar Abordagem IA</span>
                      </button>

                      {!activeProspect.importedToCrm && (
                        <button
                          type="button"
                          onClick={() => handleImportSingleToCrm(activeProspect)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Enviar p/ CRM</span>
                        </button>
                      )}
                    </div>

                    <a
                      href={activeProspect.googleMapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-400 hover:underline flex items-center gap-1 text-[11px] font-semibold"
                    >
                      <span>Ver no Mapa Externo</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Collapsible Full Table View (for spreadsheet review, inline @instagram editing & CSV) */}
          {prospects.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <button
                type="button"
                onClick={() => setShowFullTable((v) => !v)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-bold text-slate-200 hover:bg-slate-800/40 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Table className="w-4 h-4 text-emerald-400" />
                  Tabela Completa &amp; Edição em Lote ({prospects.length} empresas)
                </span>
                {showFullTable ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showFullTable && (
                <div className="p-5 pt-2 space-y-4 border-t border-slate-800">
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
                          <th className="py-2.5 px-3"># / Empresa</th>
                          <th className="py-2.5 px-3">Telefone / WhatsApp</th>
                          <th className="py-2.5 px-3">Rede Social (editável)</th>
                          <th className="py-2.5 px-3">Site &amp; Endereço</th>
                          <th className="py-2.5 px-3">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {prospects.map((p, idx) => (
                          <tr
                            key={p.id}
                            onClick={() => focusProspectOnMap(p)}
                            className={`cursor-pointer transition-colors ${
                              activeProspectId === p.id ? 'bg-emerald-950/25' : 'hover:bg-slate-800/40'
                            }`}
                          >
                            <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={p.selected}
                                onChange={() =>
                                  setProspects((prev) =>
                                    prev.map((item) =>
                                      item.id === p.id
                                        ? { ...item, selected: !item.selected }
                                        : item
                                    )
                                  )
                                }
                                className="rounded border-slate-700 bg-slate-950 text-emerald-600 cursor-pointer"
                              />
                            </td>

                            <td className="py-3 px-3">
                              <div className="font-bold text-slate-100 flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-mono text-emerald-400">#{idx + 1}</span>
                                <span>{p.name}</span>
                                {p.importedToCrm && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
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
                                  title="Abrir no Mapa"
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
                      <span className="text-[11px] font-bold text-slate-400">Fontes:</span>
                      {searchSources.map((s, idx) => (
                        <a
                          key={idx}
                          href={s.url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2 py-0.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] text-emerald-300 inline-flex items-center gap-1 max-w-[240px] truncate"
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
                Nenhum relatório salvo ainda. Faça uma busca na aba "Mapa &amp; Busca" e clique no botão de nuvem para salvar.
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
                      Abrir no Mapa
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
