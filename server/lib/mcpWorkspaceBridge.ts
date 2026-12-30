import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
    initializeHealthState,
    executeWithRetry,
    startHealthCheckLoop,
    recordSuccess,
    recordFailure,
    getConnectionStatus,
    cleanupHealthState,
} from './mcpConnectionManager.js';

let workspaceClient: Client | null = null;
let workspaceTools: any[] = [];
let isInitialized = false;
let initializationPromise: Promise<void> | null = null;
let healthCheckInterval: NodeJS.Timeout | null = null;
let transport: StdioClientTransport | null = null;

const CONNECTION_ID = 'google-workspace-mcp';
const MCP_INIT_TIMEOUT_MS = 5000;

export function isWorkspaceInitialized(): boolean {
  return isInitialized && !!workspaceClient;
}

export function isGoogleWorkspaceConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_REFRESH_TOKEN);
}

export function getActiveWorkspaceTools(): any[] {
  if (isInitialized && workspaceClient) {
    return workspaceTools;
  }
  return [];
}

/**
 * Health check function for MCP connection
 */
async function mcpHealthCheck(): Promise<boolean> {
  try {
    if (!workspaceClient) return false;
    
    // Simple ping using the existing listTools capability
    const toolsResponse = await workspaceClient.listTools();
    return !!toolsResponse && Array.isArray(toolsResponse.tools);
  } catch (error) {
    console.error('[mcpWorkspaceBridge] Health check failed:', error);
    return false;
  }
}

/**
 * Gracefully close workspace client and cleanup resources
 */
async function closeWorkspaceClient(): Promise<void> {
  try {
    if (healthCheckInterval) {
      clearInterval(healthCheckInterval);
      healthCheckInterval = null;
    }
    
    if (workspaceClient) {
      await workspaceClient.close?.();
      workspaceClient = null;
    }
    
    if (transport) {
      await transport.close?.();
      transport = null;
    }
    
    cleanupHealthState(CONNECTION_ID);
  } catch (err) {
    console.warn('[mcpWorkspaceBridge] Error closing connection:', err);
  }
}

export async function initWorkspaceClient() {
  if (!isGoogleWorkspaceConfigured()) {
    return { client: null, tools: [], isInitialized: false };
  }

  if (isInitialized && workspaceClient) {
    return { client: workspaceClient, tools: workspaceTools, isInitialized: true };
  }

  if (!initializationPromise) {
    initializationPromise = (async () => {
      try {
        // Initialize health tracking
        initializeHealthState(CONNECTION_ID);
        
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

        // Initialize MCP Client with retry logic
        transport = new StdioClientTransport({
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
          await clientInstance.connect(transport!);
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
        recordSuccess(CONNECTION_ID);
        
        // Start health check loop
        healthCheckInterval = startHealthCheckLoop(CONNECTION_ID, mcpHealthCheck);
        
        console.log(`[mcpWorkspaceBridge] Initialized successfully with ${workspaceTools.length} tools`);
      } catch (err: any) {
        console.warn('[mcpWorkspaceBridge] Non-blocking MCP init bypassed:', err?.message || String(err));
        recordFailure(CONNECTION_ID, err instanceof Error ? err : new Error(String(err)));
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

  // Execute with retry logic
  return executeWithRetry(
    CONNECTION_ID,
    async () => {
      const result = await workspaceClient!.callTool({
        name: functionName,
        arguments: args,
      });
      
      // Typically MCP tool responses are an array of content blocks (text or image)
      if (result.content && Array.isArray(result.content)) {
        return result.content.map(c => c.type === 'text' ? (c as any).text : '').join('\n');
      }
      
      return JSON.stringify(result);
    },
    `MCP tool: ${functionName}`
  ).catch(err => {
    console.error(`[mcpWorkspaceBridge] Error calling tool ${functionName}:`, err);
    return `Error: ${err.message || String(err)}`;
  });
}

/**
 * Get workspace connection status for monitoring
 */
export function getWorkspaceConnectionStatus(): object {
  return {
    ...getConnectionStatus(CONNECTION_ID),
    toolsAvailable: workspaceTools.length,
    clientInitialized: isInitialized,
  };
}
