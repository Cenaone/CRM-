import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthPage } from './components/auth/AuthPage';
import { UpdatePasswordModal } from './components/auth/UpdatePasswordModal';
import { UsersView } from './components/UsersView';
import { Header } from './components/Header';
import { KanbanBoard } from './components/KanbanBoard';
import { AdLibraryView } from './components/AdLibraryView';
import { InstagramImporterView } from './components/InstagramImporterView';
import { WhatsAppCampaignsView } from './components/WhatsAppCampaignsView';
import { AiPitchGeneratorView } from './components/AiPitchGeneratorView';
import { AnalyticsDashboardView } from './components/AnalyticsDashboardView';
import { WhatsAppModal } from './components/WhatsAppModal';
import { LeadDetailModal } from './components/LeadDetailModal';
import { NewLeadModal } from './components/NewLeadModal';
import { StorageService } from './services/storage';
import {
  Lead,
  AdLibraryItem,
  MessageTemplate,
  WhatsAppConnection,
  Campaign,
  LeadStage,
} from './types';
import { RefreshCw } from 'lucide-react';

function ProtectedCRM() {
  // Global CRM State
  const [currentTab, setCurrentTab] = useState<string>('crm');
  const [leads, setLeads] = useState<Lead[]>(() => StorageService.getLeads());
  const [ads, setAds] = useState<AdLibraryItem[]>(() => StorageService.getAdLibrary());
  const [templates, setTemplates] = useState<MessageTemplate[]>(() => StorageService.getTemplates());
  const [campaigns, setCampaigns] = useState<Campaign[]>(() => StorageService.getCampaigns());
  const [whatsAppConfig, setWhatsAppConfig] = useState<WhatsAppConnection>(() =>
    StorageService.getWhatsAppConnection()
  );

  // Modals state
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState(false);
  const [isNewLeadModalOpen, setIsNewLeadModalOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [isLeadDetailOpen, setIsLeadDetailOpen] = useState(false);

  // Toast notice
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Persist state updates to localStorage
  const handleUpdateLeads = (newLeads: Lead[]) => {
    setLeads(newLeads);
    StorageService.saveLeads(newLeads);
  };

  const handleUpdateSingleLead = (updated: Lead) => {
    const updatedList = leads.map((l) => (l.id === updated.id ? updated : l));
    handleUpdateLeads(updatedList);
    setSelectedLead(updated);
    showToast(`Lead ${updated.name} atualizado`);
  };

  const handleUpdateLeadStage = (leadId: string, newStage: LeadStage) => {
    const target = leads.find((l) => l.id === leadId);
    if (!target) return;
    const updated = { ...target, stage: newStage };
    const updatedList = leads.map((l) => (l.id === leadId ? updated : l));
    handleUpdateLeads(updatedList);
    showToast(`${target.name} movido para ${newStage.toUpperCase()}`);
  };

  const handleAddNewLead = (newLead: Lead) => {
    const updatedList = [newLead, ...leads];
    handleUpdateLeads(updatedList);
    showToast(`Novo lead ${newLead.name} adicionado ao CRM!`);
  };

  const handleUpdateWhatsAppConfig = (newConfig: WhatsAppConnection) => {
    setWhatsAppConfig(newConfig);
    StorageService.saveWhatsAppConnection(newConfig);
    showToast(
      newConfig.status === 'connected'
        ? '✓ WhatsApp conectado com sucesso!'
        : 'WhatsApp desconectado'
    );
  };

  const handleUpdateTemplates = (newTemplates: MessageTemplate[]) => {
    setTemplates(newTemplates);
    StorageService.saveTemplates(newTemplates);
    showToast('Modelos de mensagem atualizados');
  };

  const handleUpdateCampaigns = (newCampaigns: Campaign[]) => {
    setCampaigns(newCampaigns);
    StorageService.saveCampaigns(newCampaigns);
  };

  // Import advertiser from Meta Ad Library directly as a qualified lead
  const handleImportAdAsLead = (ad: AdLibraryItem) => {
    const newLead: Lead = {
      id: `lead-ad-${Date.now()}`,
      name: ad.brandName,
      company: ad.pageName || ad.brandName,
      instagram: ad.instagramHandle || '',
      phone: ad.phone || '',
      email: ad.email || '',
      niche: ad.targetNiche,
      stage: 'new',
      source: 'ad_library',
      leadScore: ad.daysActive > 30 ? 94 : ad.daysActive > 0 ? 85 : 75,
      estimatedValue: 4500,
      createdAt: new Date().toISOString(),
      notes: `${ad.daysActive > 0 ? `Anúncio ativo há ${ad.daysActive} dias. ` : ''}Oferta: "${ad.headline}".${
        ad.weaknesses[0] ? ` Oportunidade: ${ad.weaknesses[0]}` : ''
      }`,
      tags: [
        'Ad Library',
        ...(ad.daysActive > 0 ? [`${ad.daysActive}d Ativo`] : []),
        ...(ad.sourceProvider ? [ad.sourceProvider === 'apify' ? 'Apify' : 'Meta API'] : []),
        ad.targetNiche,
      ],
      adData: {
        url: ad.adUrl,
        headline: ad.headline,
        creativeFormat:
          ad.mediaType === 'video'
            ? 'Vídeo Reel'
            : ad.mediaType === 'carousel'
              ? 'Carrossel'
              : 'Imagem Única',
        daysActive: ad.daysActive || undefined,
        hookAngle: ad.hookAngle,
        offerSummary: ad.copy,
        weaknessesAndGaps: ad.weaknesses,
        recommendedPitch: ad.suggestedPitch,
        estimatedSpend: ad.estimatedSpend || undefined,
      },
      instagramData: ad.instagramHandle
        ? {
            handle: ad.instagramHandle,
            bio: ad.pageCategory || undefined,
          }
        : undefined,
      messagesHistory: [],
    };

    handleAddNewLead(newLead);
    setSelectedLead(newLead);
    setIsLeadDetailOpen(true);
    showToast(`✓ Anunciante ${ad.brandName} importado com inteligência de anúncio!`);
  };

  // Bulk import from Instagram Scraper or CSV
  const handleBulkImportLeads = (newLeadsList: Partial<Lead>[]) => {
    const formatted: Lead[] = newLeadsList.map((item, idx) => ({
      id: `lead-bulk-${Date.now()}-${idx}`,
      name: item.name || 'Lead Importado',
      company: item.company || item.name || 'Empresa',
      instagram: item.instagram || '',
      phone: item.phone || '',
      email: item.email || '',
      niche: item.niche || 'Geral',
      stage: item.stage || 'new',
      source: item.source || 'instagram_scrape',
      leadScore: item.leadScore || 70,
      estimatedValue: item.estimatedValue || 3500,
      createdAt: new Date().toISOString(),
      notes: item.notes || 'Importação de seguidores.',
      tags: item.tags || ['Instagram'],
      instagramData: item.instagramData,
      messagesHistory: [],
    }));

    handleUpdateLeads([...formatted, ...leads]);
    showToast(`✓ ${formatted.length} novos contatos importados para o funil!`);
  };

  const handleSelectLeadByInstagram = (handle: string) => {
    const found = leads.find((l) => l.instagram.toLowerCase() === handle.toLowerCase());
    if (found) {
      setSelectedLead(found);
      setIsLeadDetailOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500/30 selection:text-emerald-300">
      {/* Toast Notice */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 py-2.5 px-4 rounded-xl bg-emerald-600 text-white font-medium text-xs shadow-2xl shadow-emerald-950/80 animate-in slide-in-from-bottom duration-200 flex items-center gap-2"
        >
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Header */}
      <Header
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        whatsAppConfig={whatsAppConfig}
        onOpenWhatsAppModal={() => setIsWhatsAppModalOpen(true)}
        onOpenNewLeadModal={() => setIsNewLeadModalOpen(true)}
        leads={leads}
      />

      {/* Main App Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {currentTab === 'users' && <UsersView />}
        {currentTab === 'crm' && (
          <KanbanBoard
            leads={leads}
            onSelectLead={(lead) => {
              setSelectedLead(lead);
              setIsLeadDetailOpen(true);
            }}
            onUpdateLeadStage={handleUpdateLeadStage}
            onOpenNewLeadModal={() => setIsNewLeadModalOpen(true)}
          />
        )}

        {currentTab === 'ad_library' && (
          <AdLibraryView
            ads={ads}
            leads={leads}
            onImportAdAsLead={handleImportAdAsLead}
            onSelectLeadByInstagram={handleSelectLeadByInstagram}
          />
        )}

        {currentTab === 'instagram_importer' && (
          <InstagramImporterView onImportLeads={handleBulkImportLeads} />
        )}

        {currentTab === 'whatsapp_campaigns' && (
          <WhatsAppCampaignsView
            leads={leads}
            templates={templates}
            campaigns={campaigns}
            whatsAppConfig={whatsAppConfig}
            onUpdateCampaigns={handleUpdateCampaigns}
            onUpdateTemplates={handleUpdateTemplates}
            onUpdateLead={handleUpdateSingleLead}
            onOpenWhatsAppModal={() => setIsWhatsAppModalOpen(true)}
          />
        )}

        {currentTab === 'ai_pitch' && (
          <AiPitchGeneratorView
            onSaveAsTemplate={(newTmpl) => handleUpdateTemplates([...templates, newTmpl])}
          />
        )}

        {currentTab === 'analytics' && <AnalyticsDashboardView leads={leads} />}
      </main>

      {/* WhatsApp Modal */}
      <WhatsAppModal
        isOpen={isWhatsAppModalOpen}
        onClose={() => setIsWhatsAppModalOpen(false)}
        config={whatsAppConfig}
        onUpdateConfig={handleUpdateWhatsAppConfig}
      />

      {/* Lead Detail & WhatsApp Composer Modal */}
      <LeadDetailModal
        lead={selectedLead}
        isOpen={isLeadDetailOpen}
        onClose={() => {
          setIsLeadDetailOpen(false);
          setSelectedLead(null);
        }}
        onUpdateLead={handleUpdateSingleLead}
        templates={templates}
        whatsAppConfig={whatsAppConfig}
      />

      {/* Manual New Lead Modal */}
      <NewLeadModal
        isOpen={isNewLeadModalOpen}
        onClose={() => setIsNewLeadModalOpen(false)}
        onAddLead={handleAddNewLead}
      />
    </div>
  );
}

function AppContent() {
  const { user, isLoading, authError, retryProfile, logout } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center space-y-3">
        <RefreshCw className="w-8 h-8 text-emerald-400 animate-spin" />
        <p className="text-xs text-slate-400 font-medium">Carregando sessão segura...</p>
      </div>
    );
  }

  // Not authenticated: render public AuthPage
  if (!user) {
    return <AuthPage />;
  }

  if (authError) return <div className="min-h-dvh bg-slate-950 text-slate-100 grid place-items-center p-4"><section className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-4"><h1 className="text-xl font-bold">Não foi possível carregar sua conta</h1><p role="alert" className="text-sm text-slate-300">{authError}</p><div className="flex flex-wrap gap-3"><button onClick={retryProfile} className="rounded-lg bg-emerald-600 px-4 py-3">Tentar novamente</button><button onClick={logout} className="rounded-lg border border-slate-600 px-4 py-3">Sair da conta</button></div></section></div>;

  // Authenticated: render protected CRM + password recovery modal if triggered
  return (
    <>
      <UpdatePasswordModal />
      <ProtectedCRM />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
