# Contributing

## Branches and commits

Start from reviewed `main` or the verified prerequisite branch. Use a short branch name such as `feat/home_page`, `fix/run_status`, or `docs/project_guides`. Aim for three to five related commits on one branch. Keep small changes small when splitting them would add unnecessary commits.

Use one Conventional Commit subject in the past tense, such as `feat: added the home page` or `docs: organized project documentation`. Keep the subject focused on the completed change and omit the commit body.

The agent presents a point-by-point review summary and suggests a commit. Review the code and summary first. The agent may stage and commit the approved files once you explicitly confirm. If you request that commit when starting the next phase, the agent commits the reviewed batch before editing the next phase, using your message or the suggested subject. Pushing, opening a PR, merging, and rewriting history require separate authorization.

## Pull requests

Use a short past-tense title with the same style as the commit subject. After the branch reaches five commits, write the PR body as simple past-tense bullets that summarize the combined changes and verification. Describe outcomes and checks. Avoid repeating the commit list. For a shorter branch, leave the body empty unless the reviewer asks for details.

Example PR title: `feat: added the workflow list`

Example PR body after five commits:

- Added workflow search and status filtering.
- Handled loading and empty results.
- Verified the production build and keyboard navigation.

## Verification and documentation

Run checks relevant to the changed behavior and report which commands passed or could not run. Keep setup, architecture, security, and design docs in the repository when they help others build, review, or operate the project. Keep personal scratch notes and disposable drafts under the ignored `docs/local/` path. Record durable decisions in [ADRs](docs/adr/README.md). See the [documentation index](docs/README.md) and [agent instructions](AGENTS.md).
