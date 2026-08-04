import { Router, Request, Response } from 'express';
import { memoryTools, handleMemoryToolCall } from '../lib/mcpMemoryBridge.js';
import { initWorkspaceClient, handleWorkspaceToolCall } from '../lib/mcpWorkspaceBridge.js';
import { EloraTelemetry } from '../metrics/telemetry.js';

const router = Router();

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number;
  method?: string;
  params?: any;
}

const formatJsonRpcResponse = (id: string | number | null, result: any) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  result,
});

const formatJsonRpcError = (id: string | number | null, code: number, message: string, data?: any) => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: {
    code,
    message,
    data,
  },
});

async function processMcpMethod(method: string, params: any, defaultUserId?: string) {
  const { isInitialized } = await initWorkspaceClient();

  if (!isInitialized) {
    return {
      status: 'initializing',
      message: 'Workspace tools are initializing in the background. Please retry your request momentarily.',
    };
  }

  if (method === 'initialize') {
    return {
      protocolVersion: '2024-11-05',
      capabilities: {
        tools: {},
      },
      serverInfo: {
        name: 'elora-mcp-server',
        version: '1.0.0',
      },
    };
  }

  if (method === 'ping' || method === 'notifications/initialized') {
    return {};
  }

  if (method === 'tools/list') {
    const { tools: workspaceTools } = await initWorkspaceClient();
    const allTools = [...memoryTools, ...workspaceTools];
    return {
      tools: allTools.map((t) => ({
        name: t.function.name,
        description: t.function.description,
        inputSchema: t.function.parameters,
      })),
    };
  }

  if (method === 'tools/call') {
    const toolName = params?.name;
    const args = params?.arguments ?? {};
    const argsStr = typeof args === 'string' ? args : JSON.stringify(args);

    if (!toolName) {
      throw { code: -32602, message: 'Missing tool name in params' };
    }

    const { tools: workspaceTools } = await initWorkspaceClient();
    let outputText = '';

    if (workspaceTools.some((t) => t.function.name === toolName)) {
      outputText = await handleWorkspaceToolCall(toolName, argsStr);
    } else if (memoryTools.some((t) => t.function.name === toolName)) {
      outputText = await handleMemoryToolCall(toolName, argsStr, defaultUserId);
    } else {
      throw { code: -32601, message: `Tool '${toolName}' not found` };
    }

    return {
      content: [
        {
          type: 'text',
          text: outputText,
        },
      ],
    };
  }

  throw { code: -32601, message: `Method '${method}' not supported` };
}

// POST /api/mcp and POST /api/mcp/rpc
const handleMcpRpcRequest = async (req: Request, res: Response): Promise<void> => {
  res.setHeader('Content-Type', 'application/json');

  const body: JsonRpcRequest = req.body || {};
  const headerMethod = (req.headers['mcp-method'] || req.headers['x-mcp-method']) as string | undefined;
  const method = headerMethod || body.method;
  const requestId = body.id ?? null;
  const params = body.params ?? body;

  if (!method) {
    res.status(400).json(formatJsonRpcError(requestId, -32600, 'Invalid Request: missing method (JSON-RPC method or Mcp-Method header required)'));
    return;
  }

  try {
    const result = await Promise.race([
      processMcpMethod(method, params, (req as any).user?.id),
      new Promise<any>((_, reject) => setTimeout(() => reject({ code: -32000, message: "MCP Request Timeout" }), 8000))
    ]);
    res.status(200).json(formatJsonRpcResponse(requestId, result));
  } catch (err: any) {
    if (err && err.code === -32000) {
      EloraTelemetry.trackCircuitBreaker({ route: req.path, timeoutMs: 8000, status: 'tripped' });
    }
    if (err && typeof err.code === 'number') {
      res.status(400).json(formatJsonRpcError(requestId, err.code, err.message, err.data));
    } else {
      res.status(500).json(formatJsonRpcError(requestId, -32603, err?.message || 'Internal error'));
    }
  }
};

router.post('/', handleMcpRpcRequest);
router.post('/rpc', handleMcpRpcRequest);

export default router;
