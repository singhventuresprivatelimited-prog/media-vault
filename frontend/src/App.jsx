import { useEffect, useState } from "react";
import axios from "axios";
import { supabase } from "./lib/supabase";
import Auth from "./components/Auth";
import Gallery from "./pages/Gallery";
import AdminUpload from "./pages/AdminUpload";

const API = import.meta.env.VITE_API_URL;

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [tab, setTab] = useState("gallery");

  const fetchProfile = async (currentSession) => {
    if (!currentSession) return setProfile(null);
    try {
      const { data } = await axios.get(`${API}/api/me`, {
        headers: { Authorization: `Bearer ${currentSession.access_token}` },
      });
      setProfile(data);
    } catch (err) {
      console.error("Failed to fetch profile:", err);
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      fetchProfile(session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      fetchProfile(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <nav className="border-b border-zinc-800 px-6 py-4 flex items-center justify-between max-w-6xl mx-auto">
        <span className="font-bold text-lg tracking-tight text-white">MediaVault</span>

        {session && (
          <div className="flex items-center gap-4">
            <button
              onClick={() => setTab("gallery")}
              className={`text-sm ${tab === "gallery" ? "text-white font-semibold" : "text-zinc-400"}`}
            >
              Gallery
            </button>

            {profile?.role === "admin" && (
              <button
                onClick={() => setTab("admin")}
                className={`text-sm ${tab === "admin" ? "text-indigo-400 font-semibold" : "text-zinc-400"}`}
              >
                + Upload
              </button>
            )}

            <button
              onClick={() => supabase.auth.signOut()}
              className="text-xs text-zinc-400 hover:text-white border border-zinc-800 px-3 py-1.5 rounded-lg"
            >
              Logout
            </button>
          </div>
        )}
      </nav>

      <main className="max-w-6xl mx-auto p-6">
        {!session ? (
          <Auth />
        ) : tab === "admin" && profile?.role === "admin" ? (
          <AdminUpload session={session} onUploaded={() => setTab("gallery")} />
        ) : (
          <Gallery session={session} profile={profile} onRefreshProfile={() => fetchProfile(session)} />
        )}
      </main>
    </div>
  );
}