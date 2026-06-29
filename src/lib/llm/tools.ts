export const getStudentProgressSchema = {
  name: 'getStudentProgress',
  description: 'live telemetry tracking. TRIGGER: Invoke immediately when query requests specific metrics, completion rates, missing assignments, or tracking states for an individual student entity. <Partial_Data_Graceful_Degradation>If this tool returns a partial or empty data state (e.g., a null grades array or missing assignment metrics), never hallucinate numbers to finish a sentence and never leak syntax brackets like "[]". Gracefully omit the missing relationship and smooth it over conversationally: "Active tracking metrics are live, but historical session metrics haven\'t populated in this view yet."</Partial_Data_Graceful_Degradation>',
  parameters: {
    type: 'object',
    properties: {
      studentId: {
        type: 'string',
        description: 'The unique identifier for the student.',
      },
    },
    required: ['studentId'],
  },
};

export const generateRubricSchema = {
  name: 'generateRubric',
  description: 'Accepts criteria and returns a structured mock JSON rubric.',
  parameters: {
    type: 'object',
    properties: {
      criteria: {
        type: 'string',
        description: 'The grading criteria or topic for the rubric.',
      },
    },
    required: ['criteria'],
  },
};

export const getEntityContextSchema = {
  name: 'getEntityContext',
  description: 'Fetches the context or content of a mentioned entity (e.g., file, project, student) from the data registry.',
  parameters: {
    type: 'object',
    properties: {
      entityName: {
        type: 'string',
        description: 'The name of the entity being mentioned (e.g., Bio-Plastics Research Draft).',
      },
    },
    required: ['entityName'],
  },
};

export const differentiateAssignmentSchema = {
  name: 'differentiateAssignment',
  description: 'Differentiates an assignment for a specific level (Below Level, On Level, Above Level).',
  parameters: {
    type: 'object',
    properties: {
      level: {
        type: 'string',
        enum: ['Below Level', 'On Level', 'Above Level'],
        description: 'The target differentiation level.',
      },
      assignmentId: {
        type: 'string',
        description: 'The ID or name of the assignment to differentiate.',
      },
    },
    required: ['level', 'assignmentId'],
  },
};

export const searchLibrarySchema = {
  name: 'searchLibrary',
  description: 'semantic RAG lookup for external educational assets. TRIGGER: Invoke ONLY when a user explicitly requests resources, worksheets, videos, or templates on a specific academic topic.',
  parameters: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'The search query.',
      },
      contentTypes: {
        type: 'array',
        items: {
          type: 'string',
          enum: ['video', 'worksheet', 'assignment'],
        },
        description: 'The types of content to search for.',
      },
    },
    required: ['query', 'contentTypes'],
  },
};

export const contributeToLibrarySchema = {
  name: 'contributeToLibrary',
  description: 'Contributes new, shareable content into the shared Global Library database.',
  parameters: {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 'The content or description being contributed.',
      },
      type: {
        type: 'string',
        enum: ['video', 'worksheet', 'assignment'],
        description: 'The type of content being contributed.',
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description: 'Tags for categorizing the content.',
      },
    },
    required: ['content', 'type', 'tags'],
  },
};

export const TOOL_REGISTRY_SCHEMAS = [
  getStudentProgressSchema,
  generateRubricSchema,
  getEntityContextSchema,
  differentiateAssignmentSchema,
  searchLibrarySchema,
  contributeToLibrarySchema
];

import { getCurrentUser } from '../../services/dataService';

export const executeTool = async (name: string, args: Record<string, any>) => {
  const isFounder = getCurrentUser()?.email === 'tweetharis@gmail.com';

  if (name === 'getStudentProgress') {
    if (isFounder) {
      const mockStudents: Record<string, any> = {
        'Jordan Lee': { completionRate: 65, missingAssignments: ['Factorisation Worksheet'], recentGrades: ['C', 'C+', 'B-'] },
        'Aisha Rahman': { completionRate: 95, missingAssignments: [], recentGrades: ['A', 'A+', 'A'] },
        'Marcus Tan': { completionRate: 80, missingAssignments: ['Kinematics Lab'], recentGrades: ['B', 'B+', 'A-'] }
      };

      const studentData = mockStudents[args.studentId] || {
        completionRate: 85,
        missingAssignments: ['Math Worksheet 4', 'History Essay Draft'],
        recentGrades: ['A-', 'B+', 'A'],
      };

      return {
        status: 'success',
        data: {
          studentId: args.studentId,
          ...studentData
        }
      };
    }

    return {
      status: 'success',
      data: {
        studentId: args.studentId,
        completionRate: 85,
        missingAssignments: ['Math Worksheet 4', 'History Essay Draft'],
        recentGrades: ['A-', 'B+', 'A'],
      },
    };
  }

  if (name === 'generateRubric') {
    return {
      status: 'success',
      data: {
        criteria: args.criteria,
        rubric: [
          { level: 'Excellent', description: 'Meets all criteria with high quality.' },
          { level: 'Good', description: 'Meets most criteria.' },
          { level: 'Needs Improvement', description: 'Missing key elements.' },
        ],
      },
    };
  }

  if (name === 'getEntityContext') {
    const mockRegistry = [
      'workspace',
      'Bio-Plastics Research Draft',
      'Physics Lab Report',
      'Chemistry 101 Syllabus'
    ];
    
    // Remove the '@' if the LLM passes it
    const cleanEntityName = args.entityName.replace(/^@/, '');
    
    if (mockRegistry.includes(cleanEntityName)) {
      return {
        status: 'success',
        data: {
          entityName: cleanEntityName,
          context: `This is the injected context for ${cleanEntityName}.`
        }
      };
    } else {
      return {
        status: 'error',
        error: 'DATA_NOT_FOUND',
        message: `Entity ${cleanEntityName} not found in registry.`
      };
    }
  }

  if (name === 'differentiateAssignment') {
    return {
      status: 'success',
      data: {
        level: args.level,
        assignmentId: args.assignmentId,
        content: `Here is the ${args.level} version of the assignment. It has been adjusted for complexity and scaffolding.`,
      },
    };
  }

  if (name === 'searchLibrary') {
    const query = args.query.toLowerCase();
    
    // Trigger "Honesty" fallback for unfindable queries
    if (query.includes('unfindable') || query.includes('nothing') || query.includes('empty')) {
      return {
        status: 'success',
        data: {
          results: [],
        },
      };
    }

    if (isFounder && (query.includes('factorisation') || query.includes('kinematics'))) {
      return {
        status: 'success',
        data: {
          results: [
            {
              id: 'lib_vid_founder',
              title: `Advanced ${args.query} Tutorial`,
              type: 'video',
              thumbnailUrl: 'https://images.unsplash.com/photo-1610484826967-09c5720778c7?w=300&q=80',
              description: `Deep dive into ${args.query} for Sec 3 students.`,
            },
            {
              id: 'lib_ws_founder',
              title: `${args.query} Mastery Worksheet`,
              type: 'worksheet',
              description: `High-quality curated questions for ${args.query}.`,
              preview: '1. Foundational problem.\n2. Application problem.\n3. Challenge problem.',
            }
          ].filter(r => args.contentTypes.includes(r.type)),
        },
      };
    }

    return {
      status: 'success',
      data: {
        results: [
          {
            id: 'lib_vid_123',
            title: `Understanding ${args.query}`,
            type: 'video',
            thumbnailUrl: 'https://images.unsplash.com/photo-1610484826967-09c5720778c7?w=300&q=80',
            description: 'A comprehensive video guide from the Global Library.',
          },
          {
            id: 'lib_ws_456',
            title: `${args.query} Practice Worksheet`,
            type: 'worksheet',
            description: 'Structured exercises with 10 questions.',
            preview: '1. Describe the main components of the topic.\n2. Apply the concept to a real-world scenario.',
          }
        ].filter(r => args.contentTypes.includes(r.type)),
      },
    };
  }

  if (name === 'contributeToLibrary') {
    return {
      status: 'success',
      data: {
        id: `lib_${args.type}_${Date.now()}`,
        message: 'Successfully contributed to the Global Library.',
        type: args.type,
        tags: args.tags,
      },
    };
  }

  throw new Error(`Unknown tool: ${name}`);
};
