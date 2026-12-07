/**
 * The tools QueryMoat serves to agents, kept in the stdio server so it can list them even
 * when the extension isn't running for the project (directories such as Glama start the
 * server on its own to read its tools). Calls still need the extension.
 *
 * tool-catalog-data.ts is generated from the extension's real definitions; the test in
 * tests/unit/tool-catalog.test.ts fails when they drift. Regenerate with:
 *   UPDATE_TOOL_CATALOG=1 npx vitest run tests/unit/tool-catalog.test.ts
 */
import { TOOL_CATALOG_DATA } from './tool-catalog-data.js';

export interface CatalogTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export const TOOL_CATALOG: CatalogTool[] = TOOL_CATALOG_DATA as unknown as CatalogTool[];

/** The stdio server fills in projectId itself, so agents never see it. */
export function stripProjectId(schema: any): any {
  if (!schema || typeof schema !== 'object') return schema;
  const properties = { ...(schema.properties || {}) };
  delete properties.projectId;
  const required = Array.isArray(schema.required) ? schema.required.filter((r: string) => r !== 'projectId') : undefined;
  return { ...schema, properties, ...(required ? { required } : {}) };
}
