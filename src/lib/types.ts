export interface RepoRef {
  owner: string;
  name: string;
}

export interface TreeEntry {
  path: string;
  type: 'blob' | 'tree';
  size: number;
}

export interface RepoMeta {
  fullName: string;
  owner: string;
  name: string;
  description: string;
  htmlUrl: string;
  homepage: string;
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number;
  defaultBranch: string;
  license: string | null;
  topics: string[];
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
  sizeKb: number;
  archived: boolean;
  isFork: boolean;
  ownerAvatar: string;
  ownerType: string;
  language: string | null;
}

export interface Contributor {
  login: string;
  contributions: number;
  avatar: string;
}

export interface CommitInfo {
  date: string;
  message: string;
  author: string;
}

export interface SimilarRepo {
  fullName: string;
  description: string;
  stars: number;
  forks: number;
  language: string | null;
  pushedAt: string;
  openIssues: number;
  license: string | null;
  topics: string[];
  htmlUrl: string;
  ownerAvatar: string;
}

export interface RepoBundle {
  fetchedAt: number;
  source: 'proxy' | 'direct' | 'demo';
  meta: RepoMeta;
  languages: Record<string, number>;
  contributorCount: number;
  contributorCountIsLowerBound: boolean;
  contributors: Contributor[];
  tree: TreeEntry[];
  treeTruncated: boolean;
  readme: string;
  readmePath: string | null;
  manifests: Record<string, string>;
  commits: CommitInfo[];
  similar: SimilarRepo[];
}

export type TechCategory =
  | 'Language'
  | 'Frontend'
  | 'Backend'
  | 'Database'
  | 'AI/ML'
  | 'Mobile'
  | 'Desktop'
  | 'Testing'
  | 'DevOps'
  | 'Tooling'
  | 'Data';

export interface Tech {
  name: string;
  category: TechCategory;
  evidence: string;
  docs?: string;
}

export type LayerKind =
  | 'client'
  | 'api'
  | 'core'
  | 'data'
  | 'ml'
  | 'cli'
  | 'infra'
  | 'tests'
  | 'docs'
  | 'external';

export interface ArchNode {
  id: string;
  kind: LayerKind;
  label: string;
  description: string;
  paths: string[];
  techs: string[];
  fileCount: number;
}

export interface ArchEdge {
  from: string;
  to: string;
  label: string;
}

export interface ModuleStat {
  path: string;
  files: number;
  bytes: number;
  share: number;
  role: string;
}

export interface ScoreFactor {
  label: string;
  value: string;
  points: number;
  max: number;
  note: string;
}

export interface HealthCheck {
  id: string;
  label: string;
  ok: boolean;
  weight: number;
  tip: string;
  fix: string;
}

export type Level = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';

export interface Idea {
  title: string;
  detail: string;
  tag?: string;
}

export interface Improvement {
  title: string;
  detail: string;
  impact: 'high' | 'medium' | 'low';
}

export interface Skill {
  name: string;
  level: 'basic' | 'intermediate' | 'advanced';
  why: string;
}

export interface RoadmapPhase {
  phase: string;
  goal: string;
  steps: string[];
  resources?: { label: string; url: string }[];
}

export interface KeyFile {
  path: string;
  reason: string;
}

export interface Comparison {
  repo: string;
  difference: string;
}

export interface Insights {
  summary: string;
  purpose: string;
  audience: string;
  eli5: string;
  keyFeatures: string[];
  howItWorks: string[];
  architectureNarrative: string;
  featureSuggestions: Idea[];
  uniqueIdeas: Idea[];
  improvements: Improvement[];
  skills: Skill[];
  learningPath: RoadmapPhase[];
  fyp: { score: number; verdict: string; rationale: string; extensions: string[] };
  comparisons: Comparison[];
}

export interface Analysis {
  version: number;
  ref: RepoRef;
  generatedAt: number;
  repoType: string;
  techs: Tech[];
  arch: { nodes: ArchNode[]; edges: ArchEdge[] };
  modules: ModuleStat[];
  complexity: { score: number; level: Level; factors: ScoreFactor[]; blurb: string };
  health: { score: number; checks: HealthCheck[] };
  activity: { weekly: number[]; lastCommitDays: number | null; label: string };
  busFactor: number;
  dna: { axis: string; value: number }[];
  keyFiles: KeyFile[];
  stats: { files: number; dirs: number; codeBytes: number; depth: number; deps: number; testFiles: number };
  runCommands: string[];
  insights: Insights;
  aiProvider: string | null;
  aiError: string | null;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** What the UI renders and what gets cached / saved. */
export interface Report {
  key: string;
  meta: RepoMeta;
  languages: Record<string, number>;
  contributorCount: number;
  contributorCountIsLowerBound: boolean;
  contributors: Contributor[];
  commits: CommitInfo[];
  similar: SimilarRepo[];
  analysis: Analysis;
  digest: string;
  paths: string[];
  readme: string;
  treeTruncated: boolean;
  source: RepoBundle['source'];
  fetchedAt: number;
}
