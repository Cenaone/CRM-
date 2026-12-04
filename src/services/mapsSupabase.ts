import { ensureSupabaseClient } from './supabase';
import { Lead, MapsProspect, MapsProspectReport } from '../types';

const LOCAL_REPORTS_KEY = 'adlead_maps_reports_v1';

function readLocalReports(): MapsProspectReport[] {
  try {
    const raw = localStorage.getItem(LOCAL_REPORTS_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.warn('Error reading local maps reports:', e);
  }
  return [];
}

function writeLocalReports(reports: MapsProspectReport[]): void {
  try {
    localStorage.setItem(LOCAL_REPORTS_KEY, JSON.stringify(reports));
  } catch (e) {
    console.warn('Error writing local maps reports:', e);
  }
}

export const MapsCloudService = {
  async loadReports(): Promise<{ reports: MapsProspectReport[]; cloudConnected: boolean; warning?: string }> {
    const local = readLocalReports();
    try {
      const client = await ensureSupabaseClient();
      if (!client) {
        return { reports: local, cloudConnected: false };
      }

      const { data: sessionData } = await client.auth.getSession();
      const userId = sessionData?.session?.user?.id;
      if (!userId) {
        return { reports: local, cloudConnected: false };
      }

      const { data: reportRows, error: repErr } = await client
        .from('maps_prospect_reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30);

      if (repErr) {
        return {
          reports: local,
          cloudConnected: false,
          warning:
            'Tabelas do Google Maps ainda não criadas no Supabase. Execute supabase/migrations/20261204_google_maps_prospecting_rls.sql no SQL Editor para sincronizar na nuvem.',
        };
      }

      if (!reportRows || reportRows.length === 0) {
        return { reports: local, cloudConnected: true };
      }

      const reportIds = reportRows.map((r: any) => r.id);
      const { data: prospectRows, error: prosErr } = await client
        .from('maps_prospects')
        .select('*')
        .in('report_id', reportIds);

      if (prosErr) {
        return { reports: local, cloudConnected: false };
      }

      const byReport = new Map<string, MapsProspect[]>();
      const nowMs = Date.now();
      for (const row of prospectRows || []) {
        const expiresMs = row.coords_expires_at ? Date.parse(row.coords_expires_at) : 0;
        const coordsValid = !expiresMs || expiresMs > nowMs;
        const item: MapsProspect = {
          id: row.id,
          googlePlaceId: row.google_place_id || undefined,
          name: row.name,
          category: row.category || '',
          phone: row.phone || '',
          website: row.website || '',
          socialHandle: row.social_handle || '',
          socialUrl: row.social_url || '',
          address: row.address || '',
          city: row.city || '',
          rating: row.rating != null ? Number(row.rating) : undefined,
          reviewsCount: row.reviews_count ?? 0,
          googleMapsUrl: row.google_maps_url || '',
          latitude: coordsValid && row.latitude != null ? Number(row.latitude) : undefined,
          longitude: coordsValid && row.longitude != null ? Number(row.longitude) : undefined,
          coordsExpiresAt: row.coords_expires_at || undefined,
          outreachMessage: row.outreach_message || '',
          importedToCrm: Boolean(row.imported_to_crm),
        };
        const arr = byReport.get(row.report_id) || [];
        arr.push(item);
        byReport.set(row.report_id, arr);
      }

      const hydrated: MapsProspectReport[] = reportRows.map((r: any) => ({
        id: r.id,
        title: r.title,
        niche: r.niche,
        city: r.city,
        query: r.query,
        engine:
          r.engine === 'google_search_gemini' ||
          r.engine === 'serper' ||
          r.engine === 'openstreetmap'
            ? r.engine
            : 'places_api',
        totalResults: r.total_results ?? (byReport.get(r.id)?.length || 0),
        createdAt: r.created_at,
        prospects: byReport.get(r.id) || [],
      }));

      writeLocalReports(hydrated);
      return { reports: hydrated, cloudConnected: true };
    } catch {
      return { reports: local, cloudConnected: false };
    }
  },

  async saveReport(report: Omit<MapsProspectReport, 'id' | 'createdAt'>): Promise<{
    report: MapsProspectReport;
    syncedToCloud: boolean;
    warning?: string;
  }> {
    const localFallback: MapsProspectReport = {
      ...report,
      id: `local-report-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };

    try {
      const client = await ensureSupabaseClient();
      const { data: sessionData } = client ? await client.auth.getSession() : { data: null };
      const userId = sessionData?.session?.user?.id;

      if (!client || !userId) {
        const existing = readLocalReports();
        writeLocalReports([localFallback, ...existing]);
        return { report: localFallback, syncedToCloud: false };
      }

      let { data: insertedReport, error: repErr } = await client
        .from('maps_prospect_reports')
        .insert({
          user_id: userId,
          title: report.title,
          niche: report.niche,
          city: report.city,
          query: report.query,
          engine: report.engine,
          total_results: report.prospects.length,
        })
        .select('*')
        .single();

      // Compatibility fallback if existing DB check constraint only allows places_api / google_search_gemini
      if (repErr && (report.engine === 'serper' || report.engine === 'openstreetmap')) {
        const retry = await client
          .from('maps_prospect_reports')
          .insert({
            user_id: userId,
            title: report.title,
            niche: report.niche,
            city: report.city,
            query: report.query,
            engine: 'places_api',
            total_results: report.prospects.length,
          })
          .select('*')
          .single();
        insertedReport = retry.data;
        repErr = retry.error;
      }

      if (repErr || !insertedReport) {
        const existing = readLocalReports();
        writeLocalReports([localFallback, ...existing]);
        return {
          report: localFallback,
          syncedToCloud: false,
          warning:
            'Relatório salvo localmente. Execute a migração 20261204_google_maps_prospecting_rls.sql no Supabase para salvar na nuvem.',
        };
      }

      const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
      const rows = report.prospects.map((p) => ({
        report_id: insertedReport.id,
        user_id: userId,
        google_place_id: p.googlePlaceId || null,
        name: p.name,
        category: p.category || '',
        phone: p.phone || '',
        website: p.website || '',
        social_handle: p.socialHandle || '',
        social_url: p.socialUrl || '',
        address: p.address || '',
        city: p.city || report.city,
        rating: p.rating ?? null,
        reviews_count: p.reviewsCount ?? 0,
        google_maps_url: p.googleMapsUrl || '',
        latitude: p.latitude ?? null,
        longitude: p.longitude ?? null,
        coords_expires_at: p.coordsExpiresAt || expiresAt,
        outreach_message: p.outreachMessage || '',
        imported_to_crm: Boolean(p.importedToCrm),
      }));

      if (rows.length > 0) {
        const { error: prospectsError } = await client.from('maps_prospects').insert(rows);
        if (prospectsError) {
          await client.from('maps_prospect_reports').delete().eq('id', insertedReport.id);
          throw prospectsError;
        }
      }

      const saved: MapsProspectReport = {
        id: insertedReport.id,
        title: insertedReport.title,
        niche: insertedReport.niche,
        city: insertedReport.city,
        query: insertedReport.query,
        engine: insertedReport.engine,
        totalResults: report.prospects.length,
        createdAt: insertedReport.created_at,
        prospects: report.prospects,
      };

      const existing = readLocalReports().filter((r) => r.id !== saved.id);
      writeLocalReports([saved, ...existing]);
      return { report: saved, syncedToCloud: true };
    } catch {
      const existing = readLocalReports();
      writeLocalReports([localFallback, ...existing]);
      return { report: localFallback, syncedToCloud: false };
    }
  },

  async deleteReport(reportId: string): Promise<void> {
    const remaining = readLocalReports().filter((r) => r.id !== reportId);
    writeLocalReports(remaining);

    if (reportId.startsWith('local-report-')) return;

    try {
      const client = await ensureSupabaseClient();
      if (!client) return;
      await client.from('maps_prospect_reports').delete().eq('id', reportId);
    } catch (e) {
      console.warn('Failed deleting report in Supabase:', e);
    }
  },

  async syncImportedLeadsToSupabase(leads: Lead[]): Promise<boolean> {
    try {
      const client = await ensureSupabaseClient();
      if (!client) return false;
      const { data: sessionData } = await client.auth.getSession();
      const userId = sessionData?.session?.user?.id;
      if (!userId || leads.length === 0) return false;

      const rows = leads.map((l) => ({
        user_id: userId,
        name: l.name,
        company: l.company || l.name,
        instagram: l.instagram || '',
        phone: l.phone || '',
        email: l.email || '',
        niche: l.niche || 'Geral',
        stage: l.stage || 'new',
        source: l.source || 'google_maps',
        lead_score: l.leadScore ?? 85,
        estimated_value: l.estimatedValue ?? 3500,
        notes: l.notes || '',
        tags: l.tags || [],
        website: l.website || l.mapsData?.website || '',
        address: l.address || l.mapsData?.address || '',
        google_place_id: l.googlePlaceId || l.mapsData?.googlePlaceId || null,
        maps_data: l.mapsData || null,
        messages_history: l.messagesHistory || [],
      }));

      const { error } = await client.from('leads').insert(rows);
      return !error;
    } catch {
      return false;
    }
  },
};
