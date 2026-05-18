import { mkdirSync } from "node:fs";
import {
  chromium,
  type BrowserContext,
  type Locator,
  type Page,
} from "playwright";
import type { Config } from "./config.js";

export interface Notebook {
  id: string;
  title: string;
  url: string;
}

export interface Answer {
  text: string;
  citations: string[];
}

/**
 * Tenta uma lista de seletores candidatos e devolve o primeiro Locator
 * que casa com pelo menos um elemento visível dentro do timeout curto.
 */
async function firstVisible(
  page: Page,
  candidates: string[],
  timeoutMs: number,
): Promise<Locator | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const selector of candidates) {
      const loc = page.locator(selector).first();
      try {
        if (await loc.isVisible()) return loc;
      } catch {
        /* seletor inválido para este estado da página; tenta o próximo */
      }
    }
    await page.waitForTimeout(250);
  }
  return null;
}

export class NotebookLMClient {
  private context: BrowserContext | null = null;

  constructor(private readonly cfg: Config) {}

  private async ensureContext(headless: boolean): Promise<BrowserContext> {
    if (this.context) return this.context;
    mkdirSync(this.cfg.userDataDir, { recursive: true });
    this.context = await chromium.launchPersistentContext(
      this.cfg.userDataDir,
      {
        headless,
        viewport: { width: 1280, height: 900 },
        args: ["--disable-blink-features=AutomationControlled"],
      },
    );
    this.context.setDefaultTimeout(this.cfg.timeoutMs);
    return this.context;
  }

  private async newPage(headless: boolean): Promise<Page> {
    const ctx = await this.ensureContext(headless);
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    return page;
  }

  /** Verifica se a sessão persistida ainda está autenticada no Google. */
  async isSignedIn(): Promise<boolean> {
    const page = await this.newPage(true);
    await page.goto(this.cfg.baseUrl, { waitUntil: "domcontentloaded" });
    const marker = await firstVisible(
      page,
      this.cfg.selectors.signedIn,
      8000,
    );
    return marker !== null;
  }

  /**
   * Abre um navegador visível para o usuário fazer login no Google uma
   * única vez. A sessão fica persistida em userDataDir. Resolve quando o
   * login é detectado ou estoura o timeout.
   */
  async login(): Promise<boolean> {
    const ctx = await this.ensureContext(false);
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto(this.cfg.baseUrl, { waitUntil: "domcontentloaded" });
    const marker = await firstVisible(
      page,
      this.cfg.selectors.signedIn,
      // login manual pode demorar; usa o dobro do timeout configurado
      this.cfg.timeoutMs * 2,
    );
    return marker !== null;
  }

  async listNotebooks(): Promise<Notebook[]> {
    const page = await this.newPage(this.cfg.headless);
    await page.goto(this.cfg.baseUrl, { waitUntil: "domcontentloaded" });

    const cardSel = this.cfg.selectors.notebookCard.join(", ");
    await page
      .locator(cardSel)
      .first()
      .waitFor({ state: "visible", timeout: this.cfg.timeoutMs })
      .catch(() => undefined);

    const cards = await page.locator(cardSel).all();
    const titleSel = this.cfg.selectors.notebookCardTitle.join(", ");
    const out: Notebook[] = [];
    const seen = new Set<string>();

    for (const card of cards) {
      let href =
        (await card.getAttribute("href")) ??
        (await card.locator("a[href*='/notebook/']").first().getAttribute("href").catch(() => null));
      if (!href) continue;
      const url = new URL(href, this.cfg.baseUrl).toString();
      const m = url.match(/\/notebook\/([^/?#]+)/);
      if (!m) continue;
      const id = m[1];
      if (seen.has(id)) continue;
      seen.add(id);

      let title = (
        await card
          .locator(titleSel)
          .first()
          .innerText()
          .catch(() => "")
      ).trim();
      if (!title) title = (await card.innerText().catch(() => "")).trim();
      out.push({ id, title: title || id, url });
    }
    return out;
  }

  /** Resolve um notebook por id, URL completa ou título (case-insensitive). */
  async resolveNotebook(ref: string): Promise<Notebook> {
    const idFromUrl = ref.match(/\/notebook\/([^/?#]+)/)?.[1];
    const notebooks = await this.listNotebooks();

    if (idFromUrl) {
      const hit = notebooks.find((n) => n.id === idFromUrl);
      if (hit) return hit;
      return {
        id: idFromUrl,
        title: idFromUrl,
        url: `${this.cfg.baseUrl}/notebook/${idFromUrl}`,
      };
    }
    const byId = notebooks.find((n) => n.id === ref);
    if (byId) return byId;
    const byTitle = notebooks.find(
      (n) => n.title.toLowerCase() === ref.toLowerCase(),
    );
    if (byTitle) return byTitle;
    const byPartial = notebooks.find((n) =>
      n.title.toLowerCase().includes(ref.toLowerCase()),
    );
    if (byPartial) return byPartial;

    throw new Error(
      `Notebook "${ref}" não encontrado. Use list_notebooks para ver os disponíveis.`,
    );
  }

  async listSources(ref: string): Promise<string[]> {
    const nb = await this.resolveNotebook(ref);
    const page = await this.newPage(this.cfg.headless);
    await page.goto(nb.url, { waitUntil: "domcontentloaded" });

    const sel = this.cfg.selectors.sourceItem.join(", ");
    await page
      .locator(sel)
      .first()
      .waitFor({ state: "visible", timeout: this.cfg.timeoutMs })
      .catch(() => undefined);

    const items = await page.locator(sel).all();
    const names: string[] = [];
    for (const it of items) {
      const t = (await it.innerText().catch(() => "")).trim();
      if (t) names.push(t);
    }
    return names;
  }

  async askNotebook(ref: string, question: string): Promise<Answer> {
    const nb = await this.resolveNotebook(ref);
    const page = await this.newPage(this.cfg.headless);
    await page.goto(nb.url, { waitUntil: "domcontentloaded" });

    const input = await firstVisible(
      page,
      this.cfg.selectors.chatInput,
      this.cfg.timeoutMs,
    );
    if (!input) {
      throw new Error(
        "Campo de chat do NotebookLM não encontrado. A interface pode ter mudado — ajuste NOTEBOOKLM_SELECTORS (chave chatInput).",
      );
    }

    const responsesSel = this.cfg.selectors.chatResponse.join(", ");
    const before = await page.locator(responsesSel).count();

    await input.click();
    await input.fill(question);

    const sendBtn = await firstVisible(
      page,
      this.cfg.selectors.chatSend,
      3000,
    );
    if (sendBtn) {
      await sendBtn.click();
    } else {
      await input.press("Enter");
    }

    // Espera surgir um novo bloco de resposta. Usa a forma string do
    // waitForFunction porque o predicado roda no contexto do navegador.
    await page
      .waitForFunction(
        `document.querySelectorAll(${JSON.stringify(
          responsesSel,
        )}).length > ${before}`,
        undefined,
        { timeout: this.cfg.timeoutMs },
      )
      .catch(() => undefined);

    // Espera o texto estabilizar (streaming terminar).
    const answerLoc = page.locator(responsesSel).last();
    let last = "";
    let stable = 0;
    const deadline = Date.now() + this.cfg.timeoutMs;
    while (Date.now() < deadline && stable < 4) {
      const cur = (await answerLoc.innerText().catch(() => "")).trim();
      if (cur && cur === last) stable += 1;
      else stable = 0;
      last = cur;
      await page.waitForTimeout(500);
    }

    const citations: string[] = [];
    const citeSel = this.cfg.selectors.citation.join(", ");
    for (const c of await answerLoc.locator(citeSel).all()) {
      const t = (await c.innerText().catch(() => "")).trim();
      if (t) citations.push(t);
    }

    if (!last) {
      throw new Error(
        "Nenhuma resposta capturada do NotebookLM (timeout ou seletor chatResponse desatualizado).",
      );
    }
    return { text: last, citations };
  }

  async close(): Promise<void> {
    if (this.context) {
      await this.context.close().catch(() => undefined);
      this.context = null;
    }
  }
}
