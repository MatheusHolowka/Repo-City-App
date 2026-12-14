# Publicar o RepoCity de graça (Render + Turso)

O RepoCity roda em **dois serviços grátis do Render**, um para a API e outro para o app, e guarda os dados num **banco grátis do Turso**, que é um SQLite hospedado. Como o banco fica fora do Render, deploys, reinícios e o "sono" do plano grátis não apagam nada.

O navegador só fala com o app. O servidor do app repassa `/api` para a API, então o cookie de sessão seguro, o login com GitHub e as atualizações ao vivo funcionam como em desenvolvimento.

```
navegador ──► repocity.onrender.com ──/api──► repocity-api.onrender.com ──► Turso
```

## 1. Banco no Turso

1. Crie uma conta em <https://turso.tech>. O plano grátis basta.
2. Crie um banco, por exemplo `repocity`. Use a região mais perto do Render, de preferência nos EUA (Oregon/Virgínia).
3. Anote dois valores:
   - a **URL** do banco, no formato `libsql://repocity-<seu-usuario>.turso.io`;
   - um **token** de acesso. Gere em *Create Token* no painel, ou com `turso db tokens create repocity` na CLI.

As tabelas são criadas sozinhas quando a API sobe, porque as migrações rodam na inicialização.

## 2. Chave de criptografia nova

Gere uma chave só para produção, diferente da do seu `.env`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

## 3. Criar os serviços no Render

1. Crie uma conta em <https://render.com> e conecte seu GitHub. Dê acesso aos repositórios **Repo-City-App** e **Repo-City-Api**.
2. Clique em **New → Blueprint** e escolha o repositório **Repo-City-App**. O Render lê o `render.yaml` e propõe os dois serviços.
3. O Render pede as variáveis marcadas como secretas. Os endereços seguem o nome do serviço: `https://repocity.onrender.com` e `https://repocity-api.onrender.com`. Se o nome já estiver em uso, o Render acrescenta um sufixo. Nesse caso, corrija as URLs no passo 5.

   | Serviço | Variável | Valor |
   |---|---|---|
   | repocity-api | `FRONTEND_URL` | `https://repocity.onrender.com` |
   | repocity-api | `DATABASE_URL` | a URL `libsql://…` do Turso |
   | repocity-api | `DATABASE_AUTH_TOKEN` | o token do Turso |
   | repocity-api | `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | do OAuth App do passo 4 |
   | repocity-api | `GITHUB_CALLBACK_URL` | `https://repocity.onrender.com/api/auth/github/callback` |
   | repocity-api | `TOKEN_ENCRYPTION_KEY` | a chave do passo 2 |
   | repocity | `API_ORIGIN` | `https://repocity-api.onrender.com` |

## 4. OAuth App de produção no GitHub

Crie um **novo** OAuth App em <https://github.com/settings/developers>. Não reaproveite o de desenvolvimento, que aponta para `localhost`.

- **Homepage URL:** `https://repocity.onrender.com`
- **Authorization callback URL:** `https://repocity.onrender.com/api/auth/github/callback`

Copie o Client ID e gere um Client Secret para as variáveis da API.

## 5. Conferir

- Abra `https://repocity.onrender.com` e entre com o GitHub.
- Se o Render tiver dado outro endereço a algum serviço, ajuste quatro lugares e faça *Manual Deploy* do serviço alterado:
  - `FRONTEND_URL` e `GITHUB_CALLBACK_URL` na API;
  - `API_ORIGIN` no app;
  - as duas URLs do OAuth App no GitHub.
- Na aba *Logs* da API, uma variável errada aparece como `Invalid environment configuration` com o nome dela.

## Limites do plano grátis

- **Sono:** cada serviço dorme depois de ~15 min sem acesso. A primeira visita depois disso leva de 30 a 60 s, e a API pode acordar logo depois do app. Enquanto a API dorme, o monitor de commits para e retoma quando alguém abre a cidade.
- **Horas:** o Render dá 750 horas grátis por mês, somando todos os serviços da conta. Dois serviços acordados o mês inteiro passariam disso. Com o sono, o uso normal fica abaixo.
- **Repositórios de referência** (`REFERENCE_REPOSITORIES`): só valem em desenvolvimento. A API se recusa a subir com essa variável em produção.

## Opcional: webhook do GitHub

Para atualizações instantâneas, sem esperar o monitor:

1. Defina `GITHUB_WEBHOOK_SECRET` na API.
2. Crie um webhook no repositório apontando para `https://repocity.onrender.com/api/webhooks/github`, com o mesmo segredo, *content type* `application/json` e os eventos `push`, `pull_request`, `release` e `star`.
