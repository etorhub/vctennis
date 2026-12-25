import type { APIContext } from "astro";
import { getActionContext } from "astro:actions";

/**
 * Post/Redirect/Get for form actions. Navigations are real document loads (native
 * cross-document View Transitions), so rendering a page straight from the POST would make a
 * refresh re-submit the booking. The result travels to the redirected GET in a one-shot cookie.
 */
const COOKIE = "vc_action_flash";
const MAX_AGE_SECONDS = 60;
/** Browsers drop cookies above ~4 KB; larger results are rendered from the POST instead. */
const MAX_ENCODED_LENGTH = 3500;

/** Actions after which the submitting page is no longer reachable for the user. */
const SUCCESS_REDIRECTS: Record<string, string> = {
  "auth.deleteAccount": "/"
};

type SerializedResult = ReturnType<ReturnType<typeof getActionContext>["serializeActionResult"]>;
type Flash = { path: string; name: string; result: SerializedResult };

/** Runs a pending form action (returning its redirect) or restores a flashed result. */
export async function handleFormAction(context: APIContext): Promise<Response | undefined> {
  const { action, setActionResult, serializeActionResult } = getActionContext(context);
  const path = context.url.pathname;

  if (action?.calledFrom === "form") {
    const outcome = await action.handler();
    // Never ship a server stack trace to the client.
    if (outcome.error) outcome.error.stack = undefined;
    const result = serializeActionResult(outcome);

    const successRedirect = SUCCESS_REDIRECTS[action.name];
    if (successRedirect && !outcome.error) return context.redirect(successRedirect, 303);

    const flash: Flash = { path, name: action.name, result };
    if (encodeURIComponent(JSON.stringify(flash)).length > MAX_ENCODED_LENGTH) {
      setActionResult(action.name, result);
      return undefined;
    }
    context.cookies.set(COOKIE, flash, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: context.url.protocol === "https:",
      maxAge: MAX_AGE_SECONDS
    });
    const search = new URLSearchParams(context.url.search);
    search.delete("_action");
    return context.redirect(search.size > 0 ? `${path}?${search}` : path, 303);
  }

  if (context.request.method === "GET" && context.cookies.has(COOKIE)) {
    try {
      const flash = context.cookies.get(COOKIE)?.json() as Flash | undefined;
      if (flash?.path !== path) return undefined;
      setActionResult(flash.name, flash.result);
    } catch {
      /* malformed cookie: drop it below */
    }
    context.cookies.delete(COOKIE, { path: "/" });
  }
  return undefined;
}
