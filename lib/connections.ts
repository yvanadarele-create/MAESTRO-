/**
 * The connection catalogue. Every entry is a plan until its code exists: "status" may only
 * become something else together with a working, tested integration.
 */
export type Connection = { name: string; enables: string; sees: string; does: string; permission: string; status: "planned" };

const planned = (name: string, enables: string, sees: string, does: string, permission: string): Connection => ({ name, enables, sees, does, permission, status: "planned" });

export const connections: { category: string; tools: Connection[] }[] = [
  { category: "Files", tools: [
    planned("Google Drive", "Ask about files your team keeps in Drive", "Only the files you pick", "Read", "Access to picked files, approved on Google's own sign-in page"),
    planned("OneDrive and SharePoint", "Ask about files your team keeps in Microsoft 365", "Files the connecting person can open", "Read", "File reading, approved on Microsoft's sign-in page"),
    planned("Dropbox", "Ask about files your team keeps in Dropbox", "The folders you choose", "Read", "File reading, approved on Dropbox's sign-in page"),
  ] },
  { category: "Construction", tools: [
    planned("Procore", "Summarize RFIs, submittals and daily logs across projects", "Projects the connecting person can open", "Read", "Project reading, approved in Procore"),
    planned("Autodesk Construction Cloud", "Find drawings, issues and project files", "Projects the connecting person can open", "Read", "Project reading, approved in Autodesk"),
  ] },
  { category: "Messages", tools: [
    planned("Gmail", "Find what was agreed by email and draft replies", "Mail of the person who connects, for that person only", "Read and draft; sending always asks you first", "Mail access, approved on Google's sign-in page"),
    planned("Outlook", "Find what was agreed by email and draft replies", "Mail of the person who connects, for that person only", "Read and draft; sending always asks you first", "Mail access, approved on Microsoft's sign-in page"),
    planned("Slack", "Catch up on project channels and post updates", "Channels MAESTRO is invited to", "Read and post; posting always asks you first", "Channel access, approved in Slack"),
    planned("Microsoft Teams", "Catch up on project channels and post updates", "Teams an administrator approves", "Read and post; posting always asks you first", "Channel access, approved by a Microsoft administrator"),
  ] },
  { category: "Projects and tasks", tools: [
    planned("Asana", "Report on progress and overdue tasks", "Projects the connecting person can open", "Read, and create tasks after you confirm", "Project access, approved in Asana"),
    planned("monday.com", "Report on progress and overdue items", "Boards the connecting person can open", "Read, and create items after you confirm", "Board access, approved in monday.com"),
    planned("ClickUp", "Report on progress and overdue tasks", "Spaces the connecting person can open", "Read, and create tasks after you confirm", "Workspace access, approved in ClickUp"),
    planned("Trello", "Report on progress and overdue cards", "Boards the connecting person can open", "Read, and create cards after you confirm", "Board access, approved in Trello"),
  ] },
  { category: "Finance", tools: [
    planned("QuickBooks", "Compare budgets, bills and payments with your contracts", "Accounts and transactions of the connected company", "Read", "Accounting access, approved in QuickBooks"),
  ] },
];
