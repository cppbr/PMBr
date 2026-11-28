# PMBr MCP

Servidor [MCP](https://modelcontextprotocol.io) do PMBr. Qualquer IA compatível com MCP pode listar, criar e atualizar projetos e issues: Claude, ChatGPT/Codex, Gemini, Copilot, Cursor e outras.

- **stdio** (padrão): para clientes locais (Claude Code/Desktop, Gemini CLI, Codex CLI, VS Code, Cursor).
- **Streamable HTTP** (`--http`, porta 4100, rota `/mcp`): para clientes remotos/APIs. É *stateless* e cada requisição traz `Authorization: Bearer <token>`.

O servidor só conversa com a API REST do PMBr, então ela precisa estar rodando (`npm run dev`).

## Ferramentas

| Ferramenta | O que faz |
|---|---|
| `whoami`, `list_users` | quem é você / usuários para atribuir |
| `list_projects`, `get_project`, `create_project` | projetos, status e labels |
| `list_issues` | filtros combináveis (listas = OU, campos = E): project, status, assignee (`me`/`none`/e-mail), label, priority, query (inclui comentários), due (`overdue`/`week`/`none`/`any`), open, sort, view, limit |
| `list_views`, `create_view` | visões salvas (filtros com nome), por projeto ou globais |
| `list_cycles`, `create_cycle`, `rollover_cycle` | ciclos (sprints): status e progresso; criar; mover pendentes para o próximo. `create_issue` e `update_issue` aceitam `cycle` (`"current"`, número ou `null`); `list_issues` filtra por `cycle` |
| `get_issue` | issue completa com comentários e histórico |
| `create_issue`, `update_issue` | campos aceitam nomes (`status: "In Progress"`, `priority: "high"`, `assignee: "me"`, `labels: [...]`) |
| `add_comment` | comentário em markdown |
| `delete_issue` | exclusão permanente (marcada como destrutiva) |
| `search`, `fetch` | formato exigido pelo ChatGPT (conectores / deep research) |

## Uma identidade por IA

Cada IA usa seu próprio usuário. Assim o histórico mostra "Gemini moveu PMB-3 para Done".

```powershell
npm run ai:add -- gemini "Gemini"
```

Isso cria `gemini@pmbr.local`, gera um token e o salva em `~/.pmbr.json` → `profiles.gemini`. Depois o servidor é iniciado com `--profile gemini`. **Nenhum token fica no repositório.**

Já existem os perfis `gemini` e `gpt`. O Claude usa o token raiz (`claude@pmbr.local`). Para o Copilot: `npm run ai:add -- copilot "Copilot"`.

Ordem de prioridade da configuração: variáveis `PMBR_TOKEN` / `PMBR_URL` / `PMBR_WEB_URL` / `PMBR_PROFILE` > perfil > raiz de `~/.pmbr.json`.

## Configurando cada cliente

Nos exemplos, `C:/cppbr/PMBr` é o caminho do projeto.

### Claude Code: já configurado
O [`.mcp.json`](../../.mcp.json) na raiz do projeto é lido automaticamente; aprove o servidor `pmbr` na primeira vez. Para usar em qualquer pasta:
```powershell
claude mcp add pmbr --scope user -- node C:/cppbr/PMBr/packages/mcp/src/index.mjs
```

### Claude Desktop
`%APPDATA%\Claude\claude_desktop_config.json`:
```json
{ "mcpServers": { "pmbr": { "command": "node", "args": ["C:/cppbr/PMBr/packages/mcp/src/index.mjs"] } } }
```

### Gemini CLI: já configurado
O [`.gemini/settings.json`](../../.gemini/settings.json) do projeto usa o perfil `gemini`. Para uso global, coloque o mesmo bloco em `~/.gemini/settings.json` com caminho absoluto. Verifique com `/mcp` dentro do Gemini CLI.

### Codex CLI (OpenAI)
`~/.codex/config.toml`:
```toml
[mcp_servers.pmbr]
command = "node"
args = ["C:/cppbr/PMBr/packages/mcp/src/index.mjs", "--profile", "gpt"]
```

### VS Code (GitHub Copilot): já configurado
O [`.vscode/mcp.json`](../../.vscode/mcp.json) usa o perfil `copilot`. Crie-o antes com `npm run ai:add -- copilot "Copilot"`.

### Cursor / Windsurf / outros clientes stdio
```json
{ "mcpServers": { "pmbr": { "command": "node", "args": ["C:/cppbr/PMBr/packages/mcp/src/index.mjs", "--profile", "<perfil>"] } } }
```

### ChatGPT (conectores / modo desenvolvedor)
O ChatGPT roda na nuvem e precisa de uma **URL HTTPS pública**. Como ele não envia headers personalizados sem OAuth, o servidor usa o token do perfil e fica protegido por um **caminho secreto**:

```powershell
$env:PMBR_MCP_PATH = "/mcp/$([guid]::NewGuid().ToString('N'))"; $env:PMBR_MCP_PORT = "4101"; $env:PMBR_WEB_URL = "http://localhost:5173"
node packages/mcp/src/index.mjs --http --profile gpt --allow-default-token
```
Em outro terminal, exponha com um túnel, por exemplo `cloudflared tunnel --url http://127.0.0.1:4101`. No ChatGPT → Configurações → Conectores → Criar, use `https://<seu-túnel>/mcp/<guid>` com autenticação "Nenhuma".

> ⚠️ Quem tiver essa URL age como o usuário GPT no seu PMBr. Desligue o túnel quando não estiver usando.

### APIs (OpenAI Responses, Gemini API, Claude API, agentes próprios)
Use o modo HTTP com header (sem `--allow-default-token`). Exemplo da OpenAI Responses API:
```json
{ "type": "mcp", "server_label": "pmbr", "server_url": "https://<host>/mcp",
  "headers": { "Authorization": "Bearer <token>" }, "require_approval": "never" }
```
Na rede local, a URL é `http://127.0.0.1:4100/mcp`. Os SDKs MCP de Python/TypeScript conectam da mesma forma (veja [test/smoke.mjs](test/smoke.mjs)).

### IAs sem MCP
Use a API REST direto (documentada no [README principal](../../README.md)) com `Authorization: Bearer <token>`.

## Testes

```powershell
npm run mcp:test
```
Conecta como cliente MCP real via stdio **e** HTTP e exercita todas as ferramentas, criando e removendo uma issue de teste.

Para inspecionar visualmente: `npx @modelcontextprotocol/inspector node packages/mcp/src/index.mjs`.
