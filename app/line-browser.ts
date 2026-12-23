// LINE's in-app browser may not preserve the Google OAuth flow.
export function isLineBrowser(userAgent: string | null | undefined) {
  return /\bLine\/[\d.]+/i.test(userAgent ?? "");
}

export const LINE_SHARE_URL = "https://pitch-archive.soccerykohi.workers.dev/?openExternalBrowser=1";
