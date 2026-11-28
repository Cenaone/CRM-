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
| `GEMINI_API_KEY` | **Privado (Servidor apenas)** | Chave da API do Google Gemini para IA | Vercel (Server Env Vars) & `.env` |
| `GEMINI_MODEL` | **Privado (Servidor apenas)** | Modelo Gemini (padrão: `gemini-2.5-flash`) | Vercel (Server Env Vars) & `.env` |
| `APIFY_API_TOKEN` | **Privado (Servidor apenas)** | Token da Apify para busca real na Meta Ad Library e Instagram (perfis/seguidores) | Vercel (Server Env Vars) & `.env` |
| `APIFY_META_ADS_ACTOR_ID` | **Privado (Opcional)** | Actor Apify de Meta Ads (padrão: `apify~facebook-ads-scraper`) | Vercel (Server Env Vars) & `.env` |
| `APIFY_INSTAGRAM_PROFILE_ACTOR_ID` | **Privado (Opcional)** | Actor Apify de perfis IG (padrão: `apify~instagram-profile-scraper`) | Vercel (Server Env Vars) & `.env` |
| `APIFY_INSTAGRAM_FOLLOWERS_ACTOR_ID` | **Privado (Opcional)** | Actor Apify de seguidores IG (padrão: `scraping_solutions~instagram-scraper-followers-following-no-cookies`) | Vercel (Server Env Vars) & `.env` |
| `META_AD_LIBRARY_ACCESS_TOKEN` | **Privado (Servidor apenas)** | Access Token da Meta Ad Library Graph API (`/ads_archive`) | Vercel (Server Env Vars) & `.env` |
| `META_GRAPH_API_VERSION` | **Privado (Opcional)** | Versão da Graph API da Meta (padrão: `v23.0`) | Vercel (Server Env Vars) & `.env` |
| `RAPIDAPI_KEY` | **Privado (Servidor apenas)** | Chave da RapidAPI para busca real de perfis e seguidores do Instagram | Vercel (Server Env Vars) & `.env` |
| `RAPIDAPI_INSTAGRAM_HOST` | **Privado (Opcional)** | Host do provedor Instagram na RapidAPI (padrão: `instagram-scraper-api2.p.rapidapi.com`) | Vercel (Server Env Vars) & `.env` |
| `APP_URL` | **Público/Privado** | URL canônica da aplicação (`https://seu-crm.vercel.app`) | Vercel (Prod, Preview, Dev) & `.env` |

> **Atenção**: Nunca commite valores reais de chaves no Git. O arquivo `.gitignore` já bloqueia `.env*` (exceto `.env.example`).

---

## 3. Passo a Passo de Configuração Manual

### No Painel do Supabase:
1. Acesse o [Dashboard do Supabase](https://app.supabase.com) e crie ou selecione seu projeto.
2. Acesse **SQL Editor** e execute o script localizado em:
   `supabase/migrations/20261028_init_crm_auth_rls.sql`
3. Acesse **Authentication > URL Configuration**:
   - **Site URL**: Defina como a URL do seu app (ex: `https://seu-crm.vercel.app` ou `http://localhost:3000`).
   - **Redirect URLs**: Adicione `https://seu-crm.vercel.app/**` e `http://localhost:3000/**`.
4. Em **Authentication > Providers > Email**:
   - Certifique-se de que o provedor de e-mail está ativo.
   - Configure o template de confirmação de e-mail e recuperação de senha conforme o tom de voz da sua marca.
5. Em **Settings > API**, copie a **Project URL** e a **anon / public key** para preencher as variáveis da Vercel.

### No Painel da Vercel:
1. Conecte o repositório GitHub ao projeto na Vercel.
2. O arquivo `vercel.json` já direciona todas as rotas `/api/*` para a Serverless Function `api/index.ts` (que exporta o app Express de `server/app.ts`) e serve o frontend Vite compilado em `dist/`.
3. Em **Project Settings > Environment Variables**:
   - Adicione `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_API_KEY`, `APP_URL`.
   - Para busca real da Meta Ad Library, adicione `APIFY_API_TOKEN` e/ou `META_AD_LIBRARY_ACCESS_TOKEN`.
   - Para busca real de perfis/seguidores do Instagram, adicione `APIFY_API_TOKEN` e/ou `RAPIDAPI_KEY`.
   - Configure os valores para os ambientes **Production**, **Preview** e **Development**.
4. Realize o deploy e valide `GET https://seu-crm.vercel.app/api/health` para confirmar o status de cada integração.

---

## 4. Limitações Conhecidas e Riscos para Revisão

1. **SMTP de Envio de E-mails**:
   - O Supabase inclui um serviço padrão de e-mails para testes, limitado a poucos disparos por hora. Para produção em escala, configure um servidor SMTP dedicado (Resend, SendGrid, Amazon SES ou Postmark) no painel do Supabase.
2. **Políticas de Senha**:
   - Recomendamos habilitar no painel do Supabase a exigência de senhas fortes com caracteres especiais e números (Authentication > Password Security).
3. **Proteção contra Força Bruta e Rate Limiting**:
   - O Supabase possui limites automáticos de requisições por IP, mas é recomendável ativar proteção WAF ou Cloudflare/Vercel Firewall na borda para mitigar ataques DDoS a endpoints de autenticação.
