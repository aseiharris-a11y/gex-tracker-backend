import { useState, useEffect } from "react";
import { Bell, BellOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

// Convert a base64 URL-safe string to a Uint8Array for VAPID subscription
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

type SubscriptionState = "idle" | "loading" | "subscribed" | "unsupported" | "denied";

export function PushNotifications() {
  const { toast } = useToast();
  const [state, setState] = useState<SubscriptionState>("idle");

  // Check if push notifications are supported and already subscribed
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setState("unsupported");
      return;
    }

    if (Notification.permission === "denied") {
      setState("denied");
      return;
    }

    // Check if already subscribed
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setState("subscribed");
      })
      .catch(() => {});
  }, []);

  const handleToggle = async () => {
    if (state === "subscribed") {
      await handleUnsubscribe();
    } else {
      await handleSubscribe();
    }
  };

  const handleSubscribe = async () => {
    setState("loading");
    try {
      // Get VAPID public key from server
      const res = await apiRequest("GET", "/api/push/vapid-public-key");
      const { publicKey } = await res.json();

      // Request notification permission
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "idle");
        if (permission === "denied") {
          toast({
            title: "Notifications blocked",
            description: "Enable notifications in your browser settings to receive alerts.",
            variant: "destructive",
          });
        }
        return;
      }

      // Subscribe via service worker
      const reg = await navigator.serviceWorker.ready;
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const subJson = subscription.toJSON();
      const keys = subJson.keys as { p256dh: string; auth: string };

      // Send subscription to server
      await apiRequest("POST", "/api/push/subscribe", {
        endpoint: subscription.endpoint,
        keys,
      });

      setState("subscribed");
      toast({
        title: "Notifications enabled",
        description: "You'll receive GEX Tracker alerts on this device.",
      });
    } catch (e: any) {
      setState("idle");
      toast({
        title: "Failed to enable notifications",
        description: e?.message || "An error occurred.",
        variant: "destructive",
      });
    }
  };

  const handleUnsubscribe = async () => {
    setState("loading");
    try {
      const reg = await navigator.serviceWorker.ready;
      const subscription = await reg.pushManager.getSubscription();

      if (subscription) {
        await apiRequest("POST", "/api/push/unsubscribe", {
          endpoint: subscription.endpoint,
        });
        await subscription.unsubscribe();
      }

      setState("idle");
      toast({
        title: "Notifications disabled",
        description: "You've unsubscribed from GEX Tracker alerts.",
      });
    } catch (e: any) {
      setState("subscribed");
      toast({
        title: "Failed to unsubscribe",
        description: e?.message || "An error occurred.",
        variant: "destructive",
      });
    }
  };

  if (state === "unsupported") return null;

  const isSubscribed = state === "subscribed";
  const isLoading = state === "loading";
  const isDenied = state === "denied";

  return (
    <TooltipProvider delayDuration={400}>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="relative" data-testid="push-notifications-container">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleToggle}
              disabled={isLoading || isDenied}
              data-testid="btn-push-notifications"
              aria-label={isSubscribed ? "Disable push notifications" : "Enable push notifications"}
              className={isDenied ? "opacity-40 cursor-not-allowed" : ""}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isSubscribed ? (
                <Bell className="h-4 w-4" />
              ) : (
                <BellOff className="h-4 w-4" />
              )}
            </Button>

            {/* Green dot badge when subscribed */}
            {isSubscribed && (
              <span
                className="absolute top-1 right-1 w-2 h-2 rounded-full bg-green-500 ring-1 ring-background"
                data-testid="push-subscribed-badge"
                aria-label="Notifications active"
              />
            )}
          </div>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="text-xs">
          {isDenied
            ? "Notifications blocked — enable in browser settings"
            : isSubscribed
            ? "Push notifications on — click to disable"
            : "Enable push notifications"}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
