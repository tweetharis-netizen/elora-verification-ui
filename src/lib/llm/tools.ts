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

export const TOOL_REGISTRY_SCHEMAS = [getStudentProgressSchema, generateRubricSchema];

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

  throw new Error(`Unknown tool: ${name}`);
};
