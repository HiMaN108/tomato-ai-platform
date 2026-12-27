export const GUIDE_COOKIE = "guide";

/** A cookie, not local storage, so the server draws the page right the first time. */
export function rememberGuide(open: boolean) {
  document.cookie = `${GUIDE_COOKIE}=${open ? "open" : "hidden"}; path=/; max-age=31536000; samesite=lax`;
}
