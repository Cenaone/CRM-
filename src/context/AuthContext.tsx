import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { ensureSupabaseClient, isSupabaseConfigured } from '../services/supabase';

export interface AuthProfile {
  id: string;
  email: string;
  fullName?: string;
  companyName?: string;
  role?: string;
}

export interface LoginResult {
  success: boolean;
  error?: string;
  needsEmailConfirmation?: boolean;
}

interface AuthContextType {
  user: User | null;
  profile: AuthProfile | null;
  session: Session | null;
  isLoading: boolean;
  isConfigured: boolean;
  isRecoveryMode: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  resendConfirmationEmail: (email: string) => Promise<{ success: boolean; message: string }>;
  resetPasswordForEmail: (email: string) => Promise<{ success: boolean; message: string }>;
  updateUserPassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  clearRecoveryMode: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isConfigured, setIsConfigured] = useState(() => isSupabaseConfigured());
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);

  // Load session on startup and check for recovery tokens
  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    // Clean up any legacy local demo session key if present
    try {
      localStorage.removeItem('adlead_crm_demo_user_session');
    } catch {
      // Ignore storage access errors
    }

    const initAuth = async () => {
      try {
        // Check URL for recovery tokens
        const hash = window.location.hash;
        if (hash && hash.includes('type=recovery')) {
          setIsRecoveryMode(true);
        }

        const client = await ensureSupabaseClient();
        if (!isMounted) return;

        setIsConfigured(Boolean(client));

        if (client) {
          // Get active Supabase session
          const { data: { session: currentSession }, error } = await client.auth.getSession();
          if (error) {
            console.warn('Error fetching Supabase session:', error.message);
          }

          if (isMounted) {
            if (currentSession?.user) {
              setSession(currentSession);
              setUser(currentSession.user);
              setProfile({
                id: currentSession.user.id,
                email: currentSession.user.email || '',
                fullName: currentSession.user.user_metadata?.full_name || currentSession.user.email?.split('@')[0],
                role: 'user',
              });
            } else {
              setSession(null);
              setUser(null);
              setProfile(null);
            }
          }

          // Listen for Supabase auth state changes
          const { data: { subscription } } = client.auth.onAuthStateChange(
            async (event, newSession) => {
              if (!isMounted) return;

              if (event === 'PASSWORD_RECOVERY') {
                setIsRecoveryMode(true);
              }

              if (newSession?.user) {
                setSession(newSession);
                setUser(newSession.user);
                setProfile({
                  id: newSession.user.id,
                  email: newSession.user.email || '',
                  fullName: newSession.user.user_metadata?.full_name || newSession.user.email?.split('@')[0],
                  role: 'user',
                });
              } else {
                setSession(null);
                setUser(null);
                setProfile(null);
              }
            }
          );

          unsubscribe = () => subscription.unsubscribe();
        } else if (isMounted) {
          setSession(null);
          setUser(null);
          setProfile(null);
        }
      } catch (err) {
        console.warn('Auth initialization exception:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    initAuth();

    return () => {
      isMounted = false;
      if (unsubscribe) unsubscribe();
    };
  }, []);

  // Login handler (Supabase Auth only — does NOT toggle global isLoading so AuthPage stays mounted)
  const login = async (email: string, password: string): Promise<LoginResult> => {
    try {
      const cleanEmail = email.trim().toLowerCase();
      const client = await ensureSupabaseClient();
      setIsConfigured(Boolean(client));

      if (!client) {
        return {
          success: false,
          error: 'Autenticação indisponível: configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (ou NEXT_PUBLIC_SUPABASE_*) nas variáveis de ambiente.',
        };
      }

      const { data, error } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        const msgLower = (error.message || '').toLowerCase();
        const codeLower = ((error as any).code || '').toLowerCase();

        if (codeLower === 'email_not_confirmed' || msgLower.includes('email not confirmed')) {
          return {
            success: false,
            needsEmailConfirmation: true,
            error: 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada (e pasta de spam) ou clique abaixo para reenviar o link de confirmação.',
          };
        }

        if (msgLower.includes('failed to fetch') || msgLower.includes('load failed') || msgLower.includes('network')) {
          return {
            success: false,
            error: 'Não foi possível conectar ao servidor do Supabase. Verifique se a URL do projeto está correta e tente novamente.',
          };
        }

        // Mitigate user enumeration for invalid credentials
        return {
          success: false,
          error: 'E-mail ou senha incorretos. Por favor, confira os dados.',
        };
      }

      if (data.user && data.session) {
        setUser(data.user);
        setSession(data.session);
        setProfile({
          id: data.user.id,
          email: data.user.email || '',
          fullName: data.user.user_metadata?.full_name || data.user.email?.split('@')[0],
          role: 'user',
        });
        return { success: true };
      }

      return { success: false, error: 'Não foi possível concluir o login.' };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Erro inesperado durante a autenticação.' };
    }
  };

  // Sign Up handler (Supabase Auth only — does NOT toggle global isLoading so AuthPage stays mounted)
  const signUp = async (email: string, password: string, fullName?: string) => {
    try {
      const cleanEmail = email.trim().toLowerCase();

      if (password.length < 8) {
        return { success: false, error: 'A senha deve conter pelo menos 8 caracteres.' };
      }

      const client = await ensureSupabaseClient();
      setIsConfigured(Boolean(client));

      if (!client) {
        return {
          success: false,
          error: 'Cadastro indisponível: configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (ou NEXT_PUBLIC_SUPABASE_*) nas variáveis de ambiente.',
        };
      }

      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: fullName || cleanEmail.split('@')[0],
          },
          emailRedirectTo: `${window.location.origin}/`,
        },
      });

      if (error) {
        const msgLower = (error.message || '').toLowerCase();
        if (msgLower.includes('rate limit') || msgLower.includes('too many requests')) {
          return {
            success: false,
            error: 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.',
          };
        }
        return {
          success: false,
          error: 'Não foi possível criar a conta. Verifique as informações fornecidas.',
        };
      }

      if (data.user && !data.session) {
        // Email confirmation required
        return {
          success: true,
          message: 'Conta criada! Enviamos um e-mail de confirmação. Confirme o link enviado antes de fazer login.',
        };
      }

      if (data.user && data.session) {
        setUser(data.user);
        setSession(data.session);
        setProfile({
          id: data.user.id,
          email: data.user.email || '',
          fullName: fullName || data.user.email?.split('@')[0],
          role: 'user',
        });
        return { success: true };
      }

      return { success: false, error: 'Erro ao processar o cadastro.' };
    } catch (e: any) {
      return { success: false, error: e?.message || 'Erro durante o cadastro.' };
    }
  };

  // Resend confirmation email
  const resendConfirmationEmail = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const client = await ensureSupabaseClient();

    if (!client) {
      return {
        success: false,
        message: 'Serviço de autenticação indisponível: configure o Supabase no ambiente.',
      };
    }

    try {
      const { error } = await client.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: `${window.location.origin}/`,
        },
      });
      if (error) {
        return {
          success: false,
          message: 'Não foi possível reenviar agora. Aguarde alguns instantes ou confirme o usuário no painel do Supabase.',
        };
      }
      return {
        success: true,
        message: 'Novo link de confirmação enviado! Verifique sua caixa de entrada e spam.',
      };
    } catch {
      return {
        success: false,
        message: 'Erro ao solicitar reenvio do link de confirmação.',
      };
    }
  };

  // Safe Password Reset (No user enumeration)
  const resetPasswordForEmail = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const genericSuccessMessage =
      'Se o e-mail informado estiver cadastrado em nosso sistema, enviaremos as instruções para redefinição de senha em instantes.';

    const client = await ensureSupabaseClient();
    if (!client) {
      return {
        success: false,
        message: 'Serviço de recuperação indisponível: configure o Supabase no ambiente.',
      };
    }

    try {
      await client.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/#type=recovery`,
      });
    } catch {
      // Do not expose errors that would reveal user existence
    }

    return {
      success: true,
      message: genericSuccessMessage,
    };
  };

  // Update password during recovery
  const updateUserPassword = async (newPassword: string) => {
    if (newPassword.length < 8) {
      return { success: false, error: 'A nova senha deve ter no mínimo 8 caracteres.' };
    }

    const client = await ensureSupabaseClient();
    if (!client) {
      return {
        success: false,
        error: 'Serviço de autenticação indisponível: configure o Supabase no ambiente.',
      };
    }

    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) {
      return { success: false, error: error.message || 'Erro ao redefinir senha.' };
    }

    setIsRecoveryMode(false);
    window.location.hash = '';
    return { success: true };
  };

  // Logout handler
  const logout = async () => {
    setIsLoading(true);
    try {
      const client = await ensureSupabaseClient();
      if (client) {
        await client.auth.signOut();
      }
      setUser(null);
      setSession(null);
      setProfile(null);
      setIsRecoveryMode(false);
      window.location.hash = '';
    } catch (e) {
      console.warn('Logout error:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const clearRecoveryMode = () => {
    setIsRecoveryMode(false);
    window.location.hash = '';
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        session,
        isLoading,
        isConfigured,
        isRecoveryMode,
        login,
        signUp,
        resendConfirmationEmail,
        resetPasswordForEmail,
        updateUserPassword,
        logout,
        clearRecoveryMode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
