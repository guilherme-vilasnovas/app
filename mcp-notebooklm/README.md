# notebooklm-mcp

Servidor **MCP** (Model Context Protocol) que conecta o **Claude Desktop** ao
**Google NotebookLM**. O Claude passa a poder listar seus notebooks, ver as
fontes e fazer perguntas ao chat do NotebookLM — recebendo respostas
fundamentadas nas suas fontes, com citações.

```
Seus PDFs/artigos  →  NotebookLM  →  notebooklm-mcp  →  Claude Desktop
```

## Como funciona (e limitações)

O NotebookLM **não tem API pública oficial**. Este servidor automatiza um
navegador (Chromium via Playwright) usando a **sua própria sessão autenticada**
do Google — você faz login uma vez e a sessão fica salva localmente no seu
computador. Nenhuma credencial é enviada para terceiros.

Consequências honestas dessa abordagem:

- É **frágil**: quando o Google muda a interface do NotebookLM, os seletores
  podem quebrar. Por isso eles são configuráveis sem recompilar (veja
  `NOTEBOOKLM_SELECTORS` abaixo).
- É **não-oficial**: respeite os Termos de Serviço do Google e use na sua
  própria conta.
- Cada chamada abre/usa um navegador local, então respostas levam alguns
  segundos.

## Instalação

Pré-requisito: Node.js 20+.

```bash
cd mcp-notebooklm
npm install        # instala deps e baixa o Chromium do Playwright
npm run build
```

## Login (uma vez)

```bash
npm run login
```

Abre uma janela do Chromium. Faça login na sua conta Google e espere a tela
do NotebookLM carregar. A sessão é salva em
`~/.notebooklm-mcp/profile` (configurável via `NOTEBOOKLM_USER_DATA_DIR`).
Refaça quando a sessão expirar.

## Configurar no Claude Desktop

Edite o arquivo de configuração do Claude Desktop:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Use `claude_desktop_config.example.json` como base, trocando o caminho pelo
**caminho absoluto** do `dist/index.js`. Reinicie o Claude Desktop.

## Ferramentas expostas

| Ferramenta          | O que faz                                                            |
| ------------------- | -------------------------------------------------------------------- |
| `notebooklm_login`  | Abre navegador visível para login (alternativa ao `npm run login`).  |
| `list_notebooks`    | Lista os notebooks (título, id, URL).                                 |
| `list_sources`      | Lista as fontes de um notebook.                                      |
| `ask_notebook`      | Faz uma pergunta ao chat do notebook e devolve a resposta + citações.|

`notebook` aceita **id**, **URL completa** ou **título** (busca parcial,
case-insensitive).

### Exemplo de uso no Claude

> Liste meus notebooks. No notebook "Fisiologia Médica", pergunte:
> "Compare a fisiopatologia do edema cerebral vasogênico e citotóxico,
> relacionando anatomia, histologia e implicações clínicas."

O Claude chama `list_notebooks` → `ask_notebook` e sintetiza a resposta
fundamentada nas suas fontes.

## Configuração (variáveis de ambiente)

| Variável                   | Padrão                         | Descrição                                            |
| -------------------------- | ------------------------------ | ---------------------------------------------------- |
| `NOTEBOOKLM_USER_DATA_DIR` | `~/.notebooklm-mcp/profile`    | Onde a sessão do navegador é persistida.             |
| `NOTEBOOKLM_HEADLESS`      | `true`                         | `false` mostra o navegador (útil para depurar).      |
| `NOTEBOOKLM_TIMEOUT_MS`    | `60000`                        | Timeout por operação (ms).                           |
| `NOTEBOOKLM_BASE_URL`      | `https://notebooklm.google.com`| Base do NotebookLM.                                  |
| `NOTEBOOKLM_SELECTORS`     | —                              | Caminho para um JSON que sobrescreve seletores.      |

### Corrigir seletores quando a UI mudar

Crie um JSON apenas com as chaves que precisa sobrescrever (as chaves
disponíveis estão em `src/config.ts`, interface `Selectors`) e aponte
`NOTEBOOKLM_SELECTORS` para ele:

```json
{
  "chatInput": ["textarea#novo-id-do-chat"],
  "chatResponse": [".novo-bloco-de-resposta"]
}
```

Não precisa recompilar — o servidor lê o arquivo na inicialização.

## Solução de problemas

- **"Nenhum notebook encontrado"** → rode `npm run login` e confirme que
  consegue abrir o NotebookLM logado nesse navegador.
- **"Campo de chat não encontrado" / "Nenhuma resposta capturada"** → a UI
  provavelmente mudou; ajuste `chatInput` / `chatResponse` via
  `NOTEBOOKLM_SELECTORS`.
- **Depurar visualmente** → rode com `NOTEBOOKLM_HEADLESS=false`.
