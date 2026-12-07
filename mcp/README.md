# querymoat-mcp

Safe database access for AI agents. This is the stdio MCP server for [QueryMoat](https://querymoat.com/). Claude Code, Cursor, Windsurf, Copilot and any other MCP client can use it to read your database. The agent can't change your data unless you approve it.

- **Read-only by default.** Writes hidden in strings, comments or chained statements are caught. Production and remote databases stay locked.
- **Personal data stays hidden.** Your own rules hide tables and columns for free. Pro masks emails, phone numbers, card numbers and secrets automatically.
- **You approve changes (Pro).** The agent proposes a change, QueryMoat test-runs it, and it only runs when you click Approve.
- **Limits.** An agent's query returns at most 500 rows and stops after 30 seconds. Text in your data can't give the agent orders.

Works with PostgreSQL, MySQL, MariaDB, SQLite and SQL Server, including Supabase, Neon, AWS RDS and Azure SQL.

## Requirements

This package doesn't open database connections itself. It forwards each request to the **QueryMoat extension**, which finds your project's databases and enforces the rules above. Set these up first:

1. Install QueryMoat from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=querymoat.querymoat), or from [Open VSX](https://open-vsx.org/extension/querymoat/querymoat) for Cursor, Windsurf, Antigravity and VSCodium.
2. Open your project in that editor and keep it open while the agent works.

You also need Node.js 20 or later.

## Setup

### Claude Code

```bash
claude mcp add --transport stdio querymoat -- npx -y querymoat-mcp
```

### Cursor, VS Code, Windsurf, Claude Desktop

```json
{
  "mcpServers": {
    "querymoat": {
      "command": "npx",
      "args": ["-y", "querymoat-mcp"]
    }
  }
}
```

The server works out your project from the folder the client starts it in. To pick a different project, add `"--project", "/path/to/project"` to `args`, or set `QUERYMOAT_PROJECT`.

It sends the access token from `~/.querymoat/mcp-token` for you. If you run **QueryMoat: Reset MCP Token**, the new token is used on the next call, with no restart.

## Updates and help

- Release news: follow [@heysidhant on X](https://x.com/heysidhant).
- Found a bug? [Open an issue](https://github.com/heysidhant/querymoat/issues).

## License

MIT. The QueryMoat extension itself is covered by the QueryMoat End User License Agreement.
