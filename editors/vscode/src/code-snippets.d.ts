/** VS Code snippet files, bundled as JSON. */
declare module '*.code-snippets' {
  const snippets: Record<string, { prefix: string; body: string | string[]; description?: string }>;
  export default snippets;
}
