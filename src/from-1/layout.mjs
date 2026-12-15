// The layout of a folder of 1.5.3 that the converter knows: the mark of a generated file, the files of the old
// program, and the paths of agents, skills, tool sheets, the route tests and the documents of the work (program
// Annex A.1).

export const GENERATED_MARK = 'BASE:generated';
// The head texts that the bootstrap of 1.5.3 generated at the root, one per harness, each holding the mark: the root
// of 2.0 takes their place (program 9.2, The root).
export const HEAD_TEXTS = ['.cursor/rules/assistant.mdc', 'AGENTS.md', 'BASE_BOOTSTRAP.md', 'CLAUDE.md'];
export const OLD_CONFIG_FILES = ['base.config.json', 'base.manifest.json', 'base.schema.json', 'base.workspace.json'];
export const ROUTE_TESTS = '.ai/routing/route-tests.json';

export const AGENT_RE = /^\.ai\/agents\/([^/]+)\/AGENT\.md$/;
export const PROCESS_RE = /^\.ai\/agents\/([^/]+)\/skills\/processes\/([^/]+)\/SKILL\.md$/;
export const COMPETENCE_RE = /^\.ai\/agents\/([^/]+)\/skills\/competences\/([^/]+)\/SKILL\.md$/;
export const SKILL_RE = /^\.ai\/agents\/([^/]+)\/skills\/(processes|competences)\/([^/]+)\/SKILL\.md$/;
export const TOOL_SHEET_RE = /^\.ai\/agents\/([^/]+)\/tools\/([^/]+)\.md$/;
export const BELOW_AGENT_RE = /^\.ai\/agents\/([^/]+)\/(.+)$/;
// An agent folder whose name starts with `_` is a scaffold that 1.5.3 copied to make an agent (`_template`): no
// request reached it and the old program read none of its files as a resource.
export const SCAFFOLD_RE = /^\.ai\/agents\/_[^/]*\//;
// The maps that 1.5.3 generated from the folder: the map of an agent's processes, and the map of the routing. A link
// to one leads, in 2.0, to what the map listed: the face of the part, or the root's.
export const AGENT_MAP_RE = /^\.ai\/agents\/([^/]+)\/index\.md$/;
export const ROUTING_MAP = '.ai/routing/index.md';
export const JOURNAL_RE = /^\.ai\/(journal|feedback)\/(.+)$/;
export const SCENARIOS_RE = /^\.ai\/experiments\/scenarios\/(.+)$/;
