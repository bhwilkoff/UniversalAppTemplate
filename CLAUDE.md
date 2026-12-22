@AGENTS.md
@docs/AGENT-RULES.md

## Claude Code

Both files above load every session. Edit those, not this one; only notes
for Claude Code alone belong here.

- **Skills** live in `.claude/skills/` and load on their own. Invoke one
  by name when its description matches.
- **Memory** is `~/.claude/projects/<repo>/memory/`, with `MEMORY.md` as
  its index.
- **Verifying a picture**: render to PNG and `Read` it.
