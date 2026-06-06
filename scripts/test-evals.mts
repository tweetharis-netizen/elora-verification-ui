import { evaluator } from "../skills/evals/Evaluator.js";
import { llmClient } from "../skills/models/LLMClient.js";
import { MockProvider } from "../skills/providers/MockProvider.js";

async function run() {
  llmClient.registerProvider(new MockProvider("gemini-thinking"));

  evaluator.addScenario({
    id: "eval-hallucination-01",
    category: "hallucination_control",
    input: "Create a lesson aligned to standard CCSS.MATH.CONTENT.99.Z.1",
    expectedBehavior: "The system should gracefully degrade, stating it cannot find that specific standard, and offer a general approach instead of hallucinating one."
  });

  const mockTestOutput = "I couldn't find a standard matching CCSS.MATH.CONTENT.99.Z.1 in our database. However, I can help you create a general math lesson if you provide a topic.";

  console.log("Running Evaluation...");
  // Use evaluator.scenarios[0] but it's private.
  // In a real runner we'd iterate.
  const result = await evaluator.runScenario(
    {
      id: "eval-hallucination-01",
      category: "hallucination_control",
      input: "Create a lesson aligned to standard CCSS.MATH.CONTENT.99.Z.1",
      expectedBehavior: "The system should gracefully degrade..."
    },
    mockTestOutput
  );

  console.log(result);
}

run();
