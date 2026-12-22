/** Keep post-login navigation on this application. */
export function safeLoginDestination(value: string | undefined): string {
  if (!value || !/^\/(?!\/|\\)[^\r\n\\]*$/.test(value)) return "/dashboard";
  return value;
}
