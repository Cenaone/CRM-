import React, { useState, useEffect, useCallback } from 'react';
import {
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Power,
  Sliders,
  AlertTriangle,
  QrCode,
  X,
  Clock,
  Send,
  Zap,
  Server,
  AlertCircle,
  Copy,
  Check,
} from 'lucide-react';
import { WhatsAppConnection } from '../types';
import { ApiService } from '../services/api';

interface WhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: WhatsAppConnection;
  onUpdateConfig: (newConfig: WhatsAppConnection) => void;
}

export const WhatsAppModal: React.FC<WhatsAppModalProps> = ({
  isOpen,
  onClose,
  config,
  onUpdateConfig,
}) => {
  const [activeTab, setActiveTab] = useState<'qr_code' | 'settings'>('qr_code');
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [isGeneratingQr, setIsGeneratingQr] = useState(false);
  const [gatewayConfigured, setGatewayConfigured] = useState<boolean | null>(null);
  const [gatewayProvider, setGatewayProvider] = useState<'evolution' | 'zapi' | 'none'>('none');
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string>('');
  const [pairingCode, setPairingCode] = useState<string>('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [statusInfo, setStatusInfo] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [phoneNumberInput, setPhoneNumberInput] = useState(config.phoneNumber || '');
  const [minDelay, setMinDelay] = useState(config.minDelaySeconds || 15);
  const [maxDelay, setMaxDelay] = useState(config.maxDelaySeconds || 40);
  const [dailyLimit, setDailyLimit] = useState(config.dailyLimit || 60);
  const [antiBan, setAntiBan] = useState(config.antiBanSafeMode ?? true);

  const syncRealStatus = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsLoadingStatus(true);
        setStatusError(null);
      }
      try {
        const res = await ApiService.getWhatsAppStatus();
        setGatewayConfigured(res.configured);
        setGatewayProvider(res.provider);

        if (res.configured && res.status === 'connected') {
          setQrCodeDataUrl('');
          setPairingCode('');
          setStatusInfo(
            `Conectado via ${res.provider === 'evolution' ? 'Evolution API' : 'Z-API'}${
              res.instanceName ? ` (${res.instanceName})` : ''
            }.`
          );
          onUpdateConfig({
            ...config,
            status: 'connected',
            phoneNumber: res.phoneNumber || phoneNumberInput || config.phoneNumber,
            deviceModel:
              res.provider === 'evolution' ? 'Evolution API (WhatsApp Real)' : 'Z-API (WhatsApp Real)',
            connectedAt: config.connectedAt || new Date().toISOString(),
          });
        } else if (res.configured && res.status === 'disconnected' && config.status === 'connected') {
          onUpdateConfig({
            ...config,
            status: 'disconnected',
            connectedAt: null,
          });
        }
      } catch (err: any) {
        if (!silent) {
          setStatusError(err?.message || 'Não foi possível verificar o status do gateway WhatsApp.');
        }
      } finally {
        if (!silent) setIsLoadingStatus(false);
      }
    },
    [config, onUpdateConfig, phoneNumberInput]
  );

  // Check real WhatsApp gateway status whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    void syncRealStatus(false);
  }, [isOpen]);

  // Poll status every 4s while a real QR Code is displayed waiting for scan
  useEffect(() => {
    if (!isOpen || !qrCodeDataUrl || config.status === 'connected') return;
    const timer = window.setInterval(() => {
      void syncRealStatus(true);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isOpen, qrCodeDataUrl, config.status, syncRealStatus]);

  if (!isOpen) return null;

  const handleGenerateRealQr = async () => {
    setIsGeneratingQr(true);
    setStatusError(null);
    setStatusInfo(null);
    try {
      const res = await ApiService.generateWhatsAppQr();
      setGatewayConfigured(true);
      setGatewayProvider(res.provider);

      if (res.status === 'connected') {
        setQrCodeDataUrl('');
        setPairingCode('');
        setStatusInfo('Seu WhatsApp já está conectado e pronto para envios reais!');
        onUpdateConfig({
          ...config,
          status: 'connected',
          phoneNumber: res.phoneNumber || phoneNumberInput || config.phoneNumber,
          deviceModel:
            res.provider === 'evolution' ? 'Evolution API (WhatsApp Real)' : 'Z-API (WhatsApp Real)',
          connectedAt: new Date().toISOString(),
        });
      } else if (res.qrCodeDataUrl) {
        setQrCodeDataUrl(res.qrCodeDataUrl);
        setPairingCode(res.pairingCode || '');
        setStatusInfo('QR Code real gerado! Escaneie com o WhatsApp do seu celular.');
      } else {
        setStatusError(
          res.message || 'O gateway respondeu sem imagem de QR Code. Clique em atualizar novamente.'
        );
      }
    } catch (err: any) {
      setStatusError(err?.message || 'Erro ao gerar QR Code real.');
    } finally {
      setIsGeneratingQr(false);
    }
  };

  const handleDisconnect = async () => {
    setStatusError(null);
    if (gatewayConfigured) {
      try {
        await ApiService.logoutWhatsApp();
      } catch (err: any) {
        setStatusError(err?.message || 'Não foi possível encerrar a sessão no gateway.');
      }
    }
    setQrCodeDataUrl('');
    setPairingCode('');
    onUpdateConfig({
      ...config,
      status: 'disconnected',
      connectedAt: null,
    });
  };

  const handleSaveSettings = () => {
    onUpdateConfig({
      ...config,
      phoneNumber: phoneNumberInput.trim(),
      minDelaySeconds: minDelay,
      maxDelaySeconds: maxDelay,
      dailyLimit,
      antiBanSafeMode: antiBan,
    });
    onClose();
  };

  const handleCopyPairingCode = () => {
    if (!pairingCode) return;
    navigator.clipboard.writeText(pairingCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100 flex items-center gap-2">
                Conexão WhatsApp
                {config.status === 'connected' ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Online &amp; Ativo
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                    Desconectado
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-400">
                Pareamento real via Evolution API / Z-API para disparos automáticos
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex border-b border-slate-800 bg-slate-950/40 px-6 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('qr_code')}
            className={`py-3 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'qr_code'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <QrCode className="w-4 h-4" />
            Pareamento com QR Code Real
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`py-3 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'settings'
                ? 'border-emerald-500 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-4 h-4" />
            Configurações &amp; Anti-Bloqueio
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {activeTab === 'qr_code' && (
            <div className="space-y-5">
              {statusError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/25 rounded-xl text-xs text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{statusError}</span>
                </div>
              )}

              {statusInfo && (
                <div className="p-3 bg-emerald-950/40 border border-emerald-800/60 rounded-xl text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{statusInfo}</span>
                </div>
              )}

              {/* Active Connected Banner */}
              {config.status === 'connected' && (
                <div className="bg-emerald-950/30 border border-emerald-800/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-emerald-200">
                        WhatsApp Conectado{config.phoneNumber ? `: ${config.phoneNumber}` : ''}
                      </div>
                      <div className="text-xs text-emerald-400/80">
                        {config.deviceModel} • Disparos hoje: {config.dailySentCount}/{config.dailyLimit}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" />
                    Desconectar
                  </button>
                </div>
              )}

              {isLoadingStatus ? (
                <div className="py-10 text-center space-y-2 text-xs text-slate-400">
                  <RefreshCw className="w-6 h-6 animate-spin text-emerald-400 mx-auto" />
                  <p>Verificando conexão com o gateway de WhatsApp...</p>
                </div>
              ) : gatewayConfigured === false ? (
                /* Honest Gateway Setup Guide (NO fake SVG QR code!) */
                <div className="bg-slate-950/80 border border-amber-500/30 rounded-2xl p-5 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                      <Server className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-amber-200">
                        Gateway de WhatsApp ainda não configurado na Vercel
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        A Vercel é <em>Serverless</em> (não mantém sessão WebSocket aberta). Para gerar um{' '}
                        <strong className="text-white">QR Code real escaneável</strong> e fazer disparos automáticos, conecte uma instância da{' '}
                        <strong className="text-emerald-300">Evolution API v2</strong> (open-source) ou{' '}
                        <strong className="text-emerald-300">Z-API</strong> nas Environment Variables da Vercel:
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                      <div className="font-bold text-emerald-400">Opção 1: Evolution API (Open-Source)</div>
                      <ul className="font-mono text-slate-300 space-y-1">
                        <li>• EVOLUTION_API_URL</li>
                        <li>• EVOLUTION_API_KEY</li>
                        <li>• EVOLUTION_INSTANCE <span className="text-slate-500">(ex: adleadcrm)</span></li>
                      </ul>
                    </div>

                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-1.5">
                      <div className="font-bold text-blue-400">Opção 2: Z-API (Sem servidor)</div>
                      <ul className="font-mono text-slate-300 space-y-1">
                        <li>• ZAPI_INSTANCE_ID</li>
                        <li>• ZAPI_TOKEN</li>
                        <li>• ZAPI_CLIENT_TOKEN <span className="text-slate-500">(opcional)</span></li>
                      </ul>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-400 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
                    💡 <strong className="text-slate-200">Enquanto isso:</strong> os botões{' '}
                    <strong className="text-emerald-300">"WhatsApp"</strong> no Funil CRM e no Mapa de Empresas já funcionam 100% de graça abrindo a conversa pronta direto no seu WhatsApp Web.
                  </div>
                </div>
              ) : (
                /* Real QR Code Pairing Box (Evolution API / Z-API active!) */
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center bg-slate-950/70 p-5 rounded-2xl border border-slate-800">
                  <div className="relative flex flex-col items-center justify-center p-4 bg-white rounded-2xl shadow-xl border border-slate-700">
                    <div className="relative w-52 h-52 bg-white flex items-center justify-center overflow-hidden rounded-xl">
                      {qrCodeDataUrl ? (
                        <img
                          src={qrCodeDataUrl}
                          alt="QR Code real do WhatsApp"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="text-center p-4 space-y-2 text-slate-500">
                          <QrCode className="w-12 h-12 mx-auto text-slate-300" />
                          <p className="text-[11px] font-medium">
                            Clique em &ldquo;Gerar QR Code Real&rdquo; para parear seu aparelho
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between w-full px-1">
                      <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                        <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                        {gatewayProvider === 'evolution' ? 'Evolution API' : 'Z-API'}
                      </span>
                      <button
                        type="button"
                        onClick={handleGenerateRealQr}
                        disabled={isGeneratingQr}
                        className="text-[11px] text-emerald-700 hover:text-emerald-600 flex items-center gap-1 font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isGeneratingQr ? 'animate-spin' : ''}`} />
                        Atualizar QR
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4 text-left">
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-emerald-400" />
                        Como conectar seu WhatsApp:
                      </h3>
                      <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                        <li>Clique em <strong className="text-white">Gerar QR Code Real</strong></li>
                        <li>Abra o WhatsApp no seu celular</li>
                        <li>Toque em <strong className="text-white">Aparelhos Conectados → Conectar</strong></li>
                        <li>Aponte a câmera para o QR Code ao lado</li>
                      </ol>
                    </div>

                    {pairingCode && (
                      <div className="p-2.5 bg-slate-900 border border-slate-700 rounded-xl flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] text-slate-400">Código de pareamento:</div>
                          <div className="text-sm font-mono font-bold text-emerald-300 tracking-widest">
                            {pairingCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyPairingCode}
                          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                        >
                          {copiedCode ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleGenerateRealQr}
                      disabled={isGeneratingQr}
                      className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/60 transition-all cursor-pointer"
                    >
                      {isGeneratingQr ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          Solicitando QR Code real...
                        </>
                      ) : (
                        <>
                          <QrCode className="w-4 h-4" />
                          Gerar QR Code Real Agora
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-6 animate-in fade-in">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Configurações de Segurança Anti-Bloqueio
                </h3>
                <span className="text-[11px] text-emerald-400 font-medium bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                  Proteção Ativa
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Seu número WhatsApp (para identificação):
                </label>
                <input
                  type="text"
                  value={phoneNumberInput}
                  onChange={(e) => setPhoneNumberInput(e.target.value)}
                  placeholder="+55 22 99999-9999"
                  className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      Intervalo Entre Disparos
                    </span>
                    <span className="text-emerald-400 font-mono font-bold">
                      {minDelay}s - {maxDelay}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min="10"
                    max="60"
                    value={minDelay}
                    onChange={(e) => setMinDelay(parseInt(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                  <p className="text-[11px] text-slate-400">
                    Tempo de espera aleatório simulando envio humano.
                  </p>
                </div>

                <div className="p-4 bg-slate-950/60 border border-slate-800 rounded-2xl space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                      <Send className="w-3.5 h-3.5 text-slate-400" />
                      Limite Diário Recomendado
                    </span>
                    <span className="text-indigo-400 font-mono font-bold">
                      {dailyLimit} mensagens / dia
                    </span>
                  </div>
                  <input
                    type="range"
                    min="20"
                    max="150"
                    step="10"
                    value={dailyLimit}
                    onChange={(e) => setDailyLimit(parseInt(e.target.value))}
                    className="w-full accent-indigo-500 cursor-pointer"
                  />
                  <p className="text-[11px] text-slate-400">
                    Para contas recentes, utilize até 50 disparos/dia.
                  </p>
                </div>
              </div>

              <div className="p-4 bg-slate-950/40 border border-slate-800 rounded-2xl flex items-center justify-between">
                <div className="flex items-start gap-3">
                  <Sliders className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-slate-200">
                      Modo Humanizado com Pausas Periódicas
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Insere automaticamente intervalos de respiro entre lotes
                    </div>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={antiBan}
                    onChange={(e) => setAntiBan(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 bg-slate-950/80">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            {gatewayConfigured
              ? 'Conexão gerenciada via gateway seguro.'
              : 'Configure Evolution API ou Z-API para pareamento por QR Code.'}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleSaveSettings}
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-md shadow-emerald-950/50 cursor-pointer"
            >
              Salvar Alterações
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
