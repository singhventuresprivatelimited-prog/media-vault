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

function formatSetBadge(setItem) {
  const parts = [];
  if (setItem.photo_count > 0) {
    parts.push(`${setItem.photo_count} ${setItem.photo_count === 1 ? "Photo" : "Photos"}`);
  }
  if (setItem.video_count > 0) {
    parts.push(`${setItem.video_count} ${setItem.video_count === 1 ? "Video" : "Videos"}`);
  }
  return parts.length > 0 ? parts.join(" · ") : `${setItem.total_count || 0} Files`;
}

function stripExtension(filename) {
  return filename.replace(/\.[^/.]+$/, "");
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

  // User profile & sets state
  const [profile, setProfile] = useState(null);
  const [setsList, setSetsList] = useState([]);
  const [selectedSetId, setSelectedSetId] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  // Admin modal state (create new set OR add files to existing set)
  const [uploadModalMode, setUploadModalMode] = useState(null); // "create" | "append" | null
  const [setTitle, setSetTitle] = useState("");
  const [coverFile, setCoverFile] = useState(null);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");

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

  const fetchProfileAndSets = useCallback(async (accessToken) => {
    if (!accessToken) return;
    setLoadingData(true);
    try {
      const headers = { Authorization: `Bearer ${accessToken}` };
      const [meRes, setsRes] = await Promise.all([
        fetch(`${API_URL}/api/me`, { headers }),
        fetch(`${API_URL}/api/sets`, { headers }),
      ]);

      if (meRes.ok) {
        const meData = await meRes.json();
        setProfile(meData);
      }

      if (setsRes.ok) {
        const setsData = await setsRes.json();
        setSetsList(Array.isArray(setsData) ? setsData : []);
      }
    } catch (err) {
      console.error("Failed to fetch studio sets:", err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (session?.access_token) {
      fetchProfileAndSets(session.access_token);
    } else {
      setProfile(null);
      setSetsList([]);
      setSelectedSetId(null);
    }
  }, [session, fetchProfileAndSets]);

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
    setSetsList([]);
    setSelectedSetId(null);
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

  const openCreateSetModal = () => {
    setSetTitle("");
    setCoverFile(null);
    setSelectedFiles([]);
    setUploadProgress("");
    setUploadModalMode("create");
  };

  const openAppendFilesModal = () => {
    setCoverFile(null);
    setSelectedFiles([]);
    setUploadProgress("");
    setUploadModalMode("append");
  };

  const closeUploadModal = () => {
    if (uploading) return;
    setUploadModalMode(null);
    setSetTitle("");
    setCoverFile(null);
    setSelectedFiles([]);
    setUploadProgress("");
  };

  const handlePublishOrAppendSet = async (e) => {
    e.preventDefault();
    if (!session?.access_token || selectedFiles.length === 0) return;
    if (uploadModalMode === "create" && (!setTitle.trim() || !coverFile)) return;

    setUploading(true);
    setUploadProgress("Preparing R2 upload links...");

    try {
      const filesDescriptor = selectedFiles.map((f) => ({
        filename: f.name,
        content_type: f.type || "application/octet-stream",
      }));

      const prepBody = {
        cover:
          uploadModalMode === "create" && coverFile
            ? {
                filename: coverFile.name,
                content_type: coverFile.type || "image/jpeg",
              }
            : null,
        files: filesDescriptor,
      };

      const prepRes = await fetch(`${API_URL}/api/admin/prepare-set-upload`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(prepBody),
      });

      if (!prepRes.ok) {
        const errData = await prepRes.json().catch(() => ({}));
        throw new Error(errData.detail || "Failed to prepare set upload");
      }

      const { cover: preparedCover, files: preparedFiles } = await prepRes.json();

      // 1. Upload front cover banner if creating a new set
      if (uploadModalMode === "create" && coverFile && preparedCover) {
        setUploadProgress("Uploading front cover banner...");
        const coverPut = await fetch(preparedCover.cover_put_url, {
          method: "PUT",
          headers: { "Content-Type": coverFile.type || "image/jpeg" },
          body: coverFile,
        });
        if (!coverPut.ok) {
          throw new Error("Cover upload to R2 failed. Verify R2 bucket CORS policy.");
        }
      }

      // 2. Upload all selected photos & videos inside the set
      const uploadedItems = [];
      for (let i = 0; i < selectedFiles.length; i++) {
        const fileObj = selectedFiles[i];
        const prep = preparedFiles[i];
        const contentType = fileObj.type || "application/octet-stream";
        const mediaType = contentType.startsWith("video/") ? "video" : "image";
        const fileSizeMb = Number((fileObj.size / (1024 * 1024)).toFixed(2));

        setUploadProgress(`Uploading file ${i + 1} of ${selectedFiles.length} (${fileObj.name})...`);

        const [prevPut, vaultPut] = await Promise.all([
          fetch(prep.preview_put_url, {
            method: "PUT",
            headers: { "Content-Type": contentType },
            body: fileObj,
          }),
          fetch(prep.vault_put_url, {
            method: "PUT",
            headers: { "Content-Type": contentType },
            body: fileObj,
          }),
        ]);

        if (!prevPut.ok || !vaultPut.ok) {
          throw new Error(`R2 upload failed on "${fileObj.name}".`);
        }

        uploadedItems.push({
          title: stripExtension(fileObj.name) || `Item ${i + 1}`,
          media_type: mediaType,
          preview_url: prep.public_preview_url,
          vault_object_key: prep.vault_object_key,
          file_size_mb: fileSizeMb,
        });
      }

      // 3. Save the set folder & child items in Supabase
      setUploadProgress("Saving collection folder...");
      if (uploadModalMode === "create") {
        const createRes = await fetch(`${API_URL}/api/admin/create-set`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            title: setTitle.trim(),
            cover_url: preparedCover.public_cover_url,
            items: uploadedItems,
          }),
        });
        if (!createRes.ok) {
          const errData = await createRes.json().catch(() => ({}));
          throw new Error(errData.detail || "Failed to save set folder");
        }
      } else if (uploadModalMode === "append" && selectedSetId) {
        const appendRes = await fetch(`${API_URL}/api/admin/sets/${selectedSetId}/items`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ items: uploadedItems }),
        });
        if (!appendRes.ok) {
          const errData = await appendRes.json().catch(() => ({}));
          throw new Error(errData.detail || "Failed to add files to set");
        }
      }

      setUploadModalMode(null);
      setSetTitle("");
      setCoverFile(null);
      setSelectedFiles([]);
      setUploadProgress("");
      await fetchProfileAndSets(session.access_token);
    } catch (err) {
      alert(err.message || "Error publishing editorial set.");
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

  const activeSet = setsList.find((s) => s.id === selectedSetId) || null;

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
          <button
            type="button"
            onClick={() => setSelectedSetId(null)}
            className="text-lg font-bold tracking-tight text-white hover:text-zinc-200 transition"
          >
            Shruti Editorial Studio
          </button>

          {session && (
            <div className="flex items-center gap-3 sm:gap-4">
              {isAdmin && (
                <button
                  onClick={openCreateSetModal}
                  className="px-3.5 py-1.5 text-xs sm:text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition"
                >
                  + Publish Set
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedSetId(null)}
                className="text-xs sm:text-sm text-zinc-300 hover:text-white font-medium transition"
              >
                Collections
              </button>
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
        ) : activeSet ? (
          /* INSIDE A SET FOLDER VIEW */
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 mb-8">
              <div>
                <button
                  type="button"
                  onClick={() => setSelectedSetId(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300 mb-2 transition"
                >
                  ← Back to All Sets
                </button>
                <h1 className="text-xl sm:text-2xl font-bold text-white">{activeSet.title}</h1>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                  {formatSetBadge(activeSet)} · Hover over lookbook reels to preview.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isAdmin && !activeSet.is_legacy && (
                  <button
                    onClick={openAppendFilesModal}
                    className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-xl transition"
                  >
                    + Add Files to Set
                  </button>
                )}

                {isUnlocked ? (
                  <span className="inline-flex items-center px-4 py-2 text-xs sm:text-sm font-semibold text-emerald-300 bg-emerald-950/80 border border-emerald-800/70 rounded-xl">
                    Active Member
                  </span>
                ) : (
                  <button
                    onClick={handleSubscribe}
                    className="px-5 py-2.5 text-xs sm:text-sm font-semibold text-zinc-950 bg-amber-500 hover:bg-amber-400 rounded-xl transition shadow-lg"
                  >
                    Unlock All Downloads (₹17)
                  </button>
                )}
              </div>
            </div>

            {/* Grid of Photos & Videos Inside This Set */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {activeSet.items.map((item) => {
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
                          alt={item.title || "Editorial item"}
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
                          {item.title || "Editorial Item"}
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
                          Get Pass
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* ALL SETS / FOLDERS OVERVIEW */
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 mb-8">
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-white">
                  Editorial Photography Collections
                </h1>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1">
                  Open any editorial set folder to browse full-resolution photos and lookbook videos.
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

            {loadingData ? (
              <div className="text-center py-16 text-sm text-zinc-400">
                Loading editorial sets...
              </div>
            ) : setsList.length === 0 ? (
              <div className="text-center py-16 text-sm text-zinc-500 border border-dashed border-zinc-800 rounded-2xl">
                New editorial collections coming soon.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {setsList.map((setItem) => (
                  <div
                    key={setItem.id}
                    onClick={() => setSelectedSetId(setItem.id)}
                    className="group cursor-pointer bg-zinc-900 border border-zinc-800 hover:border-indigo-500/70 rounded-2xl overflow-hidden flex flex-col shadow-lg transition"
                  >
                    <div className="relative aspect-[4/5] bg-zinc-950 overflow-hidden">
                      <img
                        src={setItem.cover_url}
                        alt={setItem.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition duration-300"
                      />
                      <span className="absolute top-3 right-3 px-2.5 py-1 text-[11px] font-semibold bg-black/80 text-white backdrop-blur rounded-md border border-white/10">
                        {formatSetBadge(setItem)}
                      </span>
                    </div>

                    <div className="p-4 flex items-center justify-between gap-3 bg-zinc-900">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-white truncate">
                          {setItem.title}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Editorial Set Folder
                        </p>
                      </div>

                      <span className="shrink-0 inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 group-hover:bg-indigo-500 rounded-lg transition">
                        Open Set →
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Admin Publish Set / Append Files Modal */}
      {uploadModalMode && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-white">
                {uploadModalMode === "create"
                  ? "Publish New Editorial Set"
                  : `Add Files to "${activeSet?.title || "Set"}"`}
              </h2>
              <button
                onClick={closeUploadModal}
                disabled={uploading}
                className="text-zinc-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handlePublishOrAppendSet} className="space-y-4">
              {uploadModalMode === "create" && (
                <>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Set / Folder Title
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Series 1 — Studio Collection"
                      value={setTitle}
                      onChange={(e) => setSetTitle(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-zinc-950 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      1. Front Cover / Banner Picture
                    </label>
                    <input
                      type="file"
                      required
                      accept="image/*,.avif,.heic,.heif,.jfif,.webp"
                      onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
                      className="w-full text-xs text-zinc-300 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-zinc-800 file:text-white hover:file:bg-zinc-700"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  {uploadModalMode === "create"
                    ? "2. Photos & Videos Inside This Set (Select Multiple)"
                    : "Select Photos & Videos to Add (Multiple Allowed)"}
                </label>
                <input
                  type="file"
                  required
                  multiple
                  accept="image/*,video/*,.avif,.heic,.heif,.jfif,.webp"
                  onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
                  className="w-full text-xs text-zinc-300 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-zinc-800 file:text-white hover:file:bg-zinc-700"
                />
                {selectedFiles.length > 0 && (
                  <p className="text-[11px] text-emerald-400 mt-1.5">
                    {selectedFiles.length} {selectedFiles.length === 1 ? "file" : "files"} selected
                  </p>
                )}
              </div>

              {uploadProgress && (
                <div className="px-3 py-2 text-xs text-indigo-300 bg-indigo-950/60 border border-indigo-800/60 rounded-lg">
                  {uploadProgress}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeUploadModal}
                  disabled={uploading}
                  className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded-lg"
                >
                  {uploading
                    ? "Uploading..."
                    : uploadModalMode === "create"
                    ? "Publish Set"
                    : "Add to Set"}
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