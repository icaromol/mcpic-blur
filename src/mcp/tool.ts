/** Shape of one MCP tool, as the mcpic-kit docs/contract.md defines it. No SDK dependency. */
export type ToolDefinition = {
  name: string;
  title: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, { type: string; description: string }>;
    required: string[];
    additionalProperties: false;
  };
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
  run: (args: Record<string, unknown>) => Promise<ToolResult>;
};

export type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};
