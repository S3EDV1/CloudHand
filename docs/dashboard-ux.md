# MouseClick dashboard UX requirements

## Purpose

The dashboard is the control plane for a user's own cloud computer. It must make account ownership, selected GitHub identity, workspace lifecycle, and security status obvious. It must never imply that a workspace exists or is running unless the backend confirms it.

## Primary navigation

1. Overview
2. GitHub accounts
3. Repositories
4. Workspaces
5. Projects
6. MCP connection
7. Settings and security

Navigation can be simplified for the first release, but the underlying destinations and permission boundaries must remain clear.

## Core journeys

### First sign-in
- User chooses **Continue with GitHub**.
- Show the exact GitHub permissions being requested and why.
- Return to a setup screen that explains no workspace has been created yet.
- Do not create a Codespace automatically during sign-in.

### Link another GitHub account
- User explicitly chooses **Connect another GitHub account**.
- Show each linked account distinctly, with its own username, connection status, and permissions.
- Allow the user to select the account for a project.
- Provide a revoke/disconnect action with a clear explanation of the impact.

### Create a workspace
- Choose a linked GitHub account.
- Choose a repository the account can access and that is eligible for Codespaces.
- Show the GitHub-controlled machine and quota implications before creation.
- Require an explicit create action.
- Display the authoritative lifecycle status returned by GitHub.

### Open the desktop
- Only show the viewer action when the workspace is ready.
- Authenticate the viewer independently and bind it to the selected workspace.
- Provide clear starting, connecting, disconnected, stopped, and failure states.
- Never expose a reusable VNC password or long-lived viewer secret in page source or logs.

### Connect an MCP client
- Explain that remote MCP support depends on the selected client.
- Display endpoint and short-lived authorization material only after the user requests it.
- Provide revoke/rotate controls and setup instructions for supported clients.
- Do not promise native connectivity from clients or plans that do not support custom remote MCP connections.

### Live desktop and visual activity

- Provide a live viewer for the currently selected, authorized cloud workspace.
- Show clear connecting, live, paused, disconnected, expired, and error states.
- Keep visible controls for pause/resume and disconnect; never make viewing silently persistent.
- Show an observation indicator when the agent is capturing or analyzing the desktop.
- Provide an activity/evidence timeline with before-and-after screenshots, timestamps, action summaries, and verification status.
- Opening a screenshot must show the actual captured image, not a placeholder or generated illustration.
- Make it clear whether an image was captured, analyzed by a vision model, or merely returned by the desktop API. These are different states.
- If the connected MCP host cannot display image content, the dashboard remains the place to inspect the evidence.

## Current implementation status

The open PR stack contains a responsive multilingual dashboard preview with workspace/account navigation, activity history, and session/security settings. The portable Node host serves the dashboard and authenticated APIs from one origin; the separate Vercel preview is static and is not connected to a live backend. The experimental noVNC viewer is still a private Codespaces forwarded port, not an authenticated production dashboard viewer. The `desktop_observe` MCP tool returns a real screenshot and optional Gemini analysis, but there is no persisted before/after task evidence timeline yet. Live GitHub OAuth and Codespaces lifecycle journeys have not been verified against a configured GitHub App. Do not present this preview as a completed production dashboard.

## Screen requirements

### Overview
- Selected account and repository.
- Workspace lifecycle state and last confirmed update.
- Primary next action based on actual state.
- Short, factual note about Codespaces quotas and automatic stopping.

### GitHub accounts
- Account identity, connected/disconnected/expired/revoked state.
- Permission summary.
- Connect, select, refresh/re-authorize, and disconnect actions.
- Never display access or refresh tokens.

### Repositories
- Search and filter within the selected linked account.
- Show access/eligibility errors clearly.
- Never mix repositories from different GitHub accounts without labeling their owner.

### Workspaces
- List only workspaces belonging to the current MouseClick user.
- Show repository, linked account, machine type, status, and last activity where available.
- Start/stop/delete actions reflect backend capability and GitHub API responses.
- Confirm deletion and explain what data may be lost.

### Desktop
- Workspace-specific viewer with explicit connection state.
- A visible stop/disconnect control.
- No cross-workspace session reuse.

### MCP connection
- Supported-client instructions, endpoint, connection status, and revocation.
- Copy controls must copy real values and report success/failure.
- Do not place long-lived bearer tokens in URLs.

### Settings and security
- Active MouseClick sessions and revoke controls.
- Linked GitHub identities.
- Security/privacy explanations.
- Account deletion and data export only when those flows are implemented and tested.

## Visual and accessibility direction

- Calm, modern developer-tool aesthetic; clean surfaces, strong hierarchy, limited accent colors.
- Mobile-first responsive behavior, then optimized desktop workspace layouts.
- Consistent spacing, typography, icon language, and component states.
- Semantic headings, labels, keyboard support, visible focus, and sufficient contrast.
- Every screen must include loading, empty, error, and permission-denied states where relevant.
- Avoid decorative charts or usage meters unless backed by real data.
- No placeholder buttons, fake account data, fabricated status, or unverified quota counters.

## Definition of done

A dashboard screen is complete only when:
- It is connected to real backend data or explicitly marked as a non-functional prototype.
- All visible actions work and handle errors.
- Ownership and permission boundaries are clear.
- Mobile and desktop layouts are checked.
- Keyboard and screen-reader basics are checked.
- Tests cover important state transitions and failure paths.
- The screen has been reviewed against the corresponding user journey.
