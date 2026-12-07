(() => {
  let registrationController = null;

  function safeAccounts(accounts) {
    return accounts.map((account) => ({
      id: String(account?.id ?? ""),
      login: String(account?.login ?? ""),
      primary: Boolean(account?.primary),
    }));
  }

  function safeWorkspaces(workspaces) {
    return workspaces.map((workspace) => ({
      id: String(workspace?.id ?? ""),
      name: String(workspace?.name ?? "Codespace"),
      repository: String(workspace?.repository?.full_name ?? workspace?.repository_name ?? ""),
      state: String(workspace?.state ?? "unknown"),
      lastUsedAt: typeof workspace?.last_used_at === "string" ? workspace.last_used_at : null,
    }));
  }

  function sync(snapshot) {
    registrationController?.abort();
    registrationController = null;

    const modelContext = document.modelContext || navigator.modelContext;
    if (
      snapshot?.mode !== "live" ||
      typeof snapshot.userId !== "string" ||
      !snapshot.userId ||
      typeof snapshot.validateSession !== "function" ||
      !modelContext ||
      typeof modelContext.registerTool !== "function"
    ) {
      return;
    }

    const accounts = safeAccounts(Array.isArray(snapshot.accounts) ? snapshot.accounts : []);
    const workspaces = safeWorkspaces(Array.isArray(snapshot.workspaces) ? snapshot.workspaces : []);
    const controller = new AbortController();
    registrationController = controller;

    const assertLiveSession = async () => {
      if (controller.signal.aborted) throw new Error("MouseClick session is no longer active.");
      let isCurrentSession = false;
      try {
        isCurrentSession = await snapshot.validateSession(snapshot.userId);
      } catch {
        isCurrentSession = false;
      }
      if (controller.signal.aborted) throw new Error("MouseClick session is no longer active.");
      if (!isCurrentSession) {
        controller.abort();
        throw new Error("MouseClick authentication changed. Refresh the dashboard before continuing.");
      }
    };

    const tools = [
      {
        name: "mouseclick_get_overview",
        description: "Get a read-only summary of the signed-in user's GitHub accounts and cloud workspaces in MouseClick.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true, consequentialHint: false },
        execute: async () => {
          await assertLiveSession();
          return {
          accounts: accounts.length,
          workspaces: workspaces.length,
          running: workspaces.filter((workspace) => ["available", "running"].includes(workspace.state.toLowerCase())).length,
          stopped: workspaces.filter((workspace) => !["available", "running", "starting", "queued", "created"].includes(workspace.state.toLowerCase())).length,
          };
        },
      },
      {
        name: "mouseclick_list_github_accounts",
        description: "List the GitHub accounts linked to the currently signed-in MouseClick user. Never returns credentials.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true, consequentialHint: false },
        execute: async () => {
          await assertLiveSession();
          return accounts;
        },
      },
      {
        name: "mouseclick_list_workspaces",
        description: "List the signed-in user's cloud workspaces and their basic status. Never returns credentials or private runtime data.",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true, consequentialHint: false },
        execute: async () => {
          await assertLiveSession();
          return workspaces;
        },
      },
    ];

    const registrations = [];
    for (const tool of tools) {
      try {
        const registration = modelContext.registerTool(tool, { signal: controller.signal });
        registrations.push(Promise.resolve(registration).catch((error) => {
          if (!controller.signal.aborted) console.warn("MouseClick WebMCP tool registration failed:", error);
        }));
      } catch (error) {
        if (!controller.signal.aborted) console.warn("MouseClick WebMCP tool registration failed:", error);
      }
    }

    if (typeof modelContext.waitForToolsUntil === "function") {
      try {
        modelContext.waitForToolsUntil(Promise.all(registrations));
      } catch (error) {
        if (!controller.signal.aborted) console.warn("MouseClick WebMCP readiness signal failed:", error);
      }
    }
  }

  window.MouseClickWebMCP = { sync };
})();
