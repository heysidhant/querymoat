import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { QUERYMOAT_HOME } from './mcp-registry.js';

/**
 * The MCP server's access token, shared by the extension (which checks it) and the stdio proxy
 * (which sends it).
 *
 * One token per machine, kept in a file only the user can read, and reused across editor
 * restarts so copied HTTP configs keep working. It stops callers that can reach 127.0.0.1 but
 * not this file: other users on the machine, containers sharing the host network, and local
 * apps tricked into sending requests (SSRF). It does not stop a program running as the user,
 * which can read the file like the proxy does.
 */
export const MCP_TOKEN_PATH = path.join(QUERYMOAT_HOME, 'mcp-token');

function newToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function writeToken(file: string, token: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // Written to a temp file and renamed, so a proxy reading at that moment never sees half a token.
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, token + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** The token, or undefined when none was created yet or the file can't be read. */
export function readMcpToken(file: string = MCP_TOKEN_PATH): string | undefined {
  try {
    const token = fs.readFileSync(file, 'utf8').trim();
    return token || undefined;
  } catch {
    return undefined;
  }
}

/** Returns the existing token, creating one on first use. */
export function ensureMcpToken(file: string = MCP_TOKEN_PATH): string {
  const existing = readMcpToken(file);
  if (existing) return existing;
  const token = newToken();
  writeToken(file, token);
  return token;
}

/** Replaces the token; callers using the old one are refused from now on. */
export function resetMcpToken(file: string = MCP_TOKEN_PATH): string {
  const token = newToken();
  writeToken(file, token);
  return token;
}

/** Whether an Authorization header carries the token. Compares in constant time. */
export function bearerMatches(header: string | string[] | undefined, token: string): boolean {
  if (typeof header !== 'string') return false;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match) return false;
  // Hashing first gives equal lengths, which timingSafeEqual requires, without leaking the length.
  const digest = (s: string) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(digest(match[1]), digest(token));
}
