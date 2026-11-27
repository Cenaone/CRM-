import React, { useState } from 'react';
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
} from 'lucide-react';
import { WhatsAppConnection } from '../types';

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
  const [isScanning, setIsScanning] = useState(false);
  const [scanStep, setScanStep] = useState('');
  const [qrCounter, setQrCounter] = useState(1);
  const [phoneNumberInput, setPhoneNumberInput] = useState(config.phoneNumber || '+55 11 99281-4420');
  const [minDelay, setMinDelay] = useState(config.minDelaySeconds || 15);
  const [maxDelay, setMaxDelay] = useState(config.maxDelaySeconds || 40);
  const [dailyLimit, setDailyLimit] = useState(config.dailyLimit || 60);
  const [antiBan, setAntiBan] = useState(config.antiBanSafeMode ?? true);
  const [justConnected, setJustConnected] = useState(false);

  if (!isOpen) return null;

  const handleSimulateScan = () => {
    setIsScanning(true);
    setScanStep('Lendo QR Code com o aplicativo WhatsApp...');

    setTimeout(() => {
      setScanStep('Autenticando chaves e criptografia da sessão...');
    }, 1000);

    setTimeout(() => {
      setScanStep('Conexão autorizada pelo aparelho!');
      setIsScanning(false);
      setJustConnected(true);

      const updated: WhatsAppConnection = {
        ...config,
        status: 'connected',
        phoneNumber: phoneNumberInput,
        deviceModel: 'WhatsApp Web (Chrome / macOS)',
        connectedAt: new Date().toISOString(),
        minDelaySeconds: minDelay,
        maxDelaySeconds: maxDelay,
        dailyLimit,
        antiBanSafeMode: antiBan,
      };

      onUpdateConfig(updated);
    }, 2200);
  };

  const handleDisconnect = () => {
    const updated: WhatsAppConnection = {
      ...config,
      status: 'disconnected',
      connectedAt: null,
    };
    onUpdateConfig(updated);
    setJustConnected(false);
  };

  const handleSaveSettings = () => {
    onUpdateConfig({
      ...config,
      phoneNumber: phoneNumberInput,
      minDelaySeconds: minDelay,
      maxDelaySeconds: maxDelay,
      dailyLimit,
      antiBanSafeMode: antiBan,
    });
    onClose();
  };

  const handleRefreshQr = () => {
    setQrCounter((prev) => prev + 1);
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
                    Aguardando Conexão
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-400">
                Instância segura para envio de mensagens e prospecção direta
              </p>
            </div>
          </div>
          <button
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
            Pareamento com QR Code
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
        <div className="p-6 overflow-y-auto space-y-6">
          {activeTab === 'qr_code' && (
            <div className="space-y-6">
              {/* If already connected, show active badge + option to re-pair */}
              {config.status === 'connected' && (
                <div className="bg-emerald-950/30 border border-emerald-800/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 animate-in fade-in">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-emerald-200">
                        WhatsApp Pareado com Sucesso: {config.phoneNumber}
                      </div>
                      <div className="text-xs text-emerald-400/80">
                        Sessão ativa ({config.deviceModel}) • Disparos hoje: {config.dailySentCount}/{config.dailyLimit}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDisconnect}
                      className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" />
                      Desconectar
                    </button>
                  </div>
                </div>
              )}

              {/* QR Code Container & Pairing Instructions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center bg-slate-950/70 p-5 rounded-2xl border border-slate-800">
                {/* Visual QR Code */}
                <div className="relative flex flex-col items-center justify-center p-4 bg-white rounded-2xl shadow-xl border border-slate-700">
                  <div className="relative w-48 h-48 bg-white flex items-center justify-center overflow-hidden rounded-xl">
                    {/* High Fidelity WhatsApp QR Code SVG Pattern */}
                    <svg
                      key={qrCounter}
                      className="w-full h-full text-slate-900 transition-all"
                      viewBox="0 0 100 100"
                      fill="currentColor"
                    >
                      {/* Corner Markers */}
                      <rect x="8" y="8" width="26" height="26" rx="3" fill="#0f172a" />
                      <rect x="12" y="12" width="18" height="18" fill="white" />
                      <rect x="16" y="16" width="10" height="10" fill="#0f172a" />

                      <rect x="66" y="8" width="26" height="26" rx="3" fill="#0f172a" />
                      <rect x="70" y="12" width="18" height="18" fill="white" />
                      <rect x="74" y="16" width="10" height="10" fill="#0f172a" />

                      <rect x="8" y="66" width="26" height="26" rx="3" fill="#0f172a" />
                      <rect x="12" y="70" width="18" height="18" fill="white" />
                      <rect x="16" y="74" width="10" height="10" fill="#0f172a" />

                      {/* Data dots matrix */}
                      <rect x="40" y="12" width="6" height="12" fill="#0f172a" />
                      <rect x="50" y="16" width="10" height="6" fill="#0f172a" />
                      <rect x="42" y="28" width="16" height="6" fill="#0f172a" />

                      <rect x="64" y="40" width="12" height="10" fill="#0f172a" />
                      <rect x="80" y="44" width="8" height="8" fill="#0f172a" />
                      <rect x="84" y="58" width="8" height="14" fill="#0f172a" />

                      <rect x="12" y="40" width="10" height="8" fill="#0f172a" />
                      <rect x="26" y="46" width="8" height="12" fill="#0f172a" />

                      <rect x="40" y="42" width="20" height="20" rx="3" fill="#0f172a" />
                      <rect x="44" y="46" width="12" height="12" fill="white" />

                      {/* WhatsApp Center Logo */}
                      <circle cx="50" cy="50" r="4.5" fill="#22c55e" />

                      <rect x="40" y="72" width="10" height="18" fill="#0f172a" />
                      <rect x="56" y="68" width="12" height="8" fill="#0f172a" />
                      <rect x="72" y="78" width="16" height="12" fill="#0f172a" />
                      <rect x="54" y="82" width="8" height="8" fill="#0f172a" />
                    </svg>

                    {/* Animated green laser scan line */}
                    {isScanning && <div className="qr-laser-line" />}
                  </div>

                  <div className="mt-3 flex items-center justify-between w-full px-1">
                    <span className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                      <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                      Código QR Ativo
                    </span>
                    <button
                      type="button"
                      onClick={handleRefreshQr}
                      title="Gerar novo código"
                      className="text-[10px] text-slate-500 hover:text-emerald-600 flex items-center gap-1 font-medium cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Atualizar
                    </button>
                  </div>
                </div>

                {/* Instructions & Instant Pairing Button */}
                <div className="space-y-4 text-left">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-emerald-400" />
                      Como conectar seu WhatsApp:
                    </h3>
                    <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                      <li>Abra o WhatsApp no seu smartphone</li>
                      <li>Toque em <strong className="text-white">Aparelhos Conectados</strong></li>
                      <li>Clique em <strong className="text-white">Conectar um aparelho</strong></li>
                      <li>Aponte a câmera para o QR Code ao lado</li>
                    </ol>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      Número do seu WhatsApp (DDD + Número):
                    </label>
                    <input
                      type="text"
                      value={phoneNumberInput}
                      onChange={(e) => setPhoneNumberInput(e.target.value)}
                      placeholder="+55 11 99999-9999"
                      className="w-full px-3 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-xs text-slate-100 focus:outline-none focus:border-emerald-500 font-mono"
                    />
                  </div>

                  {scanStep && (
                    <div className="p-2.5 bg-emerald-950/40 border border-emerald-800/60 rounded-xl text-xs text-emerald-300 flex items-center gap-2 animate-pulse">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>{scanStep}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSimulateScan}
                    disabled={isScanning}
                    className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/60 transition-all cursor-pointer"
                  >
                    {isScanning ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        Conectando com o celular...
                      </>
                    ) : (
                      <>
                        <Smartphone className="w-4 h-4" />
                        Escanear &amp; Conectar WhatsApp Agora
                      </>
                    )}
                  </button>
                </div>
              </div>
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
                    Gera tempo de espera aleatório imitando a digitação humana real.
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
                    Para contas recentes ou aquecimento de chip, utilize até 50 disparos/dia.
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
                      Insere automaticamente intervalos de respiro entre lotes de prospecção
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
            Criptografia ponta a ponta ativa no seu número.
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
