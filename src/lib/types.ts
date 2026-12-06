import { z } from "zod";

export const ROLES = ["user", "app", "subsystem", "external", "storage", "ops"] as const;
export type Role = (typeof ROLES)[number];

/** Limits that keep text inside the fixed 220x64 boxes (Excalifont is ~0.55em per char). */
export const LIMITS = { name: 16, description: 23, stepLabel: 30, boundaryLabel: 40, title: 60 } as const;

export const ComponentSchema = z.object({
  id: z.string().describe("Short unique kebab-case id, e.g. 'api-server'"),
  name: z.string().describe("Display name, at most 16 characters, e.g. 'Next.js API'"),
  description: z.string().describe("What it does, at most 5 words and 23 characters"),
  role: z
    .enum(ROLES)
    .describe(
      "user = human actor; app = the main application code; subsystem = a supporting internal service/worker/module; external = third-party service or API; storage = database/cache/queue/bucket; ops = CI/CD, monitoring, registry, IaC (shown in a separate strip)",
    ),
  where: z.string().describe("Where it runs, e.g. 'AWS · EC2 · Docker Compose', 'User browser', 'Third-party SaaS'"),
  evidence: z.string().describe("Repo file path(s) that show this component; empty string if it is a guess"),
  guess: z.boolean().describe("true only if you inferred this and the code does not directly show it"),
});

export const StepSchema = z.object({
  n: z.number().int().describe("1-based position in the story"),
  from: z.string().describe("id of the source component"),
  to: z.string().describe("id of the target component"),
  label: z.string().describe("2-4 word verb phrase, e.g. 'send chat message'"),
  style: z.enum(["solid", "dashed"]).describe("solid = main request/data path; dashed = optional, live or side connection"),
  twoWay: z.boolean().describe("true only for a genuinely two-way exchange such as a websocket"),
});

export const BoundarySchema = z.object({
  label: z.string().describe("e.g. 'AWS' or 'Amazon EC2 · Docker Compose'"),
  contains: z.array(z.string()).describe("ids of components that sit DIRECTLY inside this boundary (not inside a child boundary)"),
  inside: z.string().describe("label of the parent boundary, or empty string for a top-level boundary"),
});

export const PlanSchema = z.object({
  topic: z.string().describe("kebab-case slug for the file name, e.g. 'chat-message'"),
  title: z.string().describe("The question as a diagram title, at most 60 characters"),
  components: z.array(ComponentSchema),
  steps: z.array(StepSchema),
  boundaries: z.array(BoundarySchema),
  summary: z.array(z.string()).describe("3-5 short plain-language lines telling the flow"),
});

export type PlanComponent = z.infer<typeof ComponentSchema>;
export type PlanStep = z.infer<typeof StepSchema>;
export type PlanBoundary = z.infer<typeof BoundarySchema>;
export type Plan = z.infer<typeof PlanSchema>;

export interface RepoMeta {
  owner: string;
  repo: string;
  branch: string;
  description: string;
  isPrivate: boolean;
  filesRead: string[];
  totalFiles: number;
  /** files not read, by plain-language reason */
  skipped: { generated: number; tests: number; other: number };
  treeTruncated: boolean;
  chars: number;
  /** git tree id of the commit we read; identifies the exact repo state */
  treeSha?: string;
}
