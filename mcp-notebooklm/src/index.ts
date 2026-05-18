#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { loadConfig } from "./config.js";
import { NotebookLMClient } from "./notebooklm.js";

const cfg = loadConfig();
const client = new NotebookLMClient(cfg);

// stdout é reservado para o protocolo MCP (stdio); logs vão para stderr.
const log = (msg: string) =>
  process.stderr.write(`[notebooklm-mcp] ${msg}\n`);

const server = new McpServer({
  name: "notebooklm-mcp",
  version: "0.1.0",
});

server.registerTool(
  "notebooklm_login",
  {
    title: "Login no NotebookLM",
    description:
      "Abre um navegador visível para você entrar na sua conta Google e autorizar o NotebookLM. A sessão fica salva localmente; rode isto uma vez (ou quando a sessão expirar).",
    inputSchema: {},
  },
  async () => {
    const ok = await client.login();
    return {
      content: [
        {
          type: "text",
          text: ok
            ? "Login detectado. Sessão salva — as outras ferramentas já funcionam."
            : "Não foi possível confirmar o login dentro do tempo limite. Tente novamente e conclua o login do Google na janela aberta.",
        },
      ],
      isError: !ok,
    };
  },
);

server.registerTool(
  "list_notebooks",
  {
    title: "Listar notebooks",
    description:
      "Lista os notebooks do NotebookLM da conta autenticada (título, id e URL).",
    inputSchema: {},
  },
  async () => {
    const notebooks = await client.listNotebooks();
    if (notebooks.length === 0) {
      return {
        content: [
          {
            type: "text",
            text: "Nenhum notebook encontrado. Verifique se você está logado (notebooklm_login).",
          },
        ],
      };
    }
    return {
      content: [
        {
          type: "text",
          text: notebooks
            .map((n) => `- ${n.title}\n  id: ${n.id}\n  url: ${n.url}`)
            .join("\n"),
        },
      ],
    };
  },
);

server.registerTool(
  "list_sources",
  {
    title: "Listar fontes de um notebook",
    description:
      "Lista as fontes (PDFs, documentos, links) de um notebook. Aceita id, URL ou título do notebook.",
    inputSchema: {
      notebook: z
        .string()
        .describe("id, URL completa ou título do notebook"),
    },
  },
  async ({ notebook }) => {
    const sources = await client.listSources(notebook);
    return {
      content: [
        {
          type: "text",
          text:
            sources.length > 0
              ? sources.map((s) => `- ${s}`).join("\n")
              : "Nenhuma fonte encontrada neste notebook.",
        },
      ],
    };
  },
);

server.registerTool(
  "ask_notebook",
  {
    title: "Perguntar a um notebook",
    description:
      "Envia uma pergunta ao chat de um notebook do NotebookLM e devolve a resposta fundamentada nas fontes, com as citações. Aceita id, URL ou título do notebook.",
    inputSchema: {
      notebook: z
        .string()
        .describe("id, URL completa ou título do notebook"),
      question: z.string().describe("pergunta a enviar ao notebook"),
    },
  },
  async ({ notebook, question }) => {
    const answer = await client.askNotebook(notebook, question);
    const cites =
      answer.citations.length > 0
        ? `\n\nCitações: ${answer.citations.join(" | ")}`
        : "";
    return {
      content: [{ type: "text", text: `${answer.text}${cites}` }],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log("servidor MCP iniciado (stdio).");
}

const shutdown = async () => {
  await client.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

main().catch((err) => {
  log(`erro fatal: ${(err as Error).stack ?? err}`);
  process.exit(1);
});
