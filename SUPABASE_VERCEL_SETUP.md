# Guia de Configuração: Supabase Auth & Vercel (AdLead CRM)

Este documento descreve a arquitetura de autenticação, migrações de banco de dados com **Row Level Security (RLS)**, mapeamento de variáveis de ambiente e checklist para implantação no **Supabase** e na **Vercel**.

---

## 1. O que foi implementado

1. **Camada de Autenticação Supabase**:
   - Integração com `@supabase/supabase-js`.
   - Gerenciamento de sessão persistente via `AuthContext` com detecção de token e recuperação de senha.
   - Proteção no cliente: Rotas e abas protegidas só são renderizadas se o usuário estiver autenticado.
   - Proteção no servidor: Middleware `requireAuth` em `server.ts` que valida o JWT do Supabase via header `Authorization: Bearer <token>` nas rotas `/api/*`.

2. **Interface de Usuário (Acessível, Responsiva e Segura)**:
   - Tela de Login (`src/components/auth/AuthPage.tsx`) alinhada ao design dark/emerald existente.
   - Campos de e-mail e senha com botão de exibir/ocultar senha com suporte a leitor de tela (`aria-label`).
   - Estados visuais de carregamento e mensagens de erro não reveladoras de enumeração de contas.
   - Modal de Recuperação de Senha (`src/components/auth/ResetPasswordModal.tsx`) com envio de link por e-mail e resposta neutra para mitigar enumeração de usuários.
   - Modal de Nova Senha (`src/components/auth/UpdatePasswordModal.tsx`) ativado automaticamente quando o usuário clica no link de recuperação de e-mail (`#type=recovery`).
   - Botão de logout no Header que revoga a sessão e redireciona para a tela pública de login.

3. **Proteção Contra Open Redirect**:
   - Função utilitária `sanitizeRedirectPath` / `sanitizeRedirect` que valida e normaliza caminhos de redirecionamento, aceitando apenas URLs internas relativas (iniciadas por `/` e rejeitando `//` ou `protocol://`).

4. **Banco de Dados com Row Level Security (RLS)**:
   - Migração versionada em `supabase/migrations/20261028_init_crm_auth_rls.sql`.
   - Políticas RLS estritas de menor privilégio para tabelas `profiles`, `leads`, `whatsapp_connections`, `message_templates` e `campaigns`.
   - Isolamento total de tenant: cada usuário autenticado só pode consultar, inserir, atualizar ou excluir registros cujo `user_id = auth.uid()`.

---

## 2. Variáveis de Ambiente Necessárias

| Nome da Variável | Escopo | Descrição | Onde Configurar |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | **Público (Browser & Servidor)** | URL do projeto Supabase (`https://xyz.supabase.co`) | Vercel (Prod, Preview, Dev) & `.env` |
| `VITE_SUPABASE_ANON_KEY` | **Público (Browser & Servidor)** | Chave anônima pública do Supabase | Vercel (Prod, Preview, Dev) & `.env` |
| `SUPABASE_URL` | **Privado (Servidor apenas)** | URL do projeto usada pelo `server.ts` | Vercel (Server Env Vars) & `.env` |
| `SUPABASE_ANON_KEY` | **Privado (Servidor apenas)** | Chave usada para validação de JWT no Express | Vercel (Server Env Vars) & `.env` |
| `SUPABASE_SERVICE_ROLE_KEY` | **Privado (Servidor apenas)** | *Opcional*: apenas para rotas administrativas | Vercel (Server Env Vars) & `.env` |
| `GEMINI_API_KEY` (ou `GOOGLE_API_KEY`) | **Privado (Servidor apenas)** | Token da API do Google Gemini (usado nas consultas com Google Search Grounding) | Vercel (Server Env Vars) & `.env` |
| `GEMINI_MODEL` | **Privado (Opcional)** | Modelo Gemini padrão (`gemini-3.8-flash`) | Vercel (Server Env Vars) & `.env` |
| `SERPER_API_KEY` | **Privado (Servidor apenas)** | Chave da [Serper.dev](https://serper.dev) (2.500 buscas reais no Google Maps grátis sem cartão e sem gastar IA) | Vercel (Server Env Vars) & `.env` |
| `VITE_GOOGLE_MAPS_API_KEY` | **Público (Browser — restringir por domínio)** | Chave da **Maps JavaScript API** para o mapa interativo (opcional: sem ela, usa Leaflet/OpenStreetMap grátis) | Vercel (Prod, Preview, Dev) & `.env` |
| `GOOGLE_MAPS_API_KEY` | **Privado (Servidor apenas)** | Chave da **Places API (New)** para busca oficial de empresas no Google Maps | Vercel (Server Env Vars) & `.env` |
| `APP_URL` | **Público/Privado** | URL canônica da aplicação (`https://seu-crm.vercel.app`) | Vercel (Prod, Preview, Dev) & `.env` |

> **Atenção**: Nunca commite valores reais de chaves no Git. O arquivo `.gitignore` já bloqueia `.env*` (exceto `.env.example`).

---

## 3. Passo a Passo de Configuração Manual

### No Painel do Supabase:
1. Acesse o [Dashboard do Supabase](https://app.supabase.com) e crie ou selecione seu projeto.
2. Acesse **SQL Editor** e execute os scripts de migração na ordem:
   - `supabase/migrations/20261028_init_crm_auth_rls.sql`
   - `supabase/migrations/20261204_google_maps_prospecting_rls.sql`
3. Acesse **Authentication > URL Configuration**:
   - **Site URL**: Defina como a URL do seu app (ex: `https://seu-crm.vercel.app` ou `http://localhost:3000`).
   - **Redirect URLs**: Adicione `https://seu-crm.vercel.app/**` e `http://localhost:3000/**`.
4. Em **Authentication > Providers > Email**:
   - Certifique-se de que o provedor de e-mail está ativo.
   - Configure o template de confirmação de e-mail e recuperação de senha conforme o tom de voz da sua marca.
5. Em **Settings > API**, copie a **Project URL** e a **anon / public key** para preencher as variáveis da Vercel.

### No Painel da Vercel:
1. Conecte o repositório GitHub ao projeto na Vercel (as rotas `/api/*` são publicadas automaticamente via `api/index.ts` e `vercel.json`).
2. Em **Project Settings > Environment Variables**:
   - Adicione `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_API_KEY` (ou `GOOGLE_API_KEY`), `VITE_GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_API_KEY` e `APP_URL`.
   - Configure os valores para os ambientes **Production**, **Preview** e **Development**.
3. Realize um novo deploy (Redeploy) após salvar as variáveis.
4. Valide acessando `https://seu-app.vercel.app/api/health` — confirme `supabaseConfigured`, `googleTokenConfigured` e `googleMapsConfigured` como `true`.

---

## 4. Limitações Conhecidas e Riscos para Revisão

1. **SMTP de Envio de E-mails**:
   - O Supabase inclui um serviço padrão de e-mails para testes, limitado a poucos disparos por hora. Para produção em escala, configure um servidor SMTP dedicado (Resend, SendGrid, Amazon SES ou Postmark) no painel do Supabase.
2. **Políticas de Senha**:
   - Recomendamos habilitar no painel do Supabase a exigência de senhas fortes com caracteres especiais e números (Authentication > Password Security).
3. **Proteção contra Força Bruta e Rate Limiting**:
   - O Supabase possui limites automáticos de requisições por IP, mas é recomendável ativar proteção WAF ou Cloudflare/Vercel Firewall na borda para mitigar ataques DDoS a endpoints de autenticação.
