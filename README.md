# Voucher Rest

Sistema para gestão e controle de vouchers de restaurante, com emissão, rastreamento de vencimento, status do voucher e acompanhamento em painel.

## Visão geral

Este projeto é uma aplicação React + Vite para gerenciar vouchers de restaurante com fluxo de autenticação local, rotas protegidas e dashboard de acompanhamento.

## Funcionalidades

- Cadastro e listagem de vouchers
- Status por vencimento, cancelado, resgatado e ativo
- Filtros por estado e busca por texto
- Banner de vouchers próximos do vencimento
- Fluxo de autenticação local com backend mínimo
- Estrutura pronta para uso em desenvolvimento local

## Acesso administrativo

O cadastro público cria contas com o papel `user`. Somente contas com papel `admin` podem consultar ou alterar vouchers. Para promover uma conta após o cadastro, atualize-a diretamente no banco SQLite:

```sql
UPDATE users SET role = 'admin' WHERE email = 'admin@email.com';
```

Antes de publicar esta correção, revise os usuários existentes: contas criadas pela versão anterior podem ter recebido o papel `admin` automaticamente. Rebaixe para `user` qualquer conta administrativa que não seja reconhecida:

```sql
UPDATE users SET role = 'user' WHERE email = 'conta-nao-reconhecida@email.com';
```

## Sessões e cookies

As sessões duram sete dias. O navegador recebe um cookie `HttpOnly` com `SameSite=Lax`; em produção (`NODE_ENV=production`), ele também recebe `Secure`. O banco guarda somente o SHA-256 do token, com validade e usuário associados. Cada login cria uma sessão independente, e o logout encerra apenas a sessão daquele navegador.

Na primeira inicialização após esta migração, tokens antigos em texto puro serão removidos e todos precisarão entrar novamente. Em produção, configure `CORS_ORIGINS` com as origens exatas da aplicação, separadas por vírgula, por exemplo:

```text
CORS_ORIGINS=https://vouchers.example.com
NODE_ENV=production
```

Requisições que alteram dados também precisam enviar uma origem permitida; mantenha frontend e API na mesma origem ou configure as origens explicitamente. O proxy de desenvolvimento já encaminha `/api` e aceita `http://localhost:5173` e `http://127.0.0.1:5173`. Com `SameSite=Lax`, frontend e API precisam ser same-site; domínios de sites diferentes exigiriam `SameSite=None; Secure` e proteção CSRF adicional, configuração que este projeto não habilita.

Para redefinir a senha de uma conta **local**, pare o backend e execute `npm run reset:local-password` em um terminal interativo. O comando pede o e-mail e solicita a nova senha sem exibi-la, cria um backup em `%USERPROFILE%\Voucher-Rest-backups` e encerra as sessões daquela conta. Ele se recusa a executar com `NODE_ENV=production`.

## Proteções da API

A API aplica os headers do Helmet, limita corpos JSON a 10 KB e compartilha um limite de 10 tentativas a cada 15 minutos por IP entre login e cadastro. O limitador usa armazenamento em memória: em produção com várias instâncias, configure um armazenamento compartilhado. Atrás de proxy, configure `trust proxy` somente para os proxies confiáveis para que o limite use o IP correto. HSTS fica habilitado somente em produção.

## Stack

- React
- Vite
- Tailwind CSS
- Express
- React Router
- TanStack Query

## Requisitos

1. Node.js e npm instalados
2. Dependências do projeto instaladas

## Como rodar localmente

```bash
npm install
npm run dev:all
```

## Estrutura principal

- [src/App.jsx](src/App.jsx) — roteamento principal e autenticação
- [src/lib/AuthContext.jsx](src/lib/AuthContext.jsx) — contexto de autenticação
- [src/components/voucher](src/components/voucher) — componentes do módulo de vouchers
- [src/pages](src/pages) — páginas públicas e privadas
- [server/index.js](server/index.js) — backend mínimo para autenticação local

## Publicar alterações

Para publicar, basta subir o projeto em sua plataforma preferida e manter o servidor local ou um backend equivalente em produção.

## Docs & suporte

- Vite: https://vite.dev/
- React: https://react.dev/
- Express: https://expressjs.com/
