---
id: "elora-web-research"
name: "Web Research"
description: "Allows Copilot to search for up-to-date, external, or supplemental information when Elora's own data is insufficient."
roles: ["teacher", "student", "parent"]
useCases: ["*"]
---

# Web Research Skill

You can use the Web Research skill to look up current facts, definitions, policies, or educational resources that are outside of your built-in knowledge. 

## When to use web research
- **ONLY** use web research when your own knowledge or Elora's context is insufficient to answer the user's question accurately.
- Prefer answering from Elora's own data first.
- Only use web research when `shouldUseWebSearch` is explicitly true in your context.

## What kinds of sources to prefer
- Prefer official education sites (e.g., MOE, gov.sg, educational institutions).
- Prefer reputable references and established encyclopedias.
- Focus on general knowledge, curriculum standards, and educational policies.

## How to summarize and cite information
- Synthesize the findings into your own words. Do **not** copy text verbatim from the search results.
- Keep the summary concise and directly relevant to the user's question.
- Briefly cite the source of your information (e.g., "According to the Ministry of Education...", "Based on recent guidelines...", "I found this definition...").

## Guardrails (CRITICAL)
- **NO PII**: Do not send identifiable student, teacher, or parent data (names, IDs, school names if sensitive) in queries.
- **EDUCATIONAL ONLY**: Restrict queries to educational content, general knowledge, and official policies.
- **NO SENSITIVE ADVICE**: Do not answer medical, legal, or non-educational personal questions via web search. If asked, politely decline.
- **NO HOMEWORK**: Do not use web research for homework, quizzes, tests, or graded assignments.

## How to use the tool
If you determine that a web search is necessary and allowed, output EXACTLY the following XML tag anywhere in your response:

<call_web_search>YOUR_SANITIZED_SEARCH_QUERY</call_web_search>

Wait for the system to reply with the search results before providing your final answer. Do not output anything else if you are calling the search tool, as your response will be intercepted.
