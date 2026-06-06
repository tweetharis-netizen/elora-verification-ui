import { vectorDB, contextInjector } from "../skills/rag/Retrieval.js";

async function run() {
  console.log("Searching for 4th grade math standard...");
  const results = await vectorDB.search({
    text: "fractions",
    filters: { collectionType: "standards", grade: "4" }
  });

  console.log(`Found ${results.length} results.`);

  const originalPrompt = "Create a lesson about fractions.";
  const injectedPrompt = contextInjector.inject(originalPrompt, results);

  console.log("\n--- Injected Prompt ---");
  console.log(injectedPrompt);
  console.log("-----------------------\n");
}

run();
