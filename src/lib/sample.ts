import type { Plan } from "./types";

/** A made-up example (not a real repository) so the diagram step can be tried without any API key. */
export const SAMPLE_PLAN: Plan = {
  topic: "chat-message",
  title: "What happens when a user sends a chat message?",
  components: [
    { id: "user", name: "Customer", description: "Asks questions in chat", role: "user", where: "Browser", evidence: "", guess: false },
    { id: "web", name: "Next.js web app", description: "Chat UI and API routes", role: "app", where: "AWS · EC2 · Docker Compose", evidence: "app/api/chat/route.ts", guess: false },
    { id: "rag", name: "RAG pipeline", description: "Retrieves, then prompts", role: "subsystem", where: "AWS · EC2 · Docker Compose", evidence: "lib/rag.ts", guess: false },
    { id: "worker", name: "Embed worker", description: "Indexes new documents", role: "subsystem", where: "AWS · EC2 · Docker Compose", evidence: "worker/index.ts", guess: false },
    { id: "auth", name: "Auth0", description: "Signs users in", role: "external", where: "Third-party SaaS", evidence: "lib/auth.ts", guess: false },
    { id: "llm", name: "Claude API", description: "Writes the answer", role: "external", where: "Third-party SaaS", evidence: "lib/llm.ts", guess: false },
    { id: "pg", name: "Postgres", description: "Users and chat history", role: "storage", where: "AWS · RDS", evidence: "prisma/schema.prisma", guess: false },
    { id: "vec", name: "pgvector", description: "Document embeddings", role: "storage", where: "AWS · RDS", evidence: "prisma/schema.prisma", guess: false },
    { id: "s3", name: "S3 bucket", description: "Uploaded documents", role: "storage", where: "AWS · S3", evidence: "lib/storage.ts", guess: false },
    { id: "ci", name: "GitHub Actions", description: "Builds and deploys", role: "ops", where: "GitHub", evidence: ".github/workflows/deploy.yml", guess: false },
    { id: "ecr", name: "Amazon ECR", description: "Stores Docker images", role: "ops", where: "AWS", evidence: ".github/workflows/deploy.yml", guess: false },
    { id: "logs", name: "CloudWatch", description: "Logs and alarms", role: "ops", where: "AWS", evidence: "", guess: true },
  ],
  steps: [
    { n: 1, from: "user", to: "web", label: "send chat message", style: "solid", twoWay: false },
    { n: 2, from: "web", to: "auth", label: "verify session", style: "dashed", twoWay: false },
    { n: 3, from: "web", to: "rag", label: "forward question", style: "solid", twoWay: false },
    { n: 4, from: "rag", to: "vec", label: "search similar chunks", style: "solid", twoWay: false },
    { n: 5, from: "rag", to: "llm", label: "prompt with context", style: "solid", twoWay: false },
    { n: 6, from: "rag", to: "pg", label: "save chat turn", style: "solid", twoWay: false },
    { n: 7, from: "web", to: "user", label: "stream reply", style: "dashed", twoWay: false },
    { n: 8, from: "worker", to: "s3", label: "read new files", style: "dashed", twoWay: false },
    { n: 9, from: "worker", to: "vec", label: "write embeddings", style: "solid", twoWay: false },
    { n: 10, from: "ci", to: "ecr", label: "push image", style: "solid", twoWay: false },
    { n: 11, from: "ci", to: "web", label: "deploy containers", style: "dashed", twoWay: false },
    { n: 12, from: "web", to: "logs", label: "ship logs", style: "dashed", twoWay: false },
  ],
  boundaries: [
    { label: "AWS", contains: ["pg", "vec", "s3"], inside: "" },
    { label: "Amazon EC2 · Docker Compose", contains: ["web", "rag", "worker"], inside: "AWS" },
  ],
  summary: [
    "The customer sends a chat message to the Next.js app, which checks their session with Auth0.",
    "The app hands the question to the RAG pipeline, which finds similar document chunks in pgvector.",
    "The pipeline sends the question plus those chunks to the Claude API and saves the turn in Postgres.",
    "The answer streams back to the customer. A separate worker keeps the embeddings fresh from S3.",
  ],
};
