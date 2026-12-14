# Repository guidance

## Before making changes

- Read the [documentation index](docs/README.md), the [contribution workflow](CONTRIBUTING.md), and the documents relevant to the task.
- Check Git status and branch history. Verify prerequisite merges when applicable and preserve existing work.
- Keep each task focused and each proposed commit independently reviewable. Group related commits on a short branch such as `feat/home_page`. Aim for three to five commits per branch.
- Propose dependency additions and versions before installing. Keep commands compatible with PowerShell and Linux. Prefer local development without paid services.

## Before handing work back

- Run the checks relevant to the change and report actual results and any checks that could not run.
- Review the diff for scope, secrets, generated files, and accidental edits. Update affected shared docs and use an ADR for durable architecture decisions. Mark planned or proposed work explicitly.
- Give the user a point-by-point summary of completed work, checks, and files to review. Suggest a one-line past-tense Conventional Commit subject.
- Wait for the user's explicit approval before staging files for an agent-made commit or creating that commit. When starting the next phase, commit the previous reviewed batch first if the user explicitly asks. Use their supplied message or the suggested one-line subject. Scope the commit to the approved changes. Commit approval does not authorize pushing, opening a PR, merging, or rewriting history.
- Propose a short past-tense PR title. After five commits, draft simple past-tense bullets describing the changes and checks across the branch. See [PR guidance](CONTRIBUTING.md).

## Project constraints

- Use strict TypeScript, enforce tenant scope at data access boundaries, and keep the execution engine independent of frontend packages.
- Follow [Indus v1.0](docs/design/DESIGN-SYSTEM.md) and its [approved tokens](docs/design/DESIGN-TOKENS.json). Default to Indus Dark and support Light, Dark, and System. Target WCAG 2.2 AA.
- Preserve [Figma references](docs/design/FIGMA-REFERENCES.md). Figma color migration remains pending. Use the repository tokens for implementation colors.
- Keep personal notes and disposable drafts in `docs/local/`. Keep credentials, private customer or employer material, and dotenv secrets out of Git.
