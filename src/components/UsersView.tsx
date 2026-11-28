import React, { useEffect, useState } from 'react';
import { supabase } from '../services/supabase';
import { useAuth } from '../context/AuthContext';
type Account = { id: string; email: string; full_name: string | null; role: string; created_at: string };
export function UsersView() {
  const { profile } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const load = async () => {
    if (!supabase || profile?.role !== 'master') return;
    setLoading(true); setError('');
    try {
      const { data, error } = await supabase.from('profiles').select('id,email,full_name,role,created_at').order('created_at', { ascending: false });
      if (error) throw error;
      setAccounts(data || []);
    } catch { setError('Não foi possível carregar os cadastros. Tente novamente.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [profile?.role]);
  if (profile?.role !== 'master') return null;
  const filtered = accounts.filter(a => `${a.full_name} ${a.email}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="space-y-5"><div className="flex flex-wrap justify-between gap-3"><div><h1 className="text-2xl font-bold">Usuários cadastrados</h1><p className="text-sm text-slate-400 mt-1">Contas salvas no banco. Senhas são gerenciadas pelo serviço de autenticação.</p></div><button onClick={load} disabled={loading} className="rounded-xl border border-slate-700 px-4 py-3 disabled:opacity-50">Atualizar</button></div><label className="block text-sm">Pesquisar por nome ou e-mail<input value={query} onChange={e => setQuery(e.target.value)} type="search" className="block mt-2 w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-base" /></label>{loading ? <p role="status">Carregando cadastros...</p> : error ? <p role="alert" className="text-rose-300">{error}</p> : <><p className="text-sm text-slate-400">{filtered.length} conta(s)</p><div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">{filtered.map(a => <article key={a.id} className="min-w-0 rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-2"><h2 className="font-semibold break-words">{a.full_name || 'Nome não informado'}</h2><p className="text-sm text-slate-300 break-all">{a.email}</p><p className="text-xs text-emerald-300">{a.role === 'master' ? 'Master' : a.role === 'admin' ? 'Administrador' : 'Usuário'}</p><p className="text-xs text-slate-400">Cadastro: {new Date(a.created_at).toLocaleDateString('pt-BR')}</p></article>)}</div>{!filtered.length && <p>Nenhuma conta encontrada.</p>}</>}</section>;
}
