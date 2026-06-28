export const getStudentProgressSchema = {
  name: 'getStudentProgress',
  description: 'Fetches mock assignment completion stats for a specific student ID.',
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

export const TOOL_REGISTRY_SCHEMAS = [getStudentProgressSchema, generateRubricSchema, getEntityContextSchema, differentiateAssignmentSchema];

export const executeTool = async (name: string, args: Record<string, any>) => {
  if (name === 'getStudentProgress') {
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

  throw new Error(`Unknown tool: ${name}`);
};
