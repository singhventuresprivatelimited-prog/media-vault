import React, { useState, useEffect, useCallback } from "react";
import { createClient } from "@supabase/supabase-js";
import { PublicHeroPricing, ComplianceFooter } from "./components/ComplianceAndPricing";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000").replace(/\/$/, "");

function formatFileSize(item) {
  if (item.file_size) return item.file_size;
  if (!item.size_bytes) return null;
  const mb = item.size_bytes / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
}

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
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

  // User profile & media library state
  const [profile, setProfile] = useState(null);
  const [mediaList, setMediaList] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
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
      console.error("Failed to fetch data:", err);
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

  const handleSubscribe = async () => {
    if (!session?.access_token || checkoutLoading) return;
    setCheckoutLoading(true);

    try {
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        alert("Could not load Razorpay checkout SDK. Check your internet connection.");
        return;
      }

      const res = await fetch(`${API_URL}/api/subscriptions/create`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (!res.ok) {
        throw new Error(`Subscription creation failed with status ${res.status}`);
      }

      const data = await res.json();

      const options = {
        key: data.key_id || data.razorpay_key_id,
        subscription_id: data.subscription_id || data.id,
        name: "MediaVault",
        description: "Media Vault Pro — Full-Resolution Access",
        prefill: {
          email: session.user?.email || "",
        },
        theme: {
          color: "#4f46e5",
        },
        handler: async function () {
          // Poll /api/me briefly while webhook activates subscription
          for (let attempt = 0; attempt < 5; attempt++) {
            await new Promise((r) => setTimeout(r, 2000));
            const checkRes = await fetch(`${API_URL}/api/me`, {
              headers: { Authorization: `Bearer ${session.access_token}` },
            });
            if (checkRes.ok) {
              const updatedProfile = await checkRes.json();
              setProfile(updatedProfile);
              if (updatedProfile.subscription_status === "active") break;
            }
          }
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.open();
    } catch (err) {
      console.error("Checkout error:", err);
      alert("Could not start subscription checkout. Check backend terminal.");
    } finally {
      setCheckoutLoading(false);
    }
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
        alert(errData.detail || "Active subscription required to download.");
        return;
      }

      const data = await res.json();
      const targetUrl = data.download_url || data.url;
      if (targetUrl) {
        const link = document.createElement("a");
        link.href = targetUrl;
        link.download = mediaItem.title || "mediavault-download";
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
      const formData = new FormData();
      formData.append("title", uploadTitle.trim());
      formData.append("file", uploadFile);

      const res = await fetch(`${API_URL}/api/media/upload`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Upload failed");
      }

      setUploadTitle("");
      setUploadFile(null);
      setShowUploadModal(false);
      await fetchProfileAndMedia(session.access_token);
    } catch (err) {
      alert(err.message || "Error uploading media.");
    } finally {
      setUploading(false);
    }
  };

  const isUnlocked =
    profile?.is_admin ||
    profile?.subscription_status === "active" ||
    profile?.is_subscribed === true;

  if (authLoading) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p className="text-sm text-zinc-400">Loading MediaVault...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Top Navbar */}
      <header className="w-full border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <a href="/" className="text-lg font-bold tracking-tight text-white">
            MediaVault
          </a>

          {session && (
            <div className="flex items-center gap-3 sm:gap-4">
              {profile?.is_admin && (
                <button
                  onClick={() => setShowUploadModal(true)}
                  className="px-3.5 py-1.5 text-xs sm:text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition"
                >
                  + Upload
                </button>
              )}
              <span className="text-xs sm:text-sm text-zinc-300 font-medium">Gallery</span>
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
                {isSignUp ? "Create an Account" : "Sign In to Media Vault"}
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
                    ? "Sign Up"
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
                    : "Need an account? Sign Up"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            {/* Subscription Banner */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 mb-8">
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-white">
                  Full-Resolution Library
                </h1>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                  Hover over videos to preview. Subscribe once to unlock all downloads.
                </p>
              </div>

              {isUnlocked ? (
                <span className="inline-flex items-center self-start sm:self-auto px-4 py-2 text-xs sm:text-sm font-semibold text-emerald-300 bg-emerald-950/80 border border-emerald-800/70 rounded-xl">
                  Active Member
                </span>
              ) : (
                <button
                  onClick={handleSubscribe}
                  disabled={checkoutLoading}
                  className="self-start sm:self-auto px-5 py-2.5 text-xs sm:text-sm font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 rounded-xl transition shadow-lg"
                >
                  {checkoutLoading ? "Starting Checkout..." : "Unlock All Downloads"}
                </button>
              )}
            </div>

            {/* Media Grid */}
            {loadingData ? (
              <div className="text-center py-16 text-sm text-zinc-400">
                Loading media library...
              </div>
            ) : mediaList.length === 0 ? (
              <div className="text-center py-16 text-sm text-zinc-500 border border-dashed border-zinc-800 rounded-2xl">
                No media uploaded yet.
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
                            alt={item.title || "Media preview"}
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
                            {item.title || "Untitled Media"}
                          </h3>
                          <p className="text-xs text-zinc-400 capitalize mt-0.5">
                            {isVideo ? "Video" : "Image"}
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
                            disabled={checkoutLoading}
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
                            Subscribe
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

      {/* Admin Upload Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white">Upload New Media</h2>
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
                  placeholder="e.g. Studio Shoot Vol. 1"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Full-Resolution Image or Video
                </label>
                <input
                  type="file"
                  required
                  accept="image/*,video/*"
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
                  {uploading ? "Uploading..." : "Upload to R2"}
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