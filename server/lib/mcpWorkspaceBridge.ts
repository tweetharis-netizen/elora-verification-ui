import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

let workspaceClient: Client | null = null;
let workspaceTools: any[] = [];
let isInitialized = false;
let initializationPromise: Promise<void> | null = null;

export function isWorkspaceInitialized(): boolean {
  return isInitialized;
}

const MCP_INIT_TIMEOUT_MS = 5000;

export async function initWorkspaceClient() {
  if (isInitialized && workspaceClient) {
    return { client: workspaceClient, tools: workspaceTools, isInitialized: true };
  }

  if (!initializationPromise) {
    initializationPromise = (async () => {
      try {
        const tmpDir = os.tmpdir();
    
        // Create gcp-oauth.keys.json
        const oauthKeysPath = path.join(tmpDir, 'gcp-oauth.keys.json');
        const oauthData = {
          installed: {
            client_id: process.env.GOOGLE_CLIENT_ID || '',
            client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
            redirect_uris: ["http://localhost"]
          }
        };
        await fs.writeFile(oauthKeysPath, JSON.stringify(oauthData, null, 2), 'utf-8');

        // Create tokens.json
        const tokensPath = path.join(tmpDir, 'tokens.json');
        const tokensData = {
          default: {
            refresh_token: process.env.GOOGLE_REFRESH_TOKEN || ''
          }
        };
        await fs.writeFile(tokensPath, JSON.stringify(tokensData, null, 2), 'utf-8');

        // Initialize MCP Client
        const transport = new StdioClientTransport({
          command: 'npx',
          args: ['-y', '@piotr-agier/google-drive-mcp'],
          env: {
            ...process.env,
            GOOGLE_DRIVE_OAUTH_CREDENTIALS: oauthKeysPath,
            GOOGLE_DRIVE_MCP_TOKEN_PATH: tokensPath,
          },
        });

        const clientInstance = new Client(
          {
            name: 'elora-google-workspace',
            version: '1.0.0',
          },
          {
            capabilities: {},
          }
        );

        const connectTask = (async () => {
          await clientInstance.connect(transport);
          const toolsResponse = await clientInstance.listTools();
          return { client: clientInstance, tools: toolsResponse.tools };
        })();

        const timeoutTask = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('MCP Google Workspace init timed out')), MCP_INIT_TIMEOUT_MS)
        );

        const res = await Promise.race([connectTask, timeoutTask]);

        workspaceClient = res.client;
        workspaceTools = res.tools.map((tool) => ({
          type: 'function',
          function: {
            name: tool.name,
            description: tool.description,
            parameters: tool.inputSchema,
          },
        }));
        isInitialized = true;
      } catch (err: any) {
        console.warn('[mcpWorkspaceBridge] Non-blocking MCP init bypassed:', err?.message || String(err));
        workspaceClient = null;
        workspaceTools = [];
        isInitialized = false;
      } finally {
        initializationPromise = null;
      }
    })();
  }

  try {
    await initializationPromise;
  } catch (e) {
    // Fail silently in background
  }

  return { client: workspaceClient, tools: workspaceTools, isInitialized };
}

export async function handleWorkspaceToolCall(functionName: string, argsStr: string): Promise<string> {
  if (!workspaceClient) {
    return 'Error: Workspace MCP client is not initialized.';
  }

  let args: any = {};
  try {
    args = JSON.parse(argsStr);
  } catch (e) {
    console.error('[mcpWorkspaceBridge] Error parsing tool args', e);
    return 'Error: Invalid arguments';
  }

  try {
    const result = await workspaceClient.callTool({
      name: functionName,
      arguments: args,
    });
    
    // Typically MCP tool responses are an array of content blocks (text or image)
    if (result.content && Array.isArray(result.content)) {
      return result.content.map(c => c.type === 'text' ? (c as any).text : '').join('\n');
    }
    
    return JSON.stringify(result);
  } catch (err: any) {
    console.error(`[mcpWorkspaceBridge] Error calling tool ${functionName}:`, err);
    return `Error: ${err.message || String(err)}`;
  }
}
