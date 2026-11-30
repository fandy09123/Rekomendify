import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { AlertCircle, Save } from "lucide-react";

export function AdminIncidentTickerControl({
  regionId,
  initialText,
  initialActive,
}: {
  regionId: string;
  initialText?: string | null;
  initialActive?: boolean | null;
}) {
  const [text, setText] = useState(initialText || "");
  const [active, setActive] = useState(!!initialActive);
  const [loading, setLoading] = useState(false);

  const handleSave = async () => {
    setLoading(true);
    const { error } = await supabase
      .from("regions")
      .update({
        incident_ticker_text: text,
        incident_ticker_active: active,
      })
      .eq("id", regionId);

    setLoading(false);
    if (error) {
      toast.error("Gagal memperbarui status jalan: " + error.message);
    } else {
      toast.success("Papan kabar darurat/situasi jalan berhasil disimpan!");
    }
  };

  return (
    <div className="bg-card border border-border rounded-xl p-4 shadow-xs space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-amber-600" />
          <h3 className="font-semibold text-sm">Papan Situasi Jalan & Darurat (Running Text)</h3>
        </div>
        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="rounded border-zinc-400 text-primary focus:ring-primary h-4 w-4"
          />
          Tayangkan ke Warga
        </label>
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Contoh: Jembatan Kali Mulyo ditutup sementara karena debit air naik. Gunakan jalur barat."
        className="w-full text-xs p-2.5 rounded-lg border border-input bg-background resize-none focus:outline-hidden focus:ring-2 focus:ring-primary/40 min-h-[70px]"
      />

      <div className="flex justify-end">
        <button
          onClick={handleSave}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {loading ? "Menyimpan..." : "Simpan Kabar"}
        </button>
      </div>
    </div>
  );
}
