import type { Alpine } from "alpinejs";
// @ts-ignore - Has no associated types.
import intersect from "@alpinejs/intersect";
// @ts-ignore - Has no associated types.
import persist from "@alpinejs/persist";
// @ts-ignore - Has no associated types.
import collapse from "@alpinejs/collapse";
// @ts-ignore - Has no associated types.
import mask from "@alpinejs/mask";
import { createTransition } from "@/lib/viewTransition";

const DISMISS_KEY = "pwa-install-dismissed";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Mac") && navigator.maxTouchPoints > 1);
  const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|Chrome|Chromium/.test(ua);
  return ios && safari;
}

function applyButtonLoading(btn: HTMLButtonElement) {
  if (btn.dataset.loadingOriginalHtml !== undefined) return;
  const size = btn.classList.contains("btn-xs") || btn.classList.contains("btn-sm") ? "loading-xs" : "loading-sm";
  btn.dataset.loadingOriginalHtml = btn.innerHTML;
  btn.disabled = true;
  btn.insertAdjacentHTML("afterbegin", `<span class="loading ${size} loading-spinner"></span> `);
}

function resetButtonLoadingState() {
  document.querySelectorAll<HTMLButtonElement>("[data-loading-original-html]").forEach((btn) => {
    btn.disabled = false;
    btn.innerHTML = btn.dataset.loadingOriginalHtml ?? "";
    delete btn.dataset.loadingOriginalHtml;
  });
}

/**
 * Calls `onStart` when a click or submit is really going to load another document. Registered
 * on `document`, so page handlers (`confirm()`, `@submit.prevent`) have already had their say.
 */
function onNavigationStart(onStart: (submitter: HTMLElement | null) => void) {
  document.addEventListener("submit", (event) => {
    if (!event.defaultPrevented) onStart(event.submitter);
  });
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    if (link.origin !== location.origin) return;
    if (link.hash && link.pathname === location.pathname && link.search === location.search) return;
    onStart(null);
  });
}

onNavigationStart((submitter) => {
  if (submitter instanceof HTMLButtonElement) applyButtonLoading(submitter);
});
window.addEventListener("pageshow", resetButtonLoadingState);

export default (Alpine: Alpine) => {
  Alpine.plugin(intersect);
  Alpine.plugin(persist);
  Alpine.plugin(collapse);
  Alpine.plugin(mask);

  const transition = createTransition(Alpine);
  Alpine.magic("vt", () => transition);

  Alpine.data("navProgress", () => ({
    active: false,
    progress: 0,
    timer: null as ReturnType<typeof setInterval> | null,
    start() {
      if (this.timer) clearInterval(this.timer);
      this.active = true;
      this.progress = 10;
      this.timer = setInterval(() => {
        this.progress = Math.min(this.progress + (90 - this.progress) * 0.1, 90);
      }, 200);
    },
    reset() {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      this.active = false;
      this.progress = 0;
    },
    init() {
      onNavigationStart(() => this.start());
      window.addEventListener("pageshow", () => this.reset());
    }
  }));

  Alpine.data("pwaInstall", () => ({
    deferredPrompt: null as BeforeInstallPromptEvent | null,
    canInstall: false,
    showIos: false,
    dismissed: false,
    get visible(): boolean {
      return !this.dismissed && (this.canInstall || this.showIos);
    },
    init() {
      if (isStandalone()) return;

      try {
        this.dismissed = localStorage.getItem(DISMISS_KEY) === "1";
      } catch {
        /* ignore */
      }
      if (this.dismissed) return;

      if (isIosSafari()) this.showIos = true;

      window.addEventListener("beforeinstallprompt", (event) => {
        event.preventDefault();
        this.deferredPrompt = event as BeforeInstallPromptEvent;
        this.canInstall = true;
        this.showIos = false;
      });

      window.addEventListener("appinstalled", () => {
        this.deferredPrompt = null;
        this.canInstall = false;
        this.showIos = false;
        this.dismissed = true;
        try {
          localStorage.setItem(DISMISS_KEY, "1");
        } catch {
          /* ignore */
        }
      });
    },
    async install() {
      if (!this.deferredPrompt) return;
      await this.deferredPrompt.prompt();
      await this.deferredPrompt.userChoice;
      this.deferredPrompt = null;
      this.canInstall = false;
    },
    dismiss() {
      this.dismissed = true;
      this.canInstall = false;
      this.showIos = false;
      this.deferredPrompt = null;
      try {
        localStorage.setItem(DISMISS_KEY, "1");
      } catch {
        /* ignore */
      }
    }
  }));
};
