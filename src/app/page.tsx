import { AppProvider } from "@/components/layout/AppProvider";
import { ResponsiveShell } from "@/components/layout/ResponsiveShell";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <AppProvider>
      <ResponsiveShell supabaseReady={isSupabaseConfigured()} />
    </AppProvider>
  );
}
