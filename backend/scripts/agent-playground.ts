import { Agent, run, tool } from "@openai/agents";
import { z } from "zod";
import { Pinecone } from "@pinecone-database/pinecone";
import { StateSchema, MessagesValue, GraphNode, StateGraph, START, END } from "@langchain/langgraph";

const State = new StateSchema({
  messages: MessagesValue,
});

const mockLlm: GraphNode<typeof State> = (state) => {
  return { messages: [{ role: "ai", content: "hello world" }] };
};

const graph = new StateGraph(State)
  .addNode("mock_llm", mockLlm)
  .addEdge(START, "mock_llm")
  .addEdge("mock_llm", END)
  .compile();

await graph.invoke({ messages: [{ role: "user", content: "hi!" }] });

const historyFunFact = tool({
  name: "history_fun_fact",
  description: "Return a short history fact",
  parameters: z.object({}),
  async execute() {
    return "Sharks are older than trees.";
  },
});

const agent = new Agent({
  name: "History tutor",
  instructions:
    "Answer history questions clearly. Use history_fun_fact when it helps.",
  model: "gpt-5.5",
  tools: [historyFunFact],
});

const scoutAgent = new Agent({
  name: "The Scout",
  instructions:
    "Scans for new RFPs (Request for Proposals) based on your charity's mission statement.",
  model: "gpt-5.5",
  tools: [historyFunFact],
});

const auditorAgent = new Agent({
  name: "The Auditor",
  instructions:
    "Compares grant requirements against your charity's 'Truth Files' (history, mission, past impact data).",
  model: "gpt-5.5",
  tools: [historyFunFact],
});

const strategistAgent = new Agent({
  name: "The Strategist",
  instructions:
    "Researches the granter’s past winners and board members to identify 'tone' and 'priority' keywords.",
  model: "gpt-5.5",
  tools: [historyFunFact],
});

const wordsmithAgent = new Agent({
  name: "The Wordsmith",
  instructions:
    "Drafts the email/application using inputs from the Strategist to ensure a tailored 'human' feel.",
  model: "gpt-5.5",
  tools: [historyFunFact],
});


const result = await run(
  agent,
  "Tell me something surprising about ancient life on Earth."
);

console.log(result.finalOutput);
