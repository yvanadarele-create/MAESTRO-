// The applications MAESTRO reads through their own MCP server. Addresses are fixed here, so nobody can point MAESTRO elsewhere.
type App = { name: string; url: string; enables: string; scope?: string; note?: string };

export const apps = {
  clickup: { name: "ClickUp", url: "https://mcp.clickup.com/mcp", enables: "Report on progress and overdue tasks" },
  monday: { name: "monday.com", url: "https://mcp.monday.com/mcp", enables: "Report on progress and overdue items", note: "An administrator of your monday.com account may have to approve MAESTRO first." },
  asana: { name: "Asana", url: "https://mcp.asana.com/v2/mcp", enables: "Report on progress and overdue tasks" },
  notion: { name: "Notion", url: "https://mcp.notion.com/mcp", enables: "Find answers in your team's pages and databases" },
  // This address offers only tools that read.
  linear: { name: "Linear", url: "https://mcp.linear.app/mcp/readonly", enables: "Report on issues and projects", scope: "read" },
} satisfies Record<string, App>;

export type AppId = keyof typeof apps;
export const appIds = Object.keys(apps) as AppId[];
export const isApp = (id: string): id is AppId => Object.hasOwn(apps, id);
export const appOf = (id: AppId): App => apps[id];
