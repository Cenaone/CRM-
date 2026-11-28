import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../services/supabase';

export interface AuthProfile {
  id: string;
  email: string;
  fullName?: string;
  companyName?: string;
  role: 'user' | 'admin' | 'master';
}
interface AuthContextType {
  user: User | null;
  profile: AuthProfile | null;
  session: Session | null;
  isLoading: boolean;
  isConfigured: boolean;
  isRecoveryMode: boolean;
  authError: string | null;
  retryProfile: () => Promise<void>;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  resetPasswordForEmail: (email: string) => Promise<{ success: boolean; message: string }>;
  updateUserPassword: (password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  clearRecoveryMode: () => void;
}
const AuthContext = createContext<AuthContextType | undefined>(undefined);
const configurationError = 'O acesso está indisponível. A conexão segura com o banco precisa ser configurada.';
const connectionError = 'Não foi possível conectar ao serviço de contas. Tente novamente em instantes.';
export function authMessage(error: { status?: number; code?: string; message?: string }, signup = false) {
  if (error.code === 'invalid_api_key' || /invalid api key|no api key/i.test(error.message || '')) return 'A conexão com o banco está com uma chave pública inválida. Contate o administrador.';
  if (!error.status || error.status >= 500) return connectionError;
  if (error.status === 429) return 'Muitas tentativas. Aguarde um pouco e tente novamente.';
  if (error.code === 'email_not_confirmed') return 'Confirme seu e-mail antes de entrar. Verifique também a caixa de spam.';
  return signup ? 'Não foi possível concluir o cadastro. Confira os dados ou recupere o acesso caso já tenha uma conta.' : 'E-mail ou senha incorretos. Confira os dados.';
}
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const revision = useRef(0);
  const loadedAccount = useRef<string | null>(null);
  const configured = isSupabaseConfigured();

  const applySession = async (next: Session | null, force = false) => {
    const current = ++revision.current;
    setSession(next);
    setUser(next?.user ?? null);
    if (!force && next?.user.id === loadedAccount.current) { setIsLoading(false); return; }
    loadedAccount.current = null;
    setProfile(null);
    setAuthError(null);
    if (!next?.user || !supabase) { setIsLoading(false); return; }
    setIsLoading(true);
    try {
      const { data, error } = await supabase.from('profiles')
        .select('id,email,full_name,company_name,role').eq('id', next.user.id).abortSignal(AbortSignal.timeout(12000)).single();
      if (current !== revision.current) return;
      if (error || !data) throw new Error('profile unavailable');
      if (!['user', 'admin', 'master'].includes(data.role)) throw new Error('invalid role');
      loadedAccount.current = data.id;
      setProfile({ id: data.id, email: data.email, fullName: data.full_name,
        companyName: data.company_name, role: data.role });
    } catch {
      if (current === revision.current) setAuthError('Sua conta existe, mas não foi possível carregar o perfil. Tente novamente ou contate o administrador.');
    } finally {
      if (current === revision.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    // Remove historical simulated sessions; accounts are always stored in Supabase Auth.
    localStorage.removeItem('adlead_crm_demo_user_session');
    if (!supabase) { setIsLoading(false); return; }
    const client = supabase;
    const { data: { subscription } } = client.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') setIsRecoveryMode(true);
      // Never await another Supabase request inside the auth callback lock.
      queueMicrotask(() => { if (active) void applySession(next); });
    });
    client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) { setAuthError(connectionError); setIsLoading(false); return; }
      void applySession(data.session);
    }).catch(() => { if (active) { setAuthError(connectionError); setIsLoading(false); } });
    return () => { active = false; revision.current++; subscription.unsubscribe(); };
  }, [configured]);

  const login = async (email: string, password: string) => {
    if (!supabase) return { success: false, error: configurationError };
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) return { success: false, error: authMessage(error) };
      if (!data.session) return { success: false, error: connectionError };
      await applySession(data.session);
      return { success: true };
    } catch { return { success: false, error: connectionError }; }
  };
  const signUp = async (email: string, password: string, fullName?: string) => {
    if (!supabase) return { success: false, error: configurationError };
    if (!fullName?.trim()) return { success: false, error: 'Informe seu nome completo.' };
    if (password.length < 8) return { success: false, error: 'A senha deve conter pelo menos 8 caracteres.' };
    try {
      const { data, error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password,
        options: { data: { full_name: fullName.trim() }, emailRedirectTo: `${window.location.origin}/` } });
      if (error) return { success: false, error: authMessage(error, true) };
      if (data.session) { await applySession(data.session); return { success: true }; }
      return { success: true, message: 'Solicitação recebida. Verifique seu e-mail para confirmar o cadastro. Se já possui conta, entre ou recupere sua senha.' };
    } catch { return { success: false, error: connectionError }; }
  };
  const resetPasswordForEmail = async (email: string) => {
    if (!supabase) return { success: false, message: configurationError };
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: `${window.location.origin}/#type=recovery` });
      if (error) return { success: false, message: authMessage(error, true) };
      return { success: true, message: 'Se o e-mail estiver cadastrado, você receberá instruções para recuperar o acesso.' };
    } catch { return { success: false, message: connectionError }; }
  };
  const updateUserPassword = async (password: string) => {
    if (!supabase) return { success: false, error: configurationError };
    if (password.length < 8) return { success: false, error: 'A senha deve conter pelo menos 8 caracteres.' };
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { success: false, error: authMessage(error) };
    setIsRecoveryMode(false); window.location.hash = ''; return { success: true };
  };
  const logout = async () => {
    if (supabase) await supabase.auth.signOut();
    await applySession(null); setIsRecoveryMode(false); window.location.hash = '';
  };
  return <AuthContext.Provider value={{ user, profile, session, isLoading, isConfigured: configured,
    isRecoveryMode, authError, retryProfile: () => applySession(session, true), login, signUp,
    resetPasswordForEmail, updateUserPassword, logout,
    clearRecoveryMode: () => { setIsRecoveryMode(false); window.location.hash = ''; } }}>{children}</AuthContext.Provider>;
};
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
