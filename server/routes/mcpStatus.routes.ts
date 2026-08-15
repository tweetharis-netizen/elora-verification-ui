/**
 * MCP Status Monitoring Endpoint
 * 
 * Provides internal diagnostics and health status for all MCP connections.
 * Useful for monitoring backend stability and debugging connection issues.
 * 
 * Usage:
 * - GET /api/internal/mcp/status → Returns health status of all MCP connections
 */

import { Router, Response } from 'express';
import { AuthRequest } from '../middleware/auth.js';
import { getWorkspaceConnectionStatus } from '../lib/mcpWorkspaceBridge.js';
import { getMemoryBridgeStatus } from '../lib/mcpMemoryBridge.js';

const router = Router();

/**
 * GET /api/internal/mcp/status
 * 
 * Returns comprehensive health status of all MCP connections.
 * Requires authentication (admin or internal use only).
 */
router.get('/status', (req: AuthRequest, res: Response) => {
  try {
    // Could add role check: if (req.user?.role !== 'admin') return res.status(403).json(...)
    
    const mcpStatus = {
      timestamp: new Date().toISOString(),
      connections: {
        workspace: getWorkspaceConnectionStatus(),
        memory: getMemoryBridgeStatus(),
      },
      metadata: {
        nodeVersion: process.version,
        environment: process.env.NODE_ENV || 'development',
        uptime: process.uptime(),
      },
    };
    
    res.status(200).json(mcpStatus);
  } catch (error) {
    console.error('[mcpStatus] Error getting status:', error);
    res.status(500).json({
      error: 'Failed to retrieve MCP status',
      message: error instanceof Error ? error.message : String(error),
    });
  }
});

/**
 * GET /api/internal/mcp/health
 * 
 * Simple health check (200 OK if all connections healthy)
 */
router.get('/health', (req: AuthRequest, res: Response) => {
  try {
    const workspace = getWorkspaceConnectionStatus() as any;
    const memory = getMemoryBridgeStatus() as any;
    
    const allHealthy = workspace.isHealthy && memory.isHealthy;
    
    if (allHealthy) {
      res.status(200).json({ status: 'healthy', message: 'All MCP connections operational' });
    } else {
      res.status(503).json({
        status: 'degraded',
        message: 'One or more MCP connections experiencing issues',
        details: { workspace, memory },
      });
    }
  } catch (error) {
    res.status(500).json({ status: 'error', message: String(error) });
  }
});

export default router;
