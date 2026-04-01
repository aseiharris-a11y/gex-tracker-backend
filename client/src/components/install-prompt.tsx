import { useState, useEffect } from "react";
import { X, Share, Plus, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

// Detect iOS Safari (no automatic install prompt available)
function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/chrome|crios|fxios/i.test(ua);
  return isIos && isSafari;
}

// Detect Android Chrome (supports beforeinstallprompt)
function isAndroidChrome(): boolean {
  if (typeof navigator === "undefined") return false;
  return /android/i.test(navigator.userAgent) && /chrome/i.test(navigator.userAgent);
}

// Detect if running in standalone PWA mode
function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in window.navigator && (window.navigator as any).standalone === true)
  );
}

type PromptStep = "idle" | "banner" | "ios-instructions" | "dismissed";

export function InstallPrompt() {
  const [step, setStep] = useState<PromptStep>("idle");
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    // Don't show if already installed
    if (isStandalone()) return;

    // Android: listen for the beforeinstallprompt event
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setStep("banner");
    };
    window.addEventListener("beforeinstallprompt", handler);

    // iOS Safari: show the manual instruction banner after a short delay
    if (isIosSafari()) {
      const timer = setTimeout(() => setStep("banner"), 2000);
      return () => {
        clearTimeout(timer);
        window.removeEventListener("beforeinstallprompt", handler);
      };
    }

    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstallAndroid = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    setStep(outcome === "accepted" ? "dismissed" : "dismissed");
  };

  const handleInstallIos = () => {
    setStep("ios-instructions");
  };

  const handleDismiss = () => {
    setStep("dismissed");
  };

  // Don't render anything if dismissed, idle (no prompt available), or standalone
  if (step === "dismissed" || step === "idle") return null;
  if (isStandalone()) return null;

  const isIos = isIosSafari();
  const isAndroid = isAndroidChrome();

  // Don't show on desktop (non-mobile, non-tablet)
  const isMobile = isIos || isAndroid || /mobile|tablet/i.test(navigator.userAgent);
  if (!isMobile) return null;

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-50 pb-safe"
      data-testid="install-prompt-container"
    >
      <div className="mx-4 mb-4 bg-card border border-border/60 rounded-xl shadow-xl overflow-hidden">
        {step === "banner" && (
          <div className="p-4" data-testid="install-prompt-banner">
            {/* Header */}
            <div className="flex items-start gap-3">
              {/* App icon preview */}
              <div className="shrink-0 w-12 h-12 rounded-xl overflow-hidden bg-[#0a0f1a] flex items-center justify-center border border-border/40">
                <svg width="36" height="36" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                  <path
                    d="M4 20 C8 10, 12 26, 16 14 C18 8, 20 22, 24 12"
                    stroke="#3b82f6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    fill="none"
                  />
                  <circle cx="16" cy="14" r="2.5" fill="#f59e0b" />
                </svg>
              </div>

              {/* Text */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold leading-tight" data-testid="install-prompt-title">
                  Add GEX Tracker to Home Screen
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Get instant access — offline capable, no App Store needed.
                </p>
              </div>

              {/* Dismiss */}
              <button
                onClick={handleDismiss}
                className="shrink-0 text-muted-foreground hover:text-foreground transition-colors p-1 -mr-1 -mt-1"
                aria-label="Dismiss install prompt"
                data-testid="btn-dismiss-install"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Action button */}
            <div className="mt-3 flex gap-2">
              {isIos ? (
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={handleInstallIos}
                  data-testid="btn-install-ios"
                >
                  <Share className="h-3.5 w-3.5 mr-1.5" />
                  How to install
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={handleInstallAndroid}
                  disabled={!deferredPrompt}
                  data-testid="btn-install-android"
                >
                  <Plus className="h-3.5 w-3.5 mr-1.5" />
                  Add to Home Screen
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDismiss}
                data-testid="btn-install-nothanks"
              >
                Not now
              </Button>
            </div>
          </div>
        )}

        {step === "ios-instructions" && (
          <div className="p-4" data-testid="install-prompt-ios-instructions">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">Install on iOS</p>
              </div>
              <button
                onClick={handleDismiss}
                className="text-muted-foreground hover:text-foreground transition-colors p-1 -mr-1"
                aria-label="Dismiss"
                data-testid="btn-dismiss-ios-instructions"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="space-y-2.5">
              <li className="flex items-start gap-3" data-testid="ios-step-1">
                <span className="shrink-0 w-5 h-5 rounded-full bg-primary/15 text-primary text-[10px] font-bold flex items-center justify-center mt-0.5">1</span>
                <div>
                  <p className="text-xs font-medium">Tap the Share button</p>
                  <p className="text-[11px] text-muted-foreground">
                    The{" "}
                    <span className="inline-flex items-center gap-0.5 align-middle">
                      {/* iOS Share icon approximation */}
                      <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-blue-400 fill-current">
                        <path d="M10 1l-4 4h3v7h2V5h3L10 1zm-6 9H2v8h16v-8h-2v6H4v-6z"/>
                      </svg>
                    </span>{" "}
                    icon at the bottom of Safari
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3" data-testid="ios-step-2">
                <span className="shrink-0 w-5 h-5 rounded-full bg-primary/15 text-primary text-[10px] font-bold flex items-center justify-center mt-0.5">2</span>
                <div>
                  <p className="text-xs font-medium">Scroll down and tap "Add to Home Screen"</p>
                  <p className="text-[11px] text-muted-foreground">Look for the{" "}
                    <span className="inline-flex items-center gap-0.5 align-middle">
                      <Plus className="h-3 w-3 text-muted-foreground" />
                    </span>{" "}Add to Home Screen option</p>
                </div>
              </li>
              <li className="flex items-start gap-3" data-testid="ios-step-3">
                <span className="shrink-0 w-5 h-5 rounded-full bg-primary/15 text-primary text-[10px] font-bold flex items-center justify-center mt-0.5">3</span>
                <div>
                  <p className="text-xs font-medium">Tap "Add" to confirm</p>
                  <p className="text-[11px] text-muted-foreground">GEX Tracker will appear on your home screen</p>
                </div>
              </li>
            </ol>

            <Button
              variant="ghost"
              size="sm"
              className="mt-3 w-full text-muted-foreground"
              onClick={handleDismiss}
              data-testid="btn-got-it"
            >
              Got it
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
