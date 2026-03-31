import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Settings, ExternalLink, CheckCircle, XCircle, Loader2 } from "lucide-react";

export function SettingsModal() {
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const { data: currentKey } = useQuery<{ key: string; value: string | null; isSet?: boolean }>({
    queryKey: ["/api/settings/flashalpha_api_key"],
  });

  const saveMutation = useMutation({
    mutationFn: async (key: string) => {
      const res = await apiRequest("PUT", "/api/settings/flashalpha_api_key", { value: key });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/settings/flashalpha_api_key"] });
      setTestResult({ success: true, message: "Key saved" });
    },
  });

  const testMutation = useMutation({
    mutationFn: async (key: string) => {
      const res = await apiRequest("POST", "/api/test-key", { apiKey: key });
      return res.json();
    },
    onSuccess: (data) => {
      if (data.success) {
        setTestResult({ success: true, message: "Connection successful" });
      } else {
        setTestResult({ success: false, message: data.error || "Failed" });
      }
    },
    onError: (e: Error) => {
      setTestResult({ success: false, message: e.message });
    },
  });

  const handleSave = () => {
    if (apiKey.trim()) {
      saveMutation.mutate(apiKey.trim());
    }
  };

  const handleTest = () => {
    if (apiKey.trim()) {
      setTestResult(null);
      testMutation.mutate(apiKey.trim());
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" data-testid="btn-settings">
          <Settings className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold">API Configuration</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-2">
            <Label htmlFor="api-key" className="text-sm">FlashAlpha API Key</Label>
            <Input
              id="api-key"
              data-testid="input-api-key"
              type="password"
              placeholder={currentKey?.isSet ? "Key is set (enter new to replace)" : "Enter your API key"}
              value={apiKey}
              onChange={(e) => { setApiKey(e.target.value); setTestResult(null); }}
              className="font-mono text-sm"
            />
            {currentKey?.isSet && (
              <p className="text-xs text-muted-foreground">
                Current key: <span className="font-mono">{currentKey.value}</span>
              </p>
            )}
          </div>

          <div className="flex gap-2">
            <Button
              data-testid="btn-test-key"
              variant="secondary"
              size="sm"
              onClick={handleTest}
              disabled={!apiKey.trim() || testMutation.isPending}
            >
              {testMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1.5" /> : null}
              Test
            </Button>
            <Button
              data-testid="btn-save-key"
              size="sm"
              onClick={handleSave}
              disabled={!apiKey.trim() || saveMutation.isPending}
            >
              {saveMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1.5" /> : null}
              Save Key
            </Button>
          </div>

          {testResult && (
            <div className={`flex items-center gap-2 text-sm ${testResult.success ? "text-green-500" : "text-red-500"}`}>
              {testResult.success ? <CheckCircle className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              {testResult.message}
            </div>
          )}

          <div className="border-t pt-3">
            <a
              href="https://flashalpha.com/pricing"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-primary hover:underline flex items-center gap-1"
            >
              Get a free API key (5 req/day, no credit card)
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
