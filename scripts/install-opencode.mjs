import { cpSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));

function parseArgs(argv) {
  let project = null;
  let global = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--global") {
      global = true;
    } else if (arg === "--project") {
      project = argv[index + 1];
      index += 1;
    } else if (arg.startsWith("--project=")) {
      project = arg.slice("--project=".length);
    } else if (!arg.startsWith("-") && project === null) {
      project = arg;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (project && global) throw new Error("Use either --project or --global, not both.");
  if (project === "") throw new Error("--project needs a directory.");
  return { project, global };
}

function ensureGitignore(projectRoot) {
  const path = join(projectRoot, ".gitignore");
  const entry = ".config/tickety/";
  const content = existsSync(path) ? readFileSync(path, "utf8") : "";
  const lines = content.split(/\r?\n/).map((line) => line.trim());

  if (lines.includes(entry) || lines.includes(".config/tickety")) {
    return { path, added: false };
  }

  const separator = content === "" ? "" : content.endsWith("\n") ? "\n" : "\n\n";
  writeFileSync(
    path,
    `${content}${separator}# Tickety tickets (local only, never commit)\n${entry}\n`,
    "utf8",
  );
  return { path, added: true };
}

let options;
try {
  options = parseArgs(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const projectRoot = options.project ? resolve(options.project) : null;
if (projectRoot) {
  if (!existsSync(projectRoot) || !statSync(projectRoot).isDirectory()) {
    console.error(`Project directory not found: ${projectRoot}`);
    process.exit(1);
  }
}

const globalConfig = process.env.OPENCODE_CONFIG_DIR ?? join(homedir(), ".config", "opencode");
const configDir = projectRoot ? join(projectRoot, ".opencode") : globalConfig;

const commandSource = join(repo, "opencode", "commands", "tickety.md");
const commandTarget = join(configDir, "commands", "tickety.md");
const skillSource = join(repo, "skills", "tickety");
const skillTarget = join(configDir, "skills", "tickety");

if (!existsSync(join(repo, "dist", "launch.js"))) {
  console.warn("dist/launch.js is missing. Run `npm run build` before using /tickety.");
}

mkdirSync(dirname(commandTarget), { recursive: true });
const template = readFileSync(commandSource, "utf8").replaceAll(
  "{{TICKETY_HOME}}",
  repo.replaceAll("\\", "/").replace(/\/$/, ""),
);
writeFileSync(commandTarget, template, "utf8");

cpSync(skillSource, skillTarget, { recursive: true, force: true });

if (projectRoot) {
  const gitignore = ensureGitignore(projectRoot);
  console.log("Installed project-local Tickety skill and command");
  console.log(`  Project    ${projectRoot}`);
  console.log(`  Command    ${commandTarget}`);
  console.log(`  Skill      ${skillTarget}`);
  console.log(`  Gitignore  ${gitignore.added ? "added .config/tickety/" : "already covers .config/tickety/"}`);
  console.log("Next: open this project in OpenCode and run /tickety.");
} else {
  console.log("Installed global Tickety skill and command");
  console.log(`  Command    ${commandTarget}`);
  console.log(`  Skill      ${skillTarget}`);
  console.log("Run /tickety in any OpenCode project to open its ticket viewer.");
}
