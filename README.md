# MCZ RH Control

Sistema corporativo de gestão de Recursos Humanos, escalas mensais, ponto e adicional noturno (CLT), horas extras, compensações, férias/afastamentos, avisos prévios, cursos, credenciais e auditoria da **Catering MCZ**.

---

## Arquitetura

- **Front-end (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 + Lucide Icons + Recharts, compilado via Vite (`dist/`) com code splitting por rota e suporte completo a tema claro/escuro e impressão A4 (Escala Mensal em paisagem e Ficha Cadastral em retrato).
- **Back-end (`server/`, `api/index.js`)**: Node.js + Express modularizado por domínio:
  - `server/index.js` — servidor Express, headers de segurança, SPA fallback e manutenção periódica.
  - `server/auth.js` — hashing `scrypt` com comparação em tempo constante (`timingSafeEqual`), sessões em banco com cookies `HttpOnly; SameSite=Lax`, rate limiting por IP e proteção CSRF por `Origin`/`Referer`.
  - `server/db.js` — camada `@libsql/client` compatível com **SQLite local** (`data/mcz-rh.db`) e **Turso (libSQL)** na nuvem, com índices otimizados e backup automático diário (`VACUUM INTO`, retenção de 30 dias).
  - `server/routes/` — sub-roteadores REST com validação de entrada via **Zod** (`auth`, `users`, `sectors`, `employees`, `schedules`, `hr`, `system`).
  - `server/utils/` — regras de domínio trabalhista (hora noturna reduzida de 52m30s, tolerância de 10 min na entrada, cálculo de horas extras, validação de CPF), mappers e auditoria.

---

## Scripts disponíveis

```bash
# Instalar dependências
npm install

# Desenvolvimento simultâneo (API Express com --watch + Vite HMR em localhost:5173)
npm run dev

# Verificação de tipos TypeScript
npm run typecheck

# Build de produção (TypeScript + Vite -> dist/)
npm run build

# Executar suíte de testes unitários e de integração (banco temporário isolado)
npm test

# Iniciar servidor de produção (porta 3000 por padrão)
npm start
```

---

## Variáveis de ambiente

Consulte `.env.example`:

- `PORT`: porta HTTP do servidor local (padrão `3000`).
- `HOST`: interface de escuta local (padrão `0.0.0.0`).
- `DB_PATH`: caminho customizado para arquivo SQLite local (opcional; padrão `data/mcz-rh.db`).
- `TURSO_DATABASE_URL`: URL `libsql://...` para uso em nuvem com Turso (obrigatório na Vercel).
- `TURSO_AUTH_TOKEN`: token de leitura/escrita do banco Turso.

---

## Publicação na Vercel + Turso (HTTPS)

1. Crie um banco gratuito no [Turso](https://turso.tech) e gere `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN`.
2. Suba o projeto para um repositório privado no GitHub (`.gitignore` protege `node_modules/`, `.env`, `dist/` e `data/`).
3. Na Vercel (**Add New → Project**), configure as variáveis de ambiente `TURSO_DATABASE_URL` e `TURSO_AUTH_TOKEN`.
4. O `vercel.json` já executa `npm run build` (`outputDirectory: "dist"`), aplica cabeçalhos de segurança HTTP e roteia `/api/*` para `api/index.js`.

> **Migração de dados locais:** antes de migrar para a nuvem, acesse **Configurações → Exportar JSON** no sistema local e restaure o arquivo em **Configurações → Importar JSON** no ambiente publicado.

---

## Credenciais iniciais

- **Administrador**: usuário `Cateringmcz` / senha `Fhricciardimcz` *(altere no primeiro acesso em **Configurações**)*
- **Operacional (Motoristas)**: usuário `Operacionalmcz` / senha `opmcz2027`
