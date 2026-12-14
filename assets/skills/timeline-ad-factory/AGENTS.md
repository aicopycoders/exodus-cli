# Agent instructions (Codex)

In an Exodus workspace, follow **Timeline routing** in the workspace root `AGENTS.md` before running any scripts.

1. Read `timeline-ad-factory/SKILL.md` in full and follow it exactly, stage by stage.
2. Read each `timeline-ad-factory/reference/*.md` file at the stage where SKILL.md tells you to.
3. Run the Python scripts with `python3` from the project's top folder, e.g. `python3 timeline-ad-factory/scripts/gen_vo.py projects/<name>`. Run paid render scripts in the background and wait for them to finish so a foreground timeout never causes a duplicate paid run.
4. Stop at every gate marked STOP, show the price ceiling, and wait for the user's explicit approval before spending money.
