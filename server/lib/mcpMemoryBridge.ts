import { getKnowledgeGraph, addEntityObservation } from '../services/memoryStore.js';
import {
    initializeHealthState,
    executeWithRetry,
    recordSuccess,
    recordFailure,
    getConnectionStatus,
} from './mcpConnectionManager.js';

const CONNECTION_ID = 'memory-bridge-mcp';

export const memoryTools = [
  {
    type: 'function',
    function: {
      name: 'read_knowledge_graph',
      description: 'Reads the persistent knowledge graph containing accumulated insights about the user.',
      parameters: {
        type: 'object',
        properties: {
          userId: {
            type: 'string',
            description: 'The ID of the user whose knowledge graph to read. Leave empty for global knowledge.',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_entity_observation',
      description: 'Records a new insight or observation about a specific entity (like a student, concept, or topic). Use this to persist valuable learning profile information across sessions.',
      parameters: {
        type: 'object',
        properties: {
          userId: {
            type: 'string',
            description: 'The user ID the observation relates to. Leave empty for global.',
          },
          entityName: {
            type: 'string',
            description: 'The name of the entity being observed (e.g. "Math Frustrations", "Learning Style", or "Jane Doe").',
          },
          entityType: {
            type: 'string',
            description: 'The category or type of the entity (e.g. "concept", "student_profile", "topic").',
          },
          observation: {
            type: 'string',
            description: 'The concise, valuable insight to remember about this entity.',
          },
        },
        required: ['entityName', 'entityType', 'observation'],
      },
    },
  },
];

/**
 * Initialize memory bridge with health tracking
 */
export function initializeMemoryBridge(): void {
  initializeHealthState(CONNECTION_ID);
}

export async function handleMemoryToolCall(functionName: string, argsStr: string, defaultUserId?: string): Promise<string> {
  // Execute with retry logic for robustness
  return executeWithRetry(
    CONNECTION_ID,
    async () => {
      let args: any = {};
      try {
        args = JSON.parse(argsStr);
      } catch (e) {
        console.error('[mcpMemoryBridge] Error parsing tool args', e);
        recordFailure(CONNECTION_ID, e instanceof Error ? e : new Error(String(e)));
        return 'Error: Invalid arguments';
      }

      const userId = args.userId || defaultUserId;

      if (functionName === 'read_knowledge_graph') {
        try {
          const graph = await getKnowledgeGraph(userId);
          recordSuccess(CONNECTION_ID);
          return graph ? graph : 'No observations found.';
        } catch (error) {
          throw error;
        }
      }

      if (functionName === 'create_entity_observation') {
        try {
          await addEntityObservation(userId, args.entityName, args.entityType, args.observation);
          recordSuccess(CONNECTION_ID);
          return 'Observation saved successfully.';
        } catch (error) {
          throw error;
        }
      }

      return 'Error: Unknown function name';
    },
    `Memory tool: ${functionName}`
  ).catch(err => {
    console.error(`[mcpMemoryBridge] Error calling tool ${functionName}:`, err);
    return `Error: ${err.message || String(err)}`;
  });
}

/**
 * Get memory bridge connection status for monitoring
 */
export function getMemoryBridgeStatus(): object {
  return {
    ...getConnectionStatus(CONNECTION_ID),
    toolsAvailable: memoryTools.length,
    type: 'memory-bridge',
  };
}
