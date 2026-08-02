import { getKnowledgeGraph, addEntityObservation } from '../services/memoryStore.js';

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

export async function handleMemoryToolCall(functionName: string, argsStr: string, defaultUserId?: string): Promise<string> {
  let args: any = {};
  try {
    args = JSON.parse(argsStr);
  } catch (e) {
    console.error('[mcpMemoryBridge] Error parsing tool args', e);
    return 'Error: Invalid arguments';
  }

  const userId = args.userId || defaultUserId;

  if (functionName === 'read_knowledge_graph') {
    const graph = await getKnowledgeGraph(userId);
    return graph ? graph : 'No observations found.';
  }

  if (functionName === 'create_entity_observation') {
    await addEntityObservation(userId, args.entityName, args.entityType, args.observation);
    return 'Observation saved successfully.';
  }

  return 'Error: Unknown function name';
}
