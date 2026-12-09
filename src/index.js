import "dotenv/config";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error(
    "Missing SUPABASE_URL or SUPABASE_KEY environment variables. Please check your .env file."
  );
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const server = new McpServer({
  name: "supabase-mcp-server",
  version: "1.0.0",
});

function formatResult(data, error) {
  if (error) {
    return {
      isError: true,
      content: [{ type: "text", text: `Supabase Error: ${error.message}` }],
    };
  }
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

server.tool(
  "query_table",
  "Query rows from a Supabase table with optional column selection, equality filters, and limit.",
  {
    table: z.string().describe("Name of the table to query"),
    select: z.string().optional().default("*").describe("Columns to select (e.g. '*' or 'id,name')"),
    filters: z
      .record(z.any())
      .optional()
      .describe("Optional key-value equality filters (e.g. { status: 'active' })"),
    limit: z.number().int().positive().optional().default(50).describe("Maximum rows to return"),
  },
  async ({ table, select, filters, limit }) => {
    let query = supabase.from(table).select(select).limit(limit);
    if (filters) {
      for (const [column, value] of Object.entries(filters)) {
        query = query.eq(column, value);
      }
    }
    const { data, error } = await query;
    return formatResult(data, error);
  }
);

server.tool(
  "insert_row",
  "Insert a new row into a Supabase table.",
  {
    table: z.string().describe("Name of the table"),
    row: z.record(z.any()).describe("JSON object representing the row to insert"),
  },
  async ({ table, row }) => {
    const { data, error } = await supabase.from(table).insert(row).select();
    return formatResult(data, error);
  }
);

server.tool(
  "update_row",
  "Update rows in a Supabase table matching a column value.",
  {
    table: z.string().describe("Name of the table"),
    matchColumn: z.string().describe("Column name to match (e.g. 'id')"),
    matchValue: z.any().describe("Value to match"),
    updates: z.record(z.any()).describe("JSON object of columns and values to update"),
  },
  async ({ table, matchColumn, matchValue, updates }) => {
    const { data, error } = await supabase
      .from(table)
      .update(updates)
      .eq(matchColumn, matchValue)
      .select();
    return formatResult(data, error);
  }
);

server.tool(
  "delete_row",
  "Delete rows in a Supabase table matching a column value.",
  {
    table: z.string().describe("Name of the table"),
    matchColumn: z.string().describe("Column name to match (e.g. 'id')"),
    matchValue: z.any().describe("Value to match"),
  },
  async ({ table, matchColumn, matchValue }) => {
    const { data, error } = await supabase
      .from(table)
      .delete()
      .eq(matchColumn, matchValue)
      .select();
    return formatResult(data, error);
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Supabase MCP Server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
