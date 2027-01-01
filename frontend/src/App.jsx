import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const INSTAMOJO_LINK = "https://imjo.in/ECPvBz";
const CONSENT_VERSION = "v1.0-2027-01";
const AGE_STORAGE_KEY = "singh_age_18_verified";
const AGE_TIME_STORAGE_KEY = "singh_age_18_verified_at";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

async function getFreshAccessToken(fallbackSession) {
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token || fallbackSession?.access_token || "";
}

async function uploadToR2(putUrl, file, contentType) {
  const res = await fetch(putUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!res.ok) {
    throw new Error(`R2 HTTP ${res.status} while uploading ${file.name}`);
  }
}

// ---------------------------------------------------------------------------
// 1. Page-Load 18+ Age Gate Modal
// ---------------------------------------------------------------------------
function AgeGateModal({ onVerified }) {
  const [checked, setChecked] = useState(false);

  const handleEnterSite = (e) => {
    e.preventDefault();
    if (!checked) return;

    const confirmedAt = new Date().toISOString();
    localStorage.setItem(AGE_STORAGE_KEY, "true");
    localStorage.setItem(AGE_TIME_STORAGE_KEY, confirmedAt);
    onVerified(confirmedAt);
  };

  return (
    <div style={styles.ageGateBackdrop}>
      <div style={styles.ageGateCard}>
        <div style={styles.badge}>ADULTS ONLY (18+)</div>
        <h2 style={{ margin: "0 0 10px", fontSize: "1.6rem" }}>
          Singh Editorial Studio
        </h2>
        <p
          style={{
            color: "#a1a1aa",
            fontSize: "0.92rem",
            lineHeight: 1.5,
            margin: "0 0 18px",
          }}
        >
          This website contains 18+ editorial photography and member-exclusive series.
          Please confirm your age to view the website.
        </p>

        <form onSubmit={handleEnterSite}>
          <div style={styles.consentBox}>
            <label htmlFor="page-load-age-18" style={styles.consentLabel}>
              <input
                id="page-load-age-18"
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                style={styles.checkbox}
              />
              <span>
                I confirm that I am <strong>18 years of age or older</strong> and agree to
                view 18+ editorial content.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={!checked}
            style={{
              ...styles.primaryBtn,
              width: "100%",
              padding: "12px 16px",
              opacity: checked ? 1 : 0.45,
              cursor: checked ? "pointer" : "not-allowed",
            }}
          >
            Enter Website
          </button>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Hero & Clean Subscription Pricing Card
// ---------------------------------------------------------------------------
function PublicHeroPricing({ session, isSubscribed, onOpenAuth }) {
  const handleSubscribe = () => {
    if (!session?.user) {
      onOpenAuth();
      return;
    }
    window.location.href = INSTAMOJO_LINK;
  };

  return (
    <section className="hero-section" style={styles.hero}>
      <div style={styles.badge}>18+ EXCLUSIVE EDITORIAL ARCHIVE</div>
      <h1 style={styles.heroTitle}>Singh Editorial Studio</h1>
      <p style={styles.heroSubtitle}>
        Curated 4:5 vertical fashion series, private studio sets, and high-resolution
        member editions.
      </p>

      {isSubscribed ? (
        <div style={styles.activeMemberPill}>
          Active Member — Full Vault Access Unlocked
        </div>
      ) : (
        <div style={styles.pricingCard}>
          <div style={styles.priceRow}>
            <span style={styles.priceAmount}>₹17</span>
            <span style={styles.pricePeriod}>/ All-Access Pass</span>
          </div>
          <p style={styles.priceDesc}>
            Unlock full-resolution downloads across all published Singh Editorial Studio
            series.
          </p>

          <button
            type="button"
            onClick={handleSubscribe}
            style={{
              ...styles.primaryBtn,
              width: "100%",
              padding: "12px 16px",
            }}
          >
            {!session?.user ? "Sign In & Subscribe (₹17)" : "Subscribe Now — ₹17"}
          </button>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 3. Admin Modal: Create New Published Set
// ---------------------------------------------------------------------------
function CreateSetModal({ session, onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [coverFile, setCoverFile] = useState(null);
  const [mediaFiles, setMediaFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [statusText, setStatusText] = useState("");

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!mediaFiles.length) {
      alert("Select at least one image or video for the set.");
      return;
    }
    if (!API_BASE) {
      alert("VITE_API_URL is not configured in Vercel.");
      return;
    }

    setUploading(true);
    try {
      const token = await getFreshAccessToken(session);
      const filesArray = Array.from(mediaFiles);

      // Stage 1: Prepare presigned URLs on Render
      setStatusText("Preparing upload URLs...");
      let prepRes;
      try {
        prepRes = await fetch(`${API_BASE}/admin/prepare-set-upload`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            cover: coverFile
              ? { filename: coverFile.name, content_type: coverFile.type || "image/jpeg" }
              : null,
            items: filesArray.map((f) => ({
              filename: f.name,
              content_type: f.type || "image/jpeg",
            })),
          }),
        });
      } catch (err) {
        throw new Error(`Stage 1 (Backend ${API_BASE}) unreachable: ${err.message}`);
      }

      if (!prepRes.ok) {
        const errData = await prepRes.json().catch(() => ({}));
        throw new Error(
          `Stage 1 failed (${prepRes.status}): ${errData.detail || prepRes.statusText}`
        );
      }
      const prepData = await prepRes.json();

      // Stage 2: Upload cover banner to R2
      if (coverFile && prepData.cover) {
        setStatusText("Uploading cover banner...");
        try {
          await uploadToR2(
            prepData.cover.put_url,
            coverFile,
            coverFile.type || "image/jpeg"
          );
        } catch (err) {
          throw new Error(`Stage 2 (Cover R2 CORS/Upload): ${err.message}`);
        }
      }

      // Stage 3: Upload preview & vault files in parallel batches of 3
      const uploadedItems = new Array(filesArray.length);
      let completed = 0;
      const CONCURRENCY = 3;

      for (let start = 0; start < filesArray.length; start += CONCURRENCY) {
        const batch = filesArray.slice(start, start + CONCURRENCY);
        setStatusText(`Uploading ${completed + 1}–${Math.min(start + CONCURRENCY, filesArray.length)} of ${filesArray.length}...`);

        await Promise.all(
          batch.map(async (file, offset) => {
            const idx = start + offset;
            const target = prepData.items[idx];
            const contentType = file.type || "image/jpeg";

            try {
              await Promise.all([
                uploadToR2(target.preview_put_url, file, contentType),
                uploadToR2(target.vault_put_url, file, contentType),
              ]);
            } catch (err) {
              throw new Error(`Stage 3 (R2 CORS/Upload for ${file.name}): ${err.message}`);
            }

            uploadedItems[idx] = {
              title: file.name.replace(/\.[^/.]+$/, ""),
              media_type: contentType.startsWith("video/") ? "video" : "image",
              preview_key: target.preview_key,
              vault_key: target.vault_key,
            };
            completed += 1;
          })
        );
      }

      // Stage 4: Register set in Supabase
      setStatusText("Publishing set...");
      const createRes = await fetch(`${API_BASE}/admin/create-set`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title,
          description,
          cover_key: prepData.cover?.cover_key || null,
          items: uploadedItems,
        }),
      });

      if (!createRes.ok) {
        const errData = await createRes.json().catch(() => ({}));
        throw new Error(
          `Stage 4 (Save set ${createRes.status}): ${errData.detail || createRes.statusText}`
        );
      }

      const created = await createRes.json();
      onCreated(created.set);
      onClose();
    } catch (err) {
      alert(err.message);
    } finally {
      setUploading(false);
      setStatusText("");
    }
  };

  return (
    <div style={styles.modalBackdrop}>
      <div style={styles.modalCard}>
        <h2 style={{ marginTop: 0 }}>Publish New Editorial Set</h2>
        <form onSubmit={handleCreate}>
          <div style={styles.fieldGroup}>
            <label>Series Title</label>
            <input
              type="text"
              required
              placeholder="e.g., Series 01 — Midnight Velvet"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={uploading}
              style={styles.input}
            />
          </div>

          <div style={styles.fieldGroup}>
            <label>Description</label>
            <textarea
              rows={2}
              placeholder="Optional editorial notes..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={uploading}
              style={styles.input}
            />
          </div>

          <div style={styles.fieldGroup}>
            <label>Cover Banner (Optional — defaults to first image)</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setCoverFile(e.target.files?.[0] || null)}
              disabled={uploading}
              style={styles.input}
            />
          </div>

          <div style={styles.fieldGroup}>
            <label>Set Images / Videos (Multiple)</label>
            <input
              type="file"
              multiple
              required
              accept="image/*,video/*"
              onChange={(e) => setMediaFiles(e.target.files || [])}
              disabled={uploading}
              style={styles.input}
            />
          </div>

          <div style={styles.modalActions}>
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              style={styles.secondaryBtn}
            >
              Cancel
            </button>
            <button type="submit" disabled={uploading} style={styles.primaryBtn}>
              {uploading ? statusText || "Uploading Set..." : "Publish Set"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Admin Modal: Edit Published Set (Rename, Remove Images, Add Images)
// ---------------------------------------------------------------------------
function EditSetModal({ set, session, onClose, onSetUpdated }) {
  const [title, setTitle] = useState(set.title || "");
  const [description, setDescription] = useState(set.description || "");
  const [items, setItems] = useState([]);
  const [newFiles, setNewFiles] = useState([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [busy, setBusy] = useState(false);

  const fetchItems = async () => {
    setLoadingItems(true);
    const { data } = await supabase
      .from("media_items")
      .select("*")
      .eq("set_id", set.id)
      .order("created_at", { ascending: true });
    setItems(data || []);
    setLoadingItems(false);
  };

  useEffect(() => {
    fetchItems();
  }, [set.id]);

  const handleRemoveItem = async (itemId) => {
    if (!window.confirm("Remove this file permanently from the published set?")) {
      return;
    }
    setBusy(true);
    try {
      const token = await getFreshAccessToken(session);
      const res = await fetch(`${API_BASE}/admin/items/${itemId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || `Failed to remove image (${res.status})`);
      }
      setItems((prev) => prev.filter((item) => item.id !== itemId));
      onSetUpdated();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const token = await getFreshAccessToken(session);

      if (title !== set.title || description !== (set.description || "")) {
        const patchRes = await fetch(`${API_BASE}/admin/sets/${set.id}`, {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ title, description }),
        });
        if (!patchRes.ok) {
          const errData = await patchRes.json().catch(() => ({}));
          throw new Error(errData.detail || `Failed to update set (${patchRes.status})`);
        }
      }

      const filesArray = Array.from(newFiles);
      if (filesArray.length > 0) {
        const prepRes = await fetch(`${API_BASE}/admin/prepare-set-upload`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            cover: null,
            items: filesArray.map((f) => ({
              filename: f.name,
              content_type: f.type || "image/jpeg",
            })),
          }),
        });
        if (!prepRes.ok) {
          const errData = await prepRes.json().catch(() => ({}));
          throw new Error(errData.detail || `Prepare upload failed (${prepRes.status})`);
        }
        const prepData = await prepRes.json();

        const appendedItems = [];
        for (let i = 0; i < filesArray.length; i++) {
          const file = filesArray[i];
          const target = prepData.items[i];
          const contentType = file.type || "image/jpeg";

          await Promise.all([
            uploadToR2(target.preview_put_url, file, contentType),
            uploadToR2(target.vault_put_url, file, contentType),
          ]);

          appendedItems.push({
            title: file.name.replace(/\.[^/.]+$/, ""),
            media_type: contentType.startsWith("video/") ? "video" : "image",
            preview_key: target.preview_key,
            vault_key: target.vault_key,
          });
        }

        const appendRes = await fetch(`${API_BASE}/admin/sets/${set.id}/items`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ items: appendedItems }),
        });
        if (!appendRes.ok) {
          const errData = await appendRes.json().catch(() => ({}));
          throw new Error(errData.detail || `Failed to append images (${appendRes.status})`);
        }
      }

      onSetUpdated();
      onClose();
    } catch (err) {
      alert(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={styles.modalBackdrop}>
      <div style={{ ...styles.modalCard, width: "min(720px, 94vw)" }}>
        <h2 style={{ marginTop: 0 }}>Edit Published Set: {set.title}</h2>
        <form onSubmit={handleSave}>
          <div style={styles.fieldGroup}>
            <label>Set Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={styles.fieldGroup}>
            <label>Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={styles.input}
            />
          </div>

          <div style={styles.fieldGroup}>
            <label>Published Images in Set ({items.length})</label>
            {loadingItems ? (
              <p style={{ color: "#a1a1aa" }}>Loading set items...</p>
            ) : items.length === 0 ? (
              <p style={{ color: "#a1a1aa" }}>No images left in this set.</p>
            ) : (
              <div style={styles.editThumbGrid}>
                {items.map((item) => (
                  <div key={item.id} style={styles.editThumbCard}>
                    <img
                      src={item.preview_url}
                      alt={item.title || ""}
                      style={styles.editThumbImg}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      disabled={busy}
                      title="Remove image from set"
                      style={styles.removeThumbBtn}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={styles.fieldGroup}>
            <label>Add More Images / Videos to This Set</label>
            <input
              type="file"
              multiple
              accept="image/*,video/*"
              onChange={(e) => setNewFiles(e.target.files || [])}
              style={styles.input}
            />
            {newFiles.length > 0 && (
              <small style={{ color: "#34d399" }}>
                {newFiles.length} new file(s) ready to add on Save
              </small>
            )}
          </div>

          <div style={styles.modalActions}>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              style={styles.secondaryBtn}
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} style={styles.primaryBtn}>
              {busy ? "Saving Changes..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Inside-Set Viewer Modal (Browse Set & Download Full-Res Vault Files)
// ---------------------------------------------------------------------------
function SetViewerModal({ set, session, isSubscribed, isAdmin, onClose }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState(null);

  useEffect(() => {
    const loadSetItems = async () => {
      setLoading(true);
      const { data } = await supabase
        .from("media_items")
        .select("*")
        .eq("set_id", set.id)
        .order("created_at", { ascending: true });
      setItems(data || []);
      setLoading(false);
    };
    loadSetItems();
  }, [set.id]);

  const handleDownload = async (item) => {
    if (!session?.user) {
      alert("Please sign in and activate your pass to download full-resolution files.");
      return;
    }
    setDownloadingId(item.id);
    try {
      const token = await getFreshAccessToken(session);
      const res = await fetch(`${API_BASE}/api/media/${item.id}/download`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Active membership required");
      }
      const { download_url } = await res.json();
      window.open(download_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      alert(err.message);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div style={styles.modalBackdrop}>
      <div style={{ ...styles.modalCard, width: "min(960px, 95vw)" }}>
        <div style={styles.viewerHeader}>
          <div>
            <h2 style={{ margin: 0 }}>{set.title}</h2>
            {set.description && (
              <p style={{ color: "#a1a1aa", margin: "6px 0 0" }}>{set.description}</p>
            )}
          </div>
          <button type="button" onClick={onClose} style={styles.secondaryBtn}>
            Close
          </button>
        </div>

        {loading ? (
          <p style={{ color: "#a1a1aa" }}>Loading collection...</p>
        ) : (
          <div style={styles.itemsGrid}>
            {items.map((item) => (
              <div key={item.id} style={styles.itemCard}>
                <img
                  src={item.preview_url}
                  alt={item.title || set.title}
                  style={styles.itemImg}
                />
                <div style={styles.itemFooter}>
                  <span style={{ fontSize: "0.85rem", color: "#e4e4e7" }}>
                    {item.title || "Editorial Frame"}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    disabled={downloadingId === item.id}
                    style={styles.primaryBtn}
                  >
                    {downloadingId === item.id
                      ? "Preparing..."
                      : isSubscribed || isAdmin
                      ? "Download HD"
                      : "Unlock HD (₹17)"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Auth Modal & Compliance Footer
// ---------------------------------------------------------------------------
function AuthModal({ onClose }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleAuth = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = isSignUp
        ? await supabase.auth.signUp({ email, password })
        : await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      onClose();
    } catch (err) {
      alert(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.modalBackdrop}>
      <div style={{ ...styles.modalCard, width: "min(400px, 92vw)" }}>
        <h2 style={{ marginTop: 0 }}>
          {isSignUp ? "Create Account" : "Sign In"} — Singh Editorial Studio
        </h2>
        <form onSubmit={handleAuth}>
          <div style={styles.fieldGroup}>
            <label>Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={styles.input}
            />
          </div>
          <div style={styles.fieldGroup}>
            <label>Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={styles.input}
            />
          </div>
          <div style={styles.modalActions}>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              style={styles.secondaryBtn}
            >
              Cancel
            </button>
            <button type="submit" disabled={loading} style={styles.primaryBtn}>
              {loading ? "Please wait..." : isSignUp ? "Sign Up" : "Sign In"}
            </button>
          </div>
        </form>
        <p style={{ marginTop: "14px", fontSize: "0.85rem", color: "#a1a1aa" }}>
          {isSignUp ? "Already have an account?" : "New to Singh Editorial Studio?"}{" "}
          <button
            type="button"
            onClick={() => setIsSignUp(!isSignUp)}
            style={styles.linkBtn}
          >
            {isSignUp ? "Sign In" : "Create Account"}
          </button>
        </p>
      </div>
    </div>
  );
}

function ComplianceFooter() {
  return (
    <footer id="compliance-footer" style={styles.footer}>
      <p style={{ margin: "0 0 6px", fontWeight: 600 }}>
        Singh Editorial Studio — Adults Only (18+) Digital Editorial Platform
      </p>
      <p style={{ margin: "0 0 8px", color: "#a1a1aa", fontSize: "0.82rem" }}>
        All featured subjects and members are strictly 18 years of age or older. Digital
        membership passes are non-refundable once vault access is activated.
      </p>
      <p style={{ margin: 0, color: "#71717a", fontSize: "0.8rem" }}>
        © {new Date().getFullYear()} Singh Editorial Studio. All rights reserved.
      </p>
    </footer>
  );
}

// ---------------------------------------------------------------------------
// 7. Main Application Component
// ---------------------------------------------------------------------------
export default function App() {
  const [isAgeVerified, setIsAgeVerified] = useState(
    () => localStorage.getItem(AGE_STORAGE_KEY) === "true"
  );
  const [session, setSession] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [sets, setSets] = useState([]);
  const [loadingSets, setLoadingSets] = useState(true);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingSet, setEditingSet] = useState(null);
  const [viewingSet, setViewingSet] = useState(null);
  const [deletingSetId, setDeletingSetId] = useState(null);

  const syncAgeConsentToProfile = async (userId, confirmedAt) => {
    if (!userId) return;
    await supabase
      .from("profiles")
      .update({
        age_18_confirmed_at: confirmedAt || new Date().toISOString(),
        age_consent_version: CONSENT_VERSION,
      })
      .eq("id", userId)
      .is("age_18_confirmed_at", null);
  };

  const handleAgeVerified = async (confirmedAt) => {
    setIsAgeVerified(true);
    if (session?.user?.id) {
      await syncAgeConsentToProfile(session.user.id, confirmedAt);
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const loadUserAccess = async () => {
      if (!session?.user) {
        setIsAdmin(false);
        setIsSubscribed(false);
        return;
      }

      if (localStorage.getItem(AGE_STORAGE_KEY) === "true") {
        await syncAgeConsentToProfile(
          session.user.id,
          localStorage.getItem(AGE_TIME_STORAGE_KEY)
        );
      }

      if (API_BASE && session.access_token) {
        try {
          const res = await fetch(`${API_BASE}/api/me`, {
            headers: { Authorization: `Bearer ${session.access_token}` },
          });
          if (res.ok) {
            const access = await res.json();
            setIsAdmin(Boolean(access.is_admin));
            setIsSubscribed(Boolean(access.is_subscribed));
            return;
          }
        } catch (err) {
          console.warn("Backend /api/me check failed, falling back to Supabase:", err);
        }
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", session.user.id)
        .maybeSingle();
      setIsAdmin(profile?.role === "admin");

      const { data: subs } = await supabase
        .from("subscriptions")
        .select("status")
        .eq("user_id", session.user.id)
        .eq("status", "active")
        .limit(1);
      setIsSubscribed(Boolean(subs && subs.length > 0));
    };

    loadUserAccess();
  }, [session]);

  const fetchSets = async () => {
    setLoadingSets(true);
    const { data } = await supabase
      .from("media_sets")
      .select("*")
      .order("created_at", { ascending: false });
    setSets(data || []);
    setLoadingSets(false);
  };

  useEffect(() => {
    fetchSets();
  }, []);

  const handleDeletePublishedSet = async (e, set) => {
    e.stopPropagation();
    const confirmed = window.confirm(
      `Delete published set "${set.title}" and all images inside it permanently?`
    );
    if (!confirmed) return;

    setDeletingSetId(set.id);
    try {
      const token = await getFreshAccessToken(session);
      const res = await fetch(`${API_BASE}/admin/sets/${set.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to delete published set");
      setSets((prev) => prev.filter((item) => item.id !== set.id));
    } catch (err) {
      alert(err.message);
    } finally {
      setDeletingSetId(null);
    }
  };

  return (
    <div style={styles.page}>
      {!isAgeVerified && <AgeGateModal onVerified={handleAgeVerified} />}

      <div
        style={{
          filter: isAgeVerified ? "none" : "blur(12px)",
          pointerEvents: isAgeVerified ? "auto" : "none",
          userSelect: isAgeVerified ? "auto" : "none",
          transition: "filter 0.25s ease",
        }}
      >
        <header style={styles.navbar}>
          <div style={styles.brand}>Singh Editorial Studio</div>
          <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                style={styles.primaryBtn}
              >
                + Publish New Set
              </button>
            )}
            {session?.user ? (
              <button
                type="button"
                onClick={() => supabase.auth.signOut()}
                style={styles.secondaryBtn}
              >
                Sign Out ({session.user.email})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                style={styles.secondaryBtn}
              >
                Sign In
              </button>
            )}
          </div>
        </header>

        <PublicHeroPricing
          session={session}
          isSubscribed={isSubscribed}
          onOpenAuth={() => setShowAuthModal(true)}
        />

        <main style={styles.main}>
          <h2 style={styles.sectionHeading}>Published Series</h2>

          {loadingSets ? (
            <p style={{ color: "#a1a1aa" }}>Loading published sets...</p>
          ) : sets.length === 0 ? (
            <p style={{ color: "#a1a1aa" }}>No published sets available yet.</p>
          ) : (
            <div style={styles.setsGrid}>
              {sets.map((set) => (
                <div
                  key={set.id}
                  onClick={() => setViewingSet(set)}
                  style={styles.setCard}
                >
                  <div style={styles.coverWrapper}>
                    {set.cover_url ? (
                      <img
                        src={set.cover_url}
                        alt={set.title}
                        style={styles.coverImg}
                      />
                    ) : (
                      <div style={styles.coverPlaceholder}>No Cover Image</div>
                    )}
                  </div>

                  <div style={styles.setBody}>
                    <h3 style={styles.setTitle}>{set.title}</h3>
                    {set.description && (
                      <p style={styles.setDesc}>{set.description}</p>
                    )}

                    {isAdmin && (
                      <div
                        style={styles.adminBar}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setEditingSet(set)}
                          style={styles.editBtn}
                        >
                          Edit Set
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeletePublishedSet(e, set)}
                          disabled={deletingSetId === set.id}
                          style={styles.deleteBtn}
                        >
                          {deletingSetId === set.id ? "Deleting..." : "Delete Set"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>

        <ComplianceFooter />
      </div>

      {isAgeVerified && showAuthModal && (
        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}

      {isAgeVerified && showCreateModal && isAdmin && (
        <CreateSetModal
          session={session}
          onClose={() => setShowCreateModal(false)}
          onCreated={() => fetchSets()}
        />
      )}

      {isAgeVerified && editingSet && isAdmin && (
        <EditSetModal
          set={editingSet}
          session={session}
          onClose={() => setEditingSet(null)}
          onSetUpdated={() => fetchSets()}
        />
      )}

      {isAgeVerified && viewingSet && (
        <SetViewerModal
          set={viewingSet}
          session={session}
          isSubscribed={isSubscribed}
          isAdmin={isAdmin}
          onClose={() => setViewingSet(null)}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. Inline Styles
// ---------------------------------------------------------------------------
const styles = {
  page: {
    minHeight: "100vh",
    backgroundColor: "#09090b",
    color: "#fafafa",
    fontFamily: "system-ui, -apple-system, sans-serif",
  },
  ageGateBackdrop: {
    position: "fixed",
    inset: 0,
    backgroundColor: "rgba(9, 9, 11, 0.88)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2000,
    padding: "16px",
  },
  ageGateCard: {
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    borderRadius: "16px",
    padding: "28px",
    width: "min(440px, 94vw)",
    textAlign: "left",
    boxShadow: "0 20px 50px rgba(0, 0, 0, 0.65)",
  },
  navbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px 28px",
    borderBottom: "1px solid #27272a",
    backgroundColor: "#111113",
  },
  brand: {
    fontSize: "1.2rem",
    fontWeight: 700,
    letterSpacing: "0.03em",
  },
  hero: {
    textAlign: "center",
    padding: "48px 20px 36px",
    maxWidth: "680px",
    margin: "0 auto",
  },
  badge: {
    display: "inline-block",
    padding: "4px 12px",
    borderRadius: "999px",
    backgroundColor: "#27272a",
    color: "#f43f5e",
    fontSize: "0.75rem",
    fontWeight: 700,
    letterSpacing: "0.08em",
    marginBottom: "12px",
  },
  heroTitle: {
    fontSize: "2.3rem",
    margin: "0 0 10px",
  },
  heroSubtitle: {
    color: "#a1a1aa",
    margin: "0 0 28px",
    lineHeight: 1.5,
  },
  activeMemberPill: {
    display: "inline-block",
    padding: "10px 20px",
    borderRadius: "999px",
    backgroundColor: "rgba(16, 185, 129, 0.15)",
    color: "#34d399",
    border: "1px solid rgba(16, 185, 129, 0.35)",
    fontWeight: 600,
  },
  pricingCard: {
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    borderRadius: "14px",
    padding: "24px",
    textAlign: "left",
  },
  priceRow: {
    display: "flex",
    alignItems: "baseline",
    gap: "8px",
    marginBottom: "8px",
  },
  priceAmount: {
    fontSize: "2rem",
    fontWeight: 800,
  },
  pricePeriod: {
    color: "#a1a1aa",
    fontSize: "0.95rem",
  },
  priceDesc: {
    color: "#d4d4d8",
    fontSize: "0.92rem",
    margin: "0 0 18px",
  },
  consentBox: {
    backgroundColor: "#111113",
    border: "1px solid #27272a",
    borderRadius: "10px",
    padding: "12px",
    marginBottom: "16px",
  },
  consentLabel: {
    display: "flex",
    alignItems: "flex-start",
    gap: "10px",
    fontSize: "0.88rem",
    color: "#e4e4e7",
    cursor: "pointer",
    lineHeight: 1.45,
  },
  checkbox: {
    marginTop: "3px",
    width: "16px",
    height: "16px",
    cursor: "pointer",
  },
  main: {
    maxWidth: "1180px",
    margin: "0 auto",
    padding: "20px 24px 60px",
  },
  sectionHeading: {
    fontSize: "1.4rem",
    marginBottom: "20px",
  },
  setsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
    gap: "22px",
  },
  setCard: {
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    borderRadius: "12px",
    overflow: "hidden",
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
  },
  coverWrapper: {
    width: "100%",
    aspectRatio: "4 / 5",
    backgroundColor: "#27272a",
    overflow: "hidden",
  },
  coverImg: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  },
  coverPlaceholder: {
    width: "100%",
    height: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#71717a",
  },
  setBody: {
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    gap: "8px",
  },
  setTitle: {
    margin: 0,
    fontSize: "1.05rem",
  },
  setDesc: {
    margin: 0,
    fontSize: "0.85rem",
    color: "#a1a1aa",
  },
  adminBar: {
    display: "flex",
    gap: "8px",
    marginTop: "8px",
    paddingTop: "10px",
    borderTop: "1px solid #27272a",
  },
  editBtn: {
    flex: 1,
    padding: "7px 10px",
    borderRadius: "8px",
    border: "1px solid #3f3f46",
    backgroundColor: "#27272a",
    color: "#fafafa",
    cursor: "pointer",
    fontSize: "0.82rem",
    fontWeight: 600,
  },
  deleteBtn: {
    flex: 1,
    padding: "7px 10px",
    borderRadius: "8px",
    border: "none",
    backgroundColor: "#dc2626",
    color: "#fff",
    cursor: "pointer",
    fontSize: "0.82rem",
    fontWeight: 600,
  },
  primaryBtn: {
    padding: "10px 16px",
    borderRadius: "8px",
    border: "none",
    backgroundColor: "#e11d48",
    color: "#fff",
    fontWeight: 600,
    cursor: "pointer",
    fontSize: "0.9rem",
  },
  secondaryBtn: {
    padding: "9px 14px",
    borderRadius: "8px",
    border: "1px solid #3f3f46",
    backgroundColor: "#27272a",
    color: "#fafafa",
    fontWeight: 500,
    cursor: "pointer",
    fontSize: "0.85rem",
  },
  linkBtn: {
    background: "none",
    border: "none",
    color: "#f43f5e",
    cursor: "pointer",
    padding: 0,
    fontWeight: 600,
  },
  modalBackdrop: {
    position: "fixed",
    inset: 0,
    backgroundColor: "rgba(0, 0, 0, 0.78)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    padding: "16px",
  },
  modalCard: {
    backgroundColor: "#18181b",
    border: "1px solid #27272a",
    borderRadius: "14px",
    padding: "24px",
    width: "min(520px, 94vw)",
    maxHeight: "90vh",
    overflowY: "auto",
  },
  fieldGroup: {
    marginBottom: "14px",
  },
  input: {
    width: "100%",
    padding: "9px 10px",
    marginTop: "6px",
    borderRadius: "8px",
    border: "1px solid #3f3f46",
    backgroundColor: "#09090b",
    color: "#fafafa",
    boxSizing: "border-box",
  },
  modalActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
    marginTop: "18px",
  },
  editThumbGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))",
    gap: "10px",
    marginTop: "8px",
  },
  editThumbCard: {
    position: "relative",
    borderRadius: "8px",
    overflow: "hidden",
    border: "1px solid #27272a",
  },
  editThumbImg: {
    width: "100%",
    aspectRatio: "4 / 5",
    objectFit: "cover",
    display: "block",
  },
  removeThumbBtn: {
    position: "absolute",
    top: "6px",
    right: "6px",
    width: "24px",
    height: "24px",
    borderRadius: "50%",
    border: "none",
    backgroundColor: "rgba(220, 38, 38, 0.92)",
    color: "#fff",
    fontWeight: 700,
    cursor: "pointer",
    lineHeight: 1,
  },
  viewerHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: "12px",
    marginBottom: "18px",
  },
  itemsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
    gap: "16px",
  },
  itemCard: {
    backgroundColor: "#111113",
    border: "1px solid #27272a",
    borderRadius: "10px",
    overflow: "hidden",
  },
  itemImg: {
    width: "100%",
    aspectRatio: "4 / 5",
    objectFit: "cover",
    display: "block",
  },
  itemFooter: {
    padding: "10px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "8px",
  },
  footer: {
    borderTop: "1px solid #27272a",
    padding: "28px 20px",
    textAlign: "center",
    backgroundColor: "#111113",
  },
};