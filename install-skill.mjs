#!/usr/bin/env node
/**
 * Zero-dependency multi-agent skill installer for Review Studio.
 *
 * Usage:
 *   node install-skill.mjs                     # Auto-detect installed agents and link skill
 *   node install-skill.mjs --all               # Install for all supported agents
 *   node install-skill.mjs --targets=claude,cursor,codex,agents,gemini,windsurf,antigravity
 *   node install-skill.mjs --copy              # Copy files instead of symlink/junction
 *   node install-skill.mjs --uninstall         # Remove installed links/entries
 *   node install-skill.mjs --dry-run           # Preview actions without modifying disk
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const REPO_ROOT = __dirname;
const SKILLS_PARENT = path.join(REPO_ROOT, 'skills');
const SKILL_SRC = path.join(SKILLS_PARENT, 'review-studio');
const HOME = os.homedir();
const IS_WIN = process.platform === 'win32';

const TARGETS = {
  agents: {
    label: 'Universal Agent Skills (~/.agents/skills — OpenCode, Amp, Codex, Antigravity)',
    detectDir: path.join(HOME, '.agents'),
    destDir: path.join(HOME, '.agents', 'skills', 'review-studio'),
    kind: 'dir',
  },
  claude: {
    label: 'Claude Code (~/.claude/skills)',
    detectDir: path.join(HOME, '.claude'),
    destDir: path.join(HOME, '.claude', 'skills', 'review-studio'),
    kind: 'dir',
  },
  cursor: {
    label: 'Cursor (~/.cursor/skills)',
    detectDir: path.join(HOME, '.cursor'),
    destDir: path.join(HOME, '.cursor', 'skills', 'review-studio'),
    kind: 'dir',
  },
  codex: {
    label: 'OpenAI Codex CLI (~/.codex/skills)',
    detectDir: path.join(HOME, '.codex'),
    destDir: path.join(HOME, '.codex', 'skills', 'review-studio'),
    kind: 'dir',
  },
  gemini: {
    label: 'Gemini CLI (~/.gemini/skills)',
    detectDir: path.join(HOME, '.gemini'),
    destDir: path.join(HOME, '.gemini', 'skills', 'review-studio'),
    kind: 'dir',
  },
  windsurf: {
    label: 'Windsurf (~/.codeium/windsurf/skills)',
    detectDir: path.join(HOME, '.codeium', 'windsurf'),
    destDir: path.join(HOME, '.codeium', 'windsurf', 'skills', 'review-studio'),
    kind: 'dir',
  },
  antigravity: {
    label: 'Antigravity (~/.gemini/config/skills.json)',
    detectDir: path.join(HOME, '.gemini', 'config'),
    configFile: path.join(HOME, '.gemini', 'config', 'skills.json'),
    kind: 'antigravity-json',
  },
};

function parseArgs(argv) {
  const opts = {
    all: false,
    copy: false,
    uninstall: false,
    dryRun: false,
    targets: null,
    help: false,
  };
  for (const arg of argv) {
    if (arg === '--all') opts.all = true;
    else if (arg === '--copy') opts.copy = true;
    else if (arg === '--uninstall') opts.uninstall = true;
    else if (arg === '--dry-run') opts.dryRun = true;
    else if (arg === '-h' || arg === '--help') opts.help = true;
    else if (arg.startsWith('--targets=')) {
      opts.targets = arg
        .slice('--targets='.length)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    }
  }
  return opts;
}

function normalizeSlash(p) {
  return path.resolve(p).replace(/\\/g, '/');
}

function copyRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

function removeExisting(targetPath) {
  try {
    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink()) {
      fs.unlinkSync(targetPath);
    } else if (stat.isDirectory()) {
      fs.rmSync(targetPath, { recursive: true, force: true });
    } else {
      fs.unlinkSync(targetPath);
    }
    return true;
  } catch (err) {
    if (err.code === 'ENOENT') return false;
    throw err;
  }
}

function installDirTarget(name, cfg, opts) {
  const { destDir } = cfg;
  if (opts.uninstall) {
    if (opts.dryRun) {
      console.log(`[dry-run] remove ${destDir}`);
      return;
    }
    const removed = removeExisting(destDir);
    console.log(removed ? `[removed] ${name}: ${destDir}` : `[skip]    ${name}: not installed`);
    return;
  }

  if (opts.dryRun) {
    console.log(`[dry-run] ${opts.copy ? 'copy' : 'link'} ${name}: ${destDir} -> ${SKILL_SRC}`);
    return;
  }

  fs.mkdirSync(path.dirname(destDir), { recursive: true });
  removeExisting(destDir);

  if (opts.copy) {
    copyRecursive(SKILL_SRC, destDir);
    fs.writeFileSync(path.join(destDir, '.review-studio-root'), REPO_ROOT + '\n', 'utf8');
    console.log(`[copied]  ${name}: ${destDir}`);
    return;
  }

  try {
    fs.symlinkSync(SKILL_SRC, destDir, IS_WIN ? 'junction' : 'dir');
    console.log(`[linked]  ${name}: ${destDir} -> ${SKILL_SRC}`);
  } catch (err) {
    // Fallback to copy if symlinks are blocked on the system
    copyRecursive(SKILL_SRC, destDir);
    fs.writeFileSync(path.join(destDir, '.review-studio-root'), REPO_ROOT + '\n', 'utf8');
    console.log(`[copied]  ${name}: ${destDir} (symlink fallback: ${err.code || err.message})`);
  }
}

function installAntigravityJson(name, cfg, opts) {
  const { configFile } = cfg;
  const entryPath = normalizeSlash(SKILLS_PARENT);

  let data = { entries: [] };
  if (fs.existsSync(configFile)) {
    try {
      data = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      if (!Array.isArray(data.entries)) data.entries = [];
    } catch {
      console.error(`[error]   ${name}: could not parse ${configFile}`);
      return;
    }
  }

  const idx = data.entries.findIndex(
    (e) => e && typeof e.path === 'string' && normalizeSlash(e.path).toLowerCase() === entryPath.toLowerCase()
  );

  if (opts.uninstall) {
    if (idx === -1) {
      console.log(`[skip]    ${name}: not registered in ${configFile}`);
      return;
    }
    if (opts.dryRun) {
      console.log(`[dry-run] remove ${entryPath} from ${configFile}`);
      return;
    }
    data.entries.splice(idx, 1);
    fs.writeFileSync(configFile, JSON.stringify(data, null, 2) + '\n', 'utf8');
    console.log(`[removed] ${name}: unregistered from ${configFile}`);
    return;
  }

  if (idx !== -1) {
    console.log(`[ok]      ${name}: already registered in ${configFile}`);
    return;
  }

  if (opts.dryRun) {
    console.log(`[dry-run] register ${entryPath} in ${configFile}`);
    return;
  }

  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  data.entries.push({ path: entryPath });
  fs.writeFileSync(configFile, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(`[added]   ${name}: registered ${entryPath} in ${configFile}`);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`Review Studio Multi-Agent Skill Installer

Usage:
  node install-skill.mjs                  Auto-detect installed agents and link skill
  node install-skill.mjs --all            Install into all supported agent directories
  node install-skill.mjs --targets=a,b    Install only specific targets
  node install-skill.mjs --copy           Copy files instead of symlink/junction
  node install-skill.mjs --uninstall      Remove installed skill links/entries
  node install-skill.mjs --dry-run        Preview without writing changes

Supported targets:
${Object.entries(TARGETS)
  .map(([k, v]) => `  - ${k.padEnd(12)} ${v.label}`)
  .join('\n')}
`);
    process.exit(0);
  }

  if (!fs.existsSync(path.join(SKILL_SRC, 'SKILL.md'))) {
    console.error(`Error: Skill not found at ${SKILL_SRC}`);
    process.exit(1);
  }

  let selected = [];
  if (opts.targets) {
    for (const t of opts.targets) {
      if (!TARGETS[t]) {
        console.error(`Unknown target "${t}". Valid targets: ${Object.keys(TARGETS).join(', ')}`);
        process.exit(1);
      }
      selected.push(t);
    }
  } else if (opts.all) {
    selected = Object.keys(TARGETS);
  } else {
    selected = Object.entries(TARGETS)
      .filter(([, cfg]) => fs.existsSync(cfg.detectDir))
      .map(([k]) => k);
    if (selected.length === 0) {
      selected = ['agents'];
    }
  }

  console.log(`Review Studio root: ${REPO_ROOT}`);
  console.log(`Selected targets:   ${selected.join(', ')}\n`);

  for (const name of selected) {
    const cfg = TARGETS[name];
    if (cfg.kind === 'antigravity-json') installAntigravityJson(name, cfg, opts);
    else installDirTarget(name, cfg, opts);
  }

  console.log('\nDone! Restart or open a new session in your AI agent to pick up the review-studio skill.');
}

main();
