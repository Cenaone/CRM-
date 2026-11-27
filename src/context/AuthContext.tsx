import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured, sanitizeRedirectPath } from '../services/supabase';

export interface AuthProfile {
  id: string;
  email: string;
  fullName?: string;
  companyName?: string;
  role?: string;
}

interface AuthContextType {
  user: User | null;
  profile: AuthProfile | null;
  session: Session | null;
  isLoading: boolean;
  isConfigured: boolean;
  isRecoveryMode: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  signUp: (email: string, password: string, fullName?: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  resetPasswordForEmail: (email: string) => Promise<{ success: boolean; message: string }>;
  updateUserPassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  clearRecoveryMode: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const LOCAL_STORAGE_DEMO_USER_KEY = 'adlead_crm_demo_user_session';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const configured = isSupabaseConfigured();

  // Load session on startup and check for recovery tokens
  useEffect(() => {
    let isMounted = true;

    const initAuth = async () => {
      try {
        // Check URL for recovery or auth callback tokens
        const hash = window.location.hash;
        if (hash && (hash.includes('type=recovery') || hash.includes('access_token'))) {
          setIsRecoveryMode(true);
        }

        if (configured && supabase) {
          // Get active Supabase session
          const { data: { session: currentSession }, error } = await supabase.auth.getSession();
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
          const { data: { subscription } } = supabase.auth.onAuthStateChange(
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

          return () => {
            subscription.unsubscribe();
          };
        } else {
          // Fallback demo session when Supabase keys not provided in local dev
          const savedDemo = localStorage.getItem(LOCAL_STORAGE_DEMO_USER_KEY);
          if (savedDemo && isMounted) {
            try {
              const parsed = JSON.parse(savedDemo);
              setUser({
                id: parsed.id || 'demo-user-123',
                email: parsed.email || 'operador@adleadcrm.com.br',
                app_metadata: {},
                user_metadata: { full_name: parsed.fullName },
                aud: 'authenticated',
                created_at: new Date().toISOString(),
              } as User);
              setProfile({
                id: parsed.id || 'demo-user-123',
                email: parsed.email || 'operador@adleadcrm.com.br',
                fullName: parsed.fullName || 'Operador Comercial',
                role: 'admin',
              });
            } catch (e) {
              localStorage.removeItem(LOCAL_STORAGE_DEMO_USER_KEY);
            }
          }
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
    };
  }, [configured]);

  // Login handler
  const login = async (email: string, password: string) => {
    setIsLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();

      if (configured && supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) {
          // Mitigate user enumeration: Use friendly, safe error message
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
      } else {
        // Fallback demo authentication
        if (!cleanEmail || !password || password.length < 6) {
          return { success: false, error: 'A senha deve conter no mínimo 6 caracteres.' };
        }
        const demoUser: AuthProfile = {
          id: `usr-demo-${Date.now()}`,
          email: cleanEmail,
          fullName: cleanEmail.split('@')[0],
          role: 'user',
        };
        localStorage.setItem(LOCAL_STORAGE_DEMO_USER_KEY, JSON.stringify(demoUser));
        setUser({
          id: demoUser.id,
          email: demoUser.email,
          app_metadata: {},
          user_metadata: { full_name: demoUser.fullName },
          aud: 'authenticated',
          created_at: new Date().toISOString(),
        } as User);
        setProfile(demoUser);
        return { success: true };
      }

      return { success: false, error: 'Não foi possível concluir o login.' };
    } catch (e: any) {
      return { success: false, error: e.message || 'Erro inesperado durante a autenticação.' };
    } finally {
      setIsLoading(false);
    }
  };

  // Sign Up handler
  const signUp = async (email: string, password: string, fullName?: string) => {
    setIsLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();

      if (password.length < 8) {
        return { success: false, error: 'A senha deve conter pelo menos 8 caracteres.' };
      }

      if (configured && supabase) {
        const { data, error } = await supabase.auth.signUp({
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
          return {
            success: false,
            error: 'Não foi possível criar a conta. Verifique as informações fornecidas.',
          };
        }

        if (data.user && !data.session) {
          // Email confirmation required
          return {
            success: true,
            message: 'Conta criada! Enviamos um e-mail de confirmação. Por favor verifique sua caixa de entrada.',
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
      } else {
        const demoUser: AuthProfile = {
          id: `usr-demo-${Date.now()}`,
          email: cleanEmail,
          fullName: fullName || cleanEmail.split('@')[0],
          role: 'user',
        };
        localStorage.setItem(LOCAL_STORAGE_DEMO_USER_KEY, JSON.stringify(demoUser));
        setUser({
          id: demoUser.id,
          email: demoUser.email,
          app_metadata: {},
          user_metadata: { full_name: demoUser.fullName },
          aud: 'authenticated',
          created_at: new Date().toISOString(),
        } as User);
        setProfile(demoUser);
        return { success: true };
      }

      return { success: false, error: 'Erro ao processar o cadastro.' };
    } catch (e: any) {
      return { success: false, error: e.message || 'Erro durante o cadastro.' };
    } finally {
      setIsLoading(false);
    }
  };

  // Safe Password Reset (No user enumeration)
  const resetPasswordForEmail = async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    const genericSuccessMessage =
      'Se o e-mail informado estiver cadastrado em nosso sistema, enviaremos as instruções para redefinição de senha em instantes.';

    if (configured && supabase) {
      try {
        await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo: `${window.location.origin}/#type=recovery`,
        });
      } catch (err) {
        // Do not expose errors that would reveal user existence
      }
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

    if (configured && supabase) {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        return { success: false, error: error.message || 'Erro ao redefinir senha.' };
      }
    }
    setIsRecoveryMode(false);
    window.location.hash = '';
    return { success: true };
  };

  // Logout handler
  const logout = async () => {
    setIsLoading(true);
    try {
      if (configured && supabase) {
        await supabase.auth.signOut();
      }
      localStorage.removeItem(LOCAL_STORAGE_DEMO_USER_KEY);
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
        isConfigured: configured,
        isRecoveryMode,
        login,
        signUp,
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
