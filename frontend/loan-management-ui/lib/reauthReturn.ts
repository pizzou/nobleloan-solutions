const RETURN_KEY = "nls.reauthReturn";

type ReturnDestination = {
  userId: number;
  path: string;
};

export function captureReauthDestination(): ReturnDestination | null {
  try {
    const { pathname, search, hash } = window.location;
    if (pathname !== "/dashboard" && !pathname.startsWith("/dashboard/")) return null;

    const user = JSON.parse(window.localStorage.getItem("user") ?? "null");
    if (!Number.isSafeInteger(user?.userId)) return null;
    return { userId: user.userId, path: pathname + search + hash };
  } catch {
    return null;
  }
}

export function rememberReauthDestination(destination: ReturnDestination | null): void {
  try {
    if (destination) window.sessionStorage.setItem(RETURN_KEY, JSON.stringify(destination));
  } catch {
    // Sign-in still works when browser storage is unavailable.
  }
}

export function consumeReauthDestination(userId: number): string {
  try {
    const saved = window.sessionStorage.getItem(RETURN_KEY);
    window.sessionStorage.removeItem(RETURN_KEY);
    const destination = JSON.parse(saved ?? "null");
    if (destination?.userId === userId && typeof destination.path === "string"
        && destination.path.startsWith("/") && !destination.path.startsWith("//")) {
      const url = new URL(destination.path, window.location.origin);
      if (url.origin === window.location.origin
          && (url.pathname === "/dashboard" || url.pathname.startsWith("/dashboard/"))) {
        return url.pathname + url.search + url.hash;
      }
    }
  } catch {
    // Fall back to the standard dashboard when a return path is unavailable.
  }
  return "/dashboard";
}
