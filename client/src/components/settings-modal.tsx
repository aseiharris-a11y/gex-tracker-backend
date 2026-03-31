import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Loader2, CheckCircle2, XCircle, ExternalLink, KeyRound } from "lucide-react";

interface SettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SettingsModal({ open, onOpenChange }: SettingsModalProps) {
  const [apiKey, setApiKey] = useState("");
  const { toast } = useToast();

  const { data: currentKey } = useQuery<{ key: string; value: string | null; hasKey?: boolean }>({
    queryKey: ["/api/settings/flashalpha_api_key"],
    enabled: open,
  });

  const saveMutation = useMutation({
    mutationFn: async (key: string) => {
      const res = await apiRequest("PUT", "/api/settings/flashalpha_api_key", {
        value: key,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings/flashalpha_api_key"] });
      queryClient.invalidateQueries({ queryKey: ["/api/gex"] });
      queryClient.invalidateQueries({ queryKey: ["/api/levels"] });
      toast({ title: "API key saved", description: "Your FlashAlpha API key has been stored." });
      setApiKey("");
    },
    onError: (error: Error) => {
      toast({ title: "Error saving key", description: error.message, variant: "destructive" });
    },
  });

  const testMutation = useMutation({
    mutationFn: async (key: string) => {
      const res = await apiRequest("POST", "/api/test-connection", { apiKey: key });
      return res.json();
    },
    onSuccess: (data: any) => {
      if (data.success) {
        toast({ title: "Connection successful", description: "API key is valid." });
      } else {
        toast({ title: "Connection failed", description: data.error, variant: "destructive" });
      }
    },
    onError: (error: Error) => {
      toast({ title: "Test failed", description: error.message, variant: "destructive" });
    },
  });

  const handleSave = () => {
    if (!apiKey.trim()) return;
    saveMutation.mutate(apiKey.trim());
  };

  const handleTest = () => {
    if (!apiKey.trim()) return;
    testMutation.mutate(apiKey.trim());
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-card border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <KeyRound className="h-5 w-5 text-primary" />
            API Configuration
          </DialogTitle>
          <DialogDescription>
            Enter your FlashAlpha API key to fetch live gamma exposure data.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {currentKey?.hasKey && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground bg-muted/50 rounded-md px-3 py-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>
                Current key: <span className="font-mono text-xs">{currentKey.value}</span>
              </span>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="api-key-input" className="text-sm font-medium">
              FlashAlpha API Key
            </Label>
            <Input
              id="api-key-input"
              data-testid="input-api-key"
              type="password"
              placeholder="Enter your API key..."
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="font-mono text-sm bg-background"
            />
          </div>

          <div className="flex gap-2">
            <Button
              data-testid="button-test-connection"
              variant="secondary"
              onClick={handleTest}
              disabled={!apiKey.trim() || testMutation.isPending}
              className="flex-1"
            >
              {testMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : testMutation.isSuccess ? (
                <CheckCircle2 className="h-4 w-4 mr-2 text-emerald-500" />
              ) : testMutation.isError ? (
                <XCircle className="h-4 w-4 mr-2 text-red-500" />
              ) : null}
              Test Connection
            </Button>
            <Button
              data-testid="button-save-api-key"
              onClick={handleSave}
              disabled={!apiKey.trim() || saveMutation.isPending}
              className="flex-1"
            >
              {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Save Key
            </Button>
          </div>

          <div className="pt-2 border-t border-border">
            <a
              href="https://flashalpha.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
              data-testid="link-get-api-key"
            >
              Get a free API key at flashalpha.com
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <p className="text-xs text-muted-foreground mt-1">
              Free tier allows 5 requests per day.
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
