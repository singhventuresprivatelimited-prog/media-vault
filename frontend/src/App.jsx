import React, { useState, useEffect, useCallback } from "react";
import { createClient } from "@supabase/supabase-js";
import { PublicHeroPricing, ComplianceFooter } from "./components/ComplianceAndPricing";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");

const INSTAMOJO_LINK = "https://imjo.in/ECPvBz";

function formatFileSize(item) {
  if (typeof item.file_size_mb === "number") return `${item.file_size_mb.toFixed(2)} MB`;
  if (item.file_size) return item.file_size;
  if (!item.size_bytes) return null;
  const mb = item.size_bytes / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Auth form state
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // User profile & gallery state
  const [profile, setProfile] = useState(null);
  const [mediaList, setMediaList] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  // Admin upload modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      setSession(currentSession);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, updatedSession) => {
      setSession(updatedSession);
      setAuthLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchProfileAndMedia = useCallback(async (accessToken) => {
    if (!accessToken) return;
    setLoadingData(true);
    try {
      const headers = { Authorization: `Bearer ${accessToken}` };
      const [meRes, mediaRes] = await Promise.all([
        fetch(`${API_URL}/api/me`, { headers }),
        fetch(`${API_URL}/api/media`, { headers }),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        setProfile(meData);
      }

      if (mediaRes.ok) {
        const mediaData = await mediaRes.json();
        const items = Array.isArray(mediaData)
          ? mediaData
          : mediaData.items || mediaData.media || [];
        setMediaList(items);
      }
    } catch (err) {
      console.error("Failed to fetch studio data:", err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (session?.access_token) {
      fetchProfileAndMedia(session.access_token);
    } else {
      setProfile(null);
      setMediaList([]);
    }
  }, [session, fetchProfileAndMedia]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");
    setAuthMessage("");
    setSubmittingAuth(true);

    try {
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) {
          setAuthMessage("Account created! Check your email to confirm, or switch to Log In.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err) {
      setAuthError(err.message || "Authentication failed.");
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setMediaList([]);
  };

  const handleSubscribe = () => {
    if (!session?.user) return;
    const params = new URLSearchParams({
      data_email: session.user.email || "",
      data_readonly: "data_email",
    });
    window.open(`${INSTAMOJO_LINK}?${params.toString()}`, "_blank", "noopener,noreferrer");
  };

  const handleDownload = async (mediaItem) => {
    if (!session?.access_token) return;
    setDownloadingId(mediaItem.id);

    try {
      const res = await fetch(`${API_URL}/api/media/${mediaItem.id}/download`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        alert(errData.detail || "Active membership required to download.");
        return;
      }

      const data = await res.json();
      const targetUrl = data.download_url || data.url;
      if (targetUrl) {
        const link = document.createElement("a");
        link.href = targetUrl;
        link.download = mediaItem.title || "shruti-editorial-download";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (err) {
      console.error("Download error:", err);
      alert("Failed to generate download link.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleAdminUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile || !uploadTitle.trim() || !session?.access_token) return;
    setUploading(true);

    try {
      const contentType = uploadFile.type || "application/octet-stream";
      const mediaType = contentType.startsWith("video/") ? "video" : "image";
      const fileSizeMb = Number((uploadFile.size / (1024 * 1024)).toFixed(2));

      // 1. Request presigned R2 PUT URLs from FastAPI
      const prepRes = await fetch(`${API_URL}/api/admin/prepare-upload`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          preview_filename: uploadFile.name,
          preview_type: contentType,
          vault_filename: uploadFile.name,
          vault_type: contentType,
        }),
      });

      if (!prepRes.ok) {
        const errData = await prepRes.json().catch(() => ({}));
        throw new Error(errData.detail || "Failed to prepare upload");
      }

      const {
        preview_put_url,
        vault_put_url,
        public_preview_url,
        vault_object_key,
      } = await prepRes.json();

      // 2. Upload file directly to Cloudflare R2 buckets
      const [prevPut, vaultPut] = await Promise.all([
        fetch(preview_put_url, {
          method: "PUT",
          headers: { "Content-Type": contentType },
          body: uploadFile,
        }),
        fetch(vault_put_url, {
          method: "PUT",
          headers: { "Content-Type": contentType },
          body: uploadFile,
        }),
      ]);

      if (!prevPut.ok || !vaultPut.ok) {
        throw new Error("Cloudflare R2 upload failed. Check R2 bucket CORS for singh-editorial-studios.vercel.app.");
      }

      // 3. Save media metadata in Supabase 'media_items'
      const saveRes = await fetch(`${API_URL}/api/admin/save-media`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          title: uploadTitle.trim(),
          media_type: mediaType,
          preview_url: public_preview_url,
          vault_object_key,
          file_size_mb: fileSizeMb,
        }),
      });

      if (!saveRes.ok) {
        const errData = await saveRes.json().catch(() => ({}));
        throw new Error(errData.detail || "Failed to save media record");
      }

      setUploadTitle("");
      setUploadFile(null);
      setShowUploadModal(false);
      await fetchProfileAndMedia(session.access_token);
    } catch (err) {
      alert(err.message || "Error uploading editorial item.");
    } finally {
      setUploading(false);
    }
  };

  const isAdmin =
    profile?.role?.toLowerCase() === "admin" ||
    profile?.is_admin === true;

  const isUnlocked =
    isAdmin ||
    profile?.subscription_status === "active" ||
    profile?.status === "active" ||
    profile?.is_subscribed === true;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p className="text-sm text-zinc-400">Loading Shruti Editorial Studio...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Navbar */}
      <header className="w-full border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <a href="/" className="text-lg font-bold tracking-tight text-white">
            Shruti Editorial Studio
          </a>

          {session && (
            <div className="flex items-center gap-3 sm:gap-4">
              {isAdmin && (
                <button
                  onClick={() => setShowUploadModal(true)}
                  className="px-3.5 py-1.5 text-xs sm:text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition"
                >
                  + Publish Set
                </button>
              )}
              <span className="text-xs sm:text-sm text-zinc-300 font-medium">Collections</span>
              <button
                onClick={handleLogout}
                className="px-3 py-1.5 text-xs sm:text-sm text-zinc-300 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition"
              >
                Logout
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full">
        {!session ? (
          <div className="px-4 pb-8">
            <PublicHeroPricing />

            {/* Auth Card */}
            <div className="max-w-md mx-auto bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-2xl">
              <h2 className="text-xl font-bold text-white mb-5">
                {isSignUp ? "Create Member Account" : "Member Sign In"}
              </h2>

              {authError && (
                <div className="mb-4 px-3.5 py-2.5 text-xs sm:text-sm text-red-300 bg-red-950/60 border border-red-800/70 rounded-lg">
                  {authError}
                </div>
              )}

              {authMessage && (
                <div className="mb-4 px-3.5 py-2.5 text-xs sm:text-sm text-emerald-300 bg-emerald-950/60 border border-emerald-800/70 rounded-lg">
                  {authMessage}
                </div>
              )}

              <form onSubmit={handleAuthSubmit} className="space-y-4">
                <div>
                  <input
                    type="email"
                    required
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Password (min 6 chars)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submittingAuth}
                  className="w-full py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg transition"
                >
                  {submittingAuth
                    ? "Please wait..."
                    : isSignUp
                    ? "Create Account"
                    : "Log In"}
                </button>
              </form>

              <div className="mt-5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setIsSignUp(!isSignUp);
                    setAuthError("");
                    setAuthMessage("");
                  }}
                  className="text-xs text-zinc-400 hover:text-zinc-200 transition"
                >
                  {isSignUp
                    ? "Already have an account? Log In"
                    : "Need a member account? Sign Up"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            {/* Membership Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 mb-8">
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-white">
                  Editorial Photography Collections
                </h1>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                  Hover over lookbook reels to preview. Unlock full-resolution downloads with a 7-day pass.
                </p>
              </div>

              {isUnlocked ? (
                <span className="inline-flex items-center self-start sm:self-auto px-4 py-2 text-xs sm:text-sm font-semibold text-emerald-300 bg-emerald-950/80 border border-emerald-800/70 rounded-xl">
                  Active Member
                </span>
              ) : (
                <button
                  onClick={handleSubscribe}
                  className="self-start sm:self-auto px-5 py-2.5 text-xs sm:text-sm font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition shadow-lg"
                >
                  Unlock All Downloads (₹17)
                </button>
              )}
            </div>

            {/* Editorial Grid */}
            {loadingData ? (
              <div className="text-center py-16 text-sm text-zinc-400">
                Loading editorial collections...
              </div>
            ) : mediaList.length === 0 ? (
              <div className="text-center py-16 text-sm text-zinc-500 border border-dashed border-zinc-800 rounded-2xl">
                New editorial collections coming soon.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {mediaList.map((item) => {
                  const mediaType = (item.media_type || item.type || "image").toLowerCase();
                  const isVideo = mediaType.includes("video");
                  const sizeLabel = formatFileSize(item);

                  return (
                    <div
                      key={item.id}
                      className="group bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden flex flex-col shadow-lg"
                    >
                      <div className="relative aspect-[4/5] bg-zinc-950 overflow-hidden">
                        {isVideo ? (
                          <video
                            src={item.preview_url}
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                            onMouseLeave={(e) => {
                              e.currentTarget.pause();
                              e.currentTarget.currentTime = 0;
                            }}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={item.preview_url}
                            alt={item.title || "Editorial preview"}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-300"
                          />
                        )}

                        {sizeLabel && (
                          <span className="absolute top-3 right-3 px-2.5 py-1 text-[11px] font-medium bg-black/75 text-zinc-200 backdrop-blur rounded-md border border-white/10">
                            {sizeLabel}
                          </span>
                        )}
                      </div>

                      <div className="p-4 flex items-center justify-between gap-3 bg-zinc-900">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-white truncate">
                            {item.title || "Editorial Portrait"}
                          </h3>
                          <p className="text-xs text-zinc-400 capitalize mt-0.5">
                            {isVideo ? "Lookbook Reel" : "Editorial Photo"}
                          </p>
                        </div>

                        {isUnlocked ? (
                          <button
                            onClick={() => handleDownload(item)}
                            disabled={downloadingId === item.id}
                            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg transition"
                          >
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V3"
                              />
                            </svg>
                            {downloadingId === item.id ? "Preparing..." : "Download"}
                          </button>
                        ) : (
                          <button
                            onClick={handleSubscribe}
                            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg transition"
                          >
                            <svg
                              className="w-3.5 h-3.5 text-zinc-400"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              viewBox="0 0 24 24"
                            >
                              <rect x="5" y="11" width="14" height="10" rx="2" />
                              <path d="M8 11V7a4 4 0 018 0v4" />
                            </svg>
                            Get Pass
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Admin Publish Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white">Publish New Editorial Item</h2>
              <button
                onClick={() => setShowUploadModal(false)}
                className="text-zinc-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAdminUpload} className="space-y-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Formal Portrait Series I"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Full-Resolution Photo or Lookbook Video
                </label>
                <input
                      type="file"
                      required
                      accept="image/*,video/*,.avif,.heic,.heif,.jfif,.webp"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      className="w-full text-xs text-zinc-300 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-zinc-800 file:text-white hover:file:bg-zinc-700"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg"
                >
                  {uploading ? "Publishing..." : "Publish Item"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Compliance Policy Footer */}
      <ComplianceFooter />
    </div>
  );
}