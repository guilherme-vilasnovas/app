import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Seletores do DOM do NotebookLM. O NotebookLM não tem API pública e a
 * interface muda com frequência, então cada seletor tem uma lista de
 * candidatos tentados em ordem. Se a UI mudar, aponte NOTEBOOKLM_SELECTORS
 * para um JSON com as chaves abaixo para corrigir sem recompilar.
 */
export interface Selectors {
  /** Cartões de notebook na home. */
  notebookCard: string[];
  /** Título dentro de um cartão de notebook. */
  notebookCardTitle: string[];
  /** Campo de texto do chat dentro de um notebook. */
  chatInput: string[];
  /** Botão de enviar pergunta. */
  chatSend: string[];
  /** Blocos de resposta do assistente. */
  chatResponse: string[];
  /** Chips/marcadores de citação dentro de uma resposta. */
  citation: string[];
  /** Itens da lista de fontes do notebook. */
  sourceItem: string[];
  /** Indicador de que o usuário está autenticado (presente quando logado). */
  signedIn: string[];
}

const DEFAULT_SELECTORS: Selectors = {
  notebookCard: [
    "[data-test-id='notebook-card']",
    "project-button",
    "a[href*='/notebook/']",
  ],
  notebookCardTitle: [
    "[data-test-id='notebook-card-title']",
    ".project-button-title",
    ".title",
  ],
  chatInput: [
    "textarea[aria-label*='Comece a digitar' i]",
    "textarea[aria-label*='Start typing' i]",
    "textarea[placeholder]",
    "div[contenteditable='true']",
    "textarea",
  ],
  chatSend: [
    "button[aria-label*='Enviar' i]",
    "button[aria-label*='Send' i]",
    "button[type='submit']",
  ],
  chatResponse: [
    "[data-test-id='chat-message-assistant']",
    ".chat-message.from-assistant",
    "chat-message",
    ".message-content",
  ],
  citation: [
    "button.citation-marker",
    "[data-test-id='citation']",
    "sup",
  ],
  sourceItem: [
    "[data-test-id='source-item']",
    "single-source",
    ".source-item",
  ],
  signedIn: [
    "[data-test-id='notebook-card']",
    "a[href*='/notebook/']",
    "project-button",
  ],
};

export interface Config {
  userDataDir: string;
  headless: boolean;
  timeoutMs: number;
  baseUrl: string;
  selectors: Selectors;
}

function loadSelectorOverrides(): Partial<Selectors> {
  const path = process.env.NOTEBOOKLM_SELECTORS;
  if (!path) return {};
  try {
    const raw = readFileSync(path, "utf8");
    return JSON.parse(raw) as Partial<Selectors>;
  } catch (err) {
    process.stderr.write(
      `[notebooklm-mcp] Falha ao ler NOTEBOOKLM_SELECTORS (${path}): ${
        (err as Error).message
      }\n`,
    );
    return {};
  }
}

export function loadConfig(): Config {
  const overrides = loadSelectorOverrides();
  return {
    userDataDir:
      process.env.NOTEBOOKLM_USER_DATA_DIR ??
      join(homedir(), ".notebooklm-mcp", "profile"),
    headless: process.env.NOTEBOOKLM_HEADLESS !== "false",
    timeoutMs: Number(process.env.NOTEBOOKLM_TIMEOUT_MS ?? 60000),
    baseUrl:
      process.env.NOTEBOOKLM_BASE_URL ?? "https://notebooklm.google.com",
    selectors: { ...DEFAULT_SELECTORS, ...overrides },
  };
}
