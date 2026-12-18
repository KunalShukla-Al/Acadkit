/** Where an assistant reaches AcadKit, and what to tell it (docs/connector.md). */

export function connectorAddress(base: string = import.meta.env.VITE_SUPABASE_URL as string): string {
  return `${base.replace(/\/$/, "")}/functions/v1/connect`;
}

/** What to send the assistant. It never holds the key, which goes only in the assistant's own credentials box. */
export function setupMessage(address: string): string {
  return [
    "Create a custom connector called AcadKit. It only reads my college data: classes, attendance, marks, tests, study plan, notes and past papers.",
    `It is a remote MCP server (streamable HTTP) at ${address}`,
    "It needs a key, sent as the header \"Authorization: Bearer <key>\". Ask me for the key in your secure credentials prompt, not in this chat.",
    `If you can't use MCP, the same tools are plain GET addresses, described at ${address}/openapi.json`,
    "Then test it by telling me what I have today.",
  ].join("\n");
}
