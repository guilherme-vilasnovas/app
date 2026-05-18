/**
 * Helper de linha de comando: abre o navegador para login manual no
 * Google/NotebookLM e persiste a sessão. Uso: `npm run login`.
 */
import { loadConfig } from "./config.js";
import { NotebookLMClient } from "./notebooklm.js";

async function main() {
  const cfg = loadConfig();
  const client = new NotebookLMClient(cfg);
  process.stderr.write(
    "[notebooklm-mcp] Abrindo navegador. Faça login no Google e aguarde a tela do NotebookLM carregar...\n",
  );
  const ok = await client.login();
  process.stderr.write(
    ok
      ? "[notebooklm-mcp] Login confirmado e sessão salva.\n"
      : "[notebooklm-mcp] Login não confirmado dentro do tempo limite.\n",
  );
  await client.close();
  process.exit(ok ? 0 : 1);
}

main();
