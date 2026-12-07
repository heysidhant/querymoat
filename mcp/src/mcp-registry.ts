import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Shared registry between the VS Code extension host (which runs the HTTP
 * MCP server) and the standalone stdio server (which proxies to it).
 *
 * File: ~/.querymoat/mcp.json
 * Shape: { "<workspacePath>": { "port": 42100, "projectId": "name-abcd1234", "updatedAt": "..." } }
 */
export interface McpRegistryEntry {
  port: number;
  projectId: string;
  updatedAt: string;
}

export type McpRegistry = Record<string, McpRegistryEntry>;

export const QUERYMOAT_HOME = path.join(os.homedir(), '.querymoat');
export const MCP_REGISTRY_PATH = path.join(QUERYMOAT_HOME, 'mcp.json');
export const MCP_SERVER_PATH = path.join(QUERYMOAT_HOME, 'mcp-server.js');
/** Where QueryDock (the name before QueryMoat) installed the server; AI client configs may still point here. */
export const LEGACY_MCP_SERVER_PATH = path.join(os.homedir(), '.querydock', 'mcp-server.js');
/** QueryDock's registry. Windows still running QueryDock register there until they reload into QueryMoat. */
export const LEGACY_MCP_REGISTRY_PATH = path.join(os.homedir(), '.querydock', 'mcp.json');

export function readRegistry(file: string = MCP_REGISTRY_PATH): McpRegistry {
  try {
    if (!fs.existsSync(file)) return {};
    return JSON.parse(fs.readFileSync(file, 'utf8')) as McpRegistry;
  } catch {
    return {};
  }
}

function writeRegistry(reg: McpRegistry): void {
  fs.mkdirSync(QUERYMOAT_HOME, { recursive: true });
  fs.writeFileSync(MCP_REGISTRY_PATH, JSON.stringify(reg, null, 2) + '\n', 'utf8');
}

export function registerProject(workspacePath: string, port: number, projectId: string): void {
  const reg = readRegistry();
  reg[normalize(workspacePath)] = { port, projectId, updatedAt: new Date().toISOString() };
  writeRegistry(reg);
}

export function unregisterProject(workspacePath: string): void {
  const reg = readRegistry();
  delete reg[normalize(workspacePath)];
  writeRegistry(reg);
}

/**
 * Finds the registry entry for a directory, walking up so that running from a
 * sub-folder of the workspace still resolves.
 */
export function resolveProject(startDir: string): (McpRegistryEntry & { workspacePath: string }) | null {
  // A project a still-open QueryDock window serves is only in QueryDock's registry; both
  // extensions speak the same proxy protocol, so fall back to it.
  return findInRegistry(readRegistry(), startDir) ?? findInRegistry(readRegistry(LEGACY_MCP_REGISTRY_PATH), startDir);
}

function findInRegistry(reg: McpRegistry, startDir: string): (McpRegistryEntry & { workspacePath: string }) | null {
  let dir = normalize(startDir);
  for (;;) {
    const entry = reg[dir];
    if (entry) return { ...entry, workspacePath: dir };
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

/**
 * Copies the bundled stdio server to ~/.querymoat/mcp-server.js and returns that path.
 *
 * The bundled copy lives in a versioned extension folder, so MCP client configs pointing at it
 * break on every update. The stable copy is refreshed on activation; it is written to a temp file
 * and renamed into place so a proxy starting at that moment never reads a partial file. When
 * several editors run different QueryMoat versions, the last one activated wins; the proxy
 * protocol is stable across versions.
 */
export function installStableServer(bundledPath: string): string {
  const bundled = fs.readFileSync(bundledPath);
  writeIfChanged(MCP_SERVER_PATH, bundled);
  // Keep configs written for QueryDock working: the refreshed copy reads the QueryMoat registry.
  // Only an existing legacy file is updated; nothing is created under ~/.querydock.
  if (fs.existsSync(LEGACY_MCP_SERVER_PATH)) {
    try {
      writeIfChanged(LEGACY_MCP_SERVER_PATH, bundled);
    } catch {
      /* best effort: the current path above is what new configs use */
    }
  }
  return MCP_SERVER_PATH;
}

function writeIfChanged(target: string, contents: Buffer): void {
  try {
    if (fs.readFileSync(target).equals(contents)) return;
  } catch {
    /* not installed yet */
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, contents, { mode: 0o755 });
  fs.renameSync(tmp, target);
}

function normalize(p: string): string {
  return path.resolve(p).replace(/[\\/]+$/, '');
}
