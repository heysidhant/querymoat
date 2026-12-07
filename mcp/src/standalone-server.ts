/**
 * QueryMoat standalone MCP server (stdio).
 *
 * Runs outside VS Code so CLI agents (Claude Code, Cursor, Windsurf, ...) can
 * talk to QueryMoat over stdio. It does not open database connections itself:
 * it proxies every tool call to the HTTP MCP server that the QueryMoat VS Code
 * extension runs for the current project, discovered via ~/.querymoat/mcp.json.
 *
 * Usage:
 *   node standalone-server.js                # project = process.cwd()
 *   node standalone-server.js --project /path/to/workspace
 *   QUERYMOAT_PROJECT=/path/to/workspace node standalone-server.js
 *   QUERYMOAT_PORT=42100 node standalone-server.js   # bypass registry
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { MCP_REGISTRY_PATH, resolveProject } from './mcp-registry.js';
import { watchUpstream } from './upstream-watcher.js';
import { readMcpToken } from './mcp-auth.js';
import { stripProjectId, TOOL_CATALOG } from './tool-catalog.js';

/** The extension's version, set by esbuild. */
declare const __QUERYMOAT_VERSION__: string | undefined;

interface Upstream {
  port: number;
  projectId: string;
  workspacePath: string;
}

function parseArgs(): { project: string } {
  const argv = process.argv.slice(2);
  // QUERYDOCK_* are the names from before the rename; existing client configs may still set them.
  let project = process.env.QUERYMOAT_PROJECT || process.env.QUERYDOCK_PROJECT || process.cwd();
  for (let i = 0; i < argv.length; i++) {
    if ((argv[i] === '--project' || argv[i] === '-p') && argv[i + 1]) {
      project = argv[++i];
    }
  }
  return { project };
}

function findUpstream(project: string): Upstream | null {
  const rawPort = process.env.QUERYMOAT_PORT || process.env.QUERYDOCK_PORT;
  const envPort = rawPort ? Number(rawPort) : null;
  const entry = resolveProject(project);
  if (entry) {
    return { port: envPort || entry.port, projectId: entry.projectId, workspacePath: entry.workspacePath };
  }
  if (envPort) {
    // No registry entry but a port was given: let the extension resolve the
    // single active connection (ProjectRouter falls back to it).
    return { port: envPort, projectId: '', workspacePath: project };
  }
  return null;
}

function notRunningMessage(project: string): string {
  return (
    `QueryMoat is not running for "${project}". ` +
    `Open this project in VS Code with the QueryMoat extension enabled, then retry. ` +
    `(Registry: ${MCP_REGISTRY_PATH})`
  );
}

async function rpc(port: number, method: string, params: unknown, client = ''): Promise<any> {
  // Read on every call so "QueryMoat: Reset MCP Token" applies without restarting the agent.
  // Servers from before tokens ignore the header.
  const token = readMcpToken();
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      // Names the agent for QueryMoat's audit log.
      ...(client ? { 'x-querymoat-client': client } : {})
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params })
  });
  if (!res.ok) {
    const detail = await res
      .json()
      .then((b: any) => (typeof b?.error === 'string' ? `: ${b.error}` : ''))
      .catch(() => '');
    throw new Error(`QueryMoat HTTP server responded ${res.status}${detail}`);
  }
  const body = (await res.json()) as { result?: any; error?: { message: string } };
  if (body.error) {
    throw new Error(body.error.message);
  }
  return body.result;
}

/** Hide `projectId` from agents: the proxy injects it from the registry. */
async function main(): Promise<void> {
  const { project } = parseArgs();

  const server = new Server(
    { name: 'querymoat-mcp', version: typeof __QUERYMOAT_VERSION__ === 'string' ? __QUERYMOAT_VERSION__ : '0.0.0' },
    // listChanged: the set of tools we advertise depends on whether the extension
    // is running for this project, which can change while we are connected.
    { capabilities: { tools: { listChanged: true } } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const up = findUpstream(project);
    if (!up) {
      // The extension isn't running for this project: still list every tool, so clients and
      // directories see what QueryMoat offers, plus a status tool that says what to do.
      // Calls answer with the same instructions until the extension starts.
      return {
        tools: [
          ...TOOL_CATALOG,
          {
            name: 'querymoat-status',
            description:
              'Reports whether QueryMoat is running for this project and, if not, how to start it (open the project in an editor with the QueryMoat extension).',
            inputSchema: { type: 'object', properties: {} },
            annotations: { title: 'QueryMoat status', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
          }
        ]
      };
    }
    const result = await rpc(up.port, 'tools/list', {});
    const tools = (result?.tools || []).map((t: any) => ({
      ...t,
      inputSchema: stripProjectId(t.inputSchema)
    }));
    return { tools };
  });

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const up = findUpstream(project);
    if (!up || req.params.name === 'querymoat-status') {
      return {
        content: [{ type: 'text', text: up ? 'QueryMoat is running.' : notRunningMessage(project) }],
        isError: !up
      };
    }
    const args = { ...(req.params.arguments || {}) } as Record<string, unknown>;
    if (!args.projectId && up.projectId) {
      args.projectId = up.projectId;
    }
    try {
      const info = server.getClientVersion();
      // Header values must be printable ASCII; client names are user-controlled.
      const client = info ? `${info.name} ${info.version}`.replace(/[^\x20-\x7e]/g, '?').trim().slice(0, 120) : '';
      return await rpc(up.port, 'tools/call', { name: req.params.name, arguments: args }, client);
    } catch (err) {
      const msg = (err as Error).message;
      const hint = /ECONNREFUSED|fetch failed/i.test(msg) ? ` ${notRunningMessage(project)}` : '';
      return { content: [{ type: 'text', text: `${msg}${hint}` }], isError: true };
    }
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
  watchUpstream({
    signature: () => {
      const up = findUpstream(project);
      return up ? `${up.port}:${up.projectId}` : 'none';
    },
    onChange: () => {
      void server.sendToolListChanged().catch(() => {
        /* client is gone or refuses notifications; nothing to do */
      });
    }
  });
}

main().catch((err) => {
  process.stderr.write(`QueryMoat MCP server failed: ${(err as Error).message}\n`);
  process.exit(1);
});
