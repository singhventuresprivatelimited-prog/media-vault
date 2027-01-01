import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const INSTAMOJO_LINK = "https://imjo.in/ECPvBz";
const CONSENT_VERSION = "v1.0-2027-01";
const ENTRY_STORAGE_KEY = "singh_studio_welcomed";
const ENTRY_TIME_STORAGE_KEY = "singh_studio_welcomed_at";
const PENDING_SET_KEY = "singh_pending_open_set_id";
const PENDING_CHECKOUT_KEY = "singh_pending_checkout";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Replace STUDIO_DETAILS near the top of frontend/src/App.jsx (update address/phone to match your Aadhaar/bank proof):
const STUDIO_DETAILS = {
  brandName: "Singh Editorial Studio",
  proprietorName: "Ayush Shaurya Jha",
  grievanceOfficer: "Ayush Shaurya Jha",
  email: "ayushjha2004smhs@gmail.com",
  phone: "+91-7903998389",
  address: "Sector 56, Gurugram, Haryana - 122011, India",
};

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
// 1. Page-Load Welcome Check-In Modal (Blocks Website Until Confirmed)
// ---------------------------------------------------------------------------
function WelcomeGateModal({ onVerified }) {
  const [checked, setChecked] = useState(false);

  const handleEnterSite = (e) => {
    e.preventDefault();
    if (!checked) return;

    const confirmedAt = new Date().toISOString();
    localStorage.setItem(ENTRY_STORAGE_KEY, "true");
    localStorage.setItem(ENTRY_TIME_STORAGE_KEY, confirmedAt);
    onVerified(confirmedAt);
  };

  return (
    <div style={styles.gateBackdrop}>
      <div style={styles.gateCard}>
        <div style={styles.badge}>WELCOME TO THE STUDIO</div>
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
          Hope you are doing well! Welcome to our curated fashion lookbook and
          editorial photography archive.
        </p>

        <form onSubmit={handleEnterSite}>
          <div style={styles.consentBox}>
            <label htmlFor="page-load-welcome-check" style={styles.consentLabel}>
              <input
                id="page-load-welcome-check"
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                style={styles.checkbox}
              />
              <span>
                I am doing well and ready to explore Singh Editorial Studio, and I
                agree to the Terms &amp; Conditions.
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
            Enter Studio
          </button>
        </form>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Hero Header (Subscribe Button Lives Only on Published Set Cards)
// ---------------------------------------------------------------------------
function PublicHeroHeader({ isSubscribed }) {
  return (
    <section className="hero-section" style={styles.hero}>
      <div style={styles.badge}>EXCLUSIVE EDITORIAL ARCHIVE</div>
      <h1 style={styles.heroTitle}>Singh Editorial Studio</h1>
      <p style={styles.heroSubtitle}>
        Curated fashion lookbooks, studio photography sets, and high-resolution
        member editions.
      </p>

      {isSubscribed && (
        <div style={styles.activeMemberPill}>
          Active Member — Full Vault Access Unlocked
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

      setStatusText("Preparing upload URLs...");
      const prepRes = await fetch(`${API_BASE}/admin/prepare-set-upload`, {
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

      if (!prepRes.ok) {
        const errData = await prepRes.json().catch(() => ({}));
        throw new Error(
          `Stage 1 failed (${prepRes.status}): ${errData.detail || prepRes.statusText}`
        );
      }
      const prepData = await prepRes.json();

      if (coverFile && prepData.cover) {
        setStatusText("Uploading cover banner...");
        await uploadToR2(
          prepData.cover.put_url,
          coverFile,
          coverFile.type || "image/jpeg"
        );
      }

      const uploadedItems = new Array(filesArray.length);
      let completed = 0;
      const CONCURRENCY = 3;

      for (let start = 0; start < filesArray.length; start += CONCURRENCY) {
        const batch = filesArray.slice(start, start + CONCURRENCY);
        setStatusText(
          `Uploading ${completed + 1}–${Math.min(
            start + CONCURRENCY,
            filesArray.length
          )} of ${filesArray.length}...`
        );

        await Promise.all(
          batch.map(async (file, offset) => {
            const idx = start + offset;
            const target = prepData.items[idx];
            const contentType = file.type || "image/jpeg";

            await Promise.all([
              uploadToR2(target.preview_put_url, file, contentType),
              uploadToR2(target.vault_put_url, file, contentType),
            ]);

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
          `Publish failed (${createRes.status}): ${errData.detail || createRes.statusText}`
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
              placeholder="e.g., SERIES-01"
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
// 5. Inside-Set Viewer Modal (Opens After Payment With HD Download Options)
// ---------------------------------------------------------------------------
function SetViewerModal({ set, session, isSubscribed, isAdmin, onSubscribeSet, onClose }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState(null);

  const canDownload = isSubscribed || isAdmin;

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
    if (!canDownload) {
      onSubscribeSet(set);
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
                    {downloadingId === item.id ? (
                      "Preparing..."
                    ) : canDownload ? (
                      "Download HD"
                    ) : (
                      <span>
                        Subscribe to Open (<del style={{ opacity: 0.75 }}>₹97</del> ₹17/- only)
                      </span>
                    )}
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
// 6. Auth Modal, Legal & Studio Info Modal, and Bottom Compliance Footer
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
        <p style={{ color: "#a1a1aa", fontSize: "0.85rem", marginTop: "-6px" }}>
          Sign in with the email you will use on checkout so your set unlocks
          automatically.
        </p>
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

// Replace LEGAL_SECTIONS and ComplianceFooter in frontend/src/App.jsx:
const LEGAL_SECTIONS = {
  about: {
    label: "About Us",
    title: `About ${STUDIO_DETAILS.brandName}`,
    body: [
      `${STUDIO_DETAILS.brandName} is an independent digital fashion lookbook and editorial photography studio operated by ${STUDIO_DETAILS.proprietorName}, based in Gurugram, Haryana, India.`,
      "We curate original fashion lookbooks, studio portrait series, and high-resolution digital editions delivered directly to registered members through our online archive.",
    ],
  },
  pricing: {
    label: "Pricing",
    title: "Membership & Pricing (INR)",
    body: [
      "All-Access Editorial Pass: ₹17/- only (promotional launch pricing; regular price ₹97) per 7-day access period, displayed in Indian Rupees (INR) and inclusive of applicable taxes, with no hidden charges.",
      "Delivery Timeline: Digital access to the full-resolution member download vault is activated immediately upon payment confirmation via Instamojo.",
    ],
  },
  contact: {
    label: "Contact Us",
    title: "Contact & Proprietor Details",
    body: [
      `Brand / Studio Name: ${STUDIO_DETAILS.brandName}`,
      `Proprietor / Operated By: ${STUDIO_DETAILS.proprietorName}`,
      `Address: ${STUDIO_DETAILS.address}`,
      `Phone Number: ${STUDIO_DETAILS.phone}`,
      `Support Email: ${STUDIO_DETAILS.email}`,
      "Customer Support Hours: Monday to Saturday, 10:00 AM – 6:00 PM IST. We respond to all billing and account queries within 24–48 business hours.",
    ],
  },
  privacy: {
    label: "Privacy Policy",
    title: "Privacy Policy",
    body: [
      `Data Collected & Purpose: ${STUDIO_DETAILS.brandName} (operated by ${STUDIO_DETAILS.proprietorName}) collects your email address, account authentication identifiers, and payment transaction status solely to manage your member account, verify pass access, and provide customer support.`,
      "Payment Security: All payments are processed securely via Instamojo using encrypted TLS connections. We do not collect, process, or store your card numbers, UPI PINs, or net-banking credentials on our servers.",
      "Data Sharing & Retention: We do not sell, rent, or trade your personal information to third parties. Transaction records are retained only as required under Indian accounting and tax rules.",
      `Grievance Officer: ${STUDIO_DETAILS.grievanceOfficer} | Email: ${STUDIO_DETAILS.email} | Phone: ${STUDIO_DETAILS.phone} | Address: ${STUDIO_DETAILS.address}.`,
    ],
  },
  terms: {
    label: "Terms & Conditions",
    title: "Terms & Conditions",
    body: [
      `1. Agreement & Eligibility: These Terms & Conditions govern your access to and use of ${STUDIO_DETAILS.brandName}, operated by ${STUDIO_DETAILS.proprietorName}. By registering an account or purchasing a membership pass, you confirm that you have the legal capacity to enter into a binding contract under the Indian Contract Act, 1872.`,
      "2. Digital Services & Delivery: Upon completing payment on Instamojo, your account is granted digital access to view and download high-resolution lookbook files from our published editorial sets.",
      `3. Intellectual Property & Personal License: All photographs, graphics, layouts, and digital files on this platform are the intellectual property of ${STUDIO_DETAILS.proprietorName} (${STUDIO_DETAILS.brandName}). Downloads are licensed strictly for personal, non-commercial viewing. Copying, reselling, redistributing, scraping, or re-uploading any content is prohibited.`,
      "4. Governing Law & Dispute Resolution: These Terms are governed by and construed in accordance with the laws of India, with jurisdiction vested in the courts of Gurugram, Haryana.",
    ],
  },
  refund: {
    label: "Refund & Cancellation Policy",
    title: "Refund & Cancellation Policy",
    body: [
      "1. Digital Content Policy: Since our membership provides instant digital access to downloadable high-resolution editorial files upon payment confirmation, activated passes cannot be cancelled or refunded once vault access has been delivered.",
      `2. Failed or Duplicate Transactions: If an amount is debited from your bank/UPI/card due to a technical gateway error or duplicate payment and your membership is not activated, please email ${STUDIO_DETAILS.email} or call ${STUDIO_DETAILS.phone} within 7 days with your Instamojo Payment ID.`,
      "3. Refund Timeline: Approved refunds for failed or duplicate transactions are processed back to the original payment method within 5–7 business days.",
    ],
  },
};



function LegalInfoModal({ activeKey, onSelectTab, onClose }) {
  const section = LEGAL_SECTIONS[activeKey] || LEGAL_SECTIONS.about;

  return (
    <div style={styles.modalBackdrop} onClick={onClose}>
      <div
        style={{ ...styles.modalCard, width: "min(640px, 94vw)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={styles.viewerHeader}>
          <h2 style={{ margin: 0 }}>{section.title}</h2>
          <button type="button" onClick={onClose} style={styles.secondaryBtn}>
            Close
          </button>
        </div>

        <div style={styles.legalTabRow}>
          {Object.entries(LEGAL_SECTIONS).map(([key, item]) => (
            <button
              key={key}
              type="button"
              onClick={() => onSelectTab(key)}
              style={{
                ...styles.legalTabBtn,
                backgroundColor: key === activeKey ? "#e11d48" : "#27272a",
                color: key === activeKey ? "#fff" : "#d4d4d8",
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {section.body.map((paragraph, idx) => (
            <p
              key={idx}
              style={{
                margin: 0,
                color: "#d4d4d8",
                fontSize: "0.92rem",
                lineHeight: 1.6,
              }}
            >
              {paragraph}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

function ComplianceFooter({ onOpenLegal }) {
  return (
    <footer id="compliance-footer" style={styles.footer}>
      <nav aria-label="Footer Navigation" style={styles.footerLinks}>
        {Object.entries(LEGAL_SECTIONS).map(([key, item]) => (
          <button
            key={key}
            type="button"
            onClick={() => onOpenLegal(key)}
            style={styles.footerLinkBtn}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <p style={{ margin: "0 0 6px", fontWeight: 600 }}>
        {STUDIO_DETAILS.brandName} — Operated by {STUDIO_DETAILS.proprietorName}
      </p>
      <p style={{ margin: "0 0 6px", color: "#a1a1aa", fontSize: "0.82rem" }}>
        {STUDIO_DETAILS.address} • {STUDIO_DETAILS.phone} • {STUDIO_DETAILS.email}
      </p>
      <p style={{ margin: 0, color: "#71717a", fontSize: "0.8rem" }}>
        © {new Date().getFullYear()} {STUDIO_DETAILS.brandName}. All rights reserved.
      </p>
    </footer>
  );
}
// ---------------------------------------------------------------------------
// 7. Main Application Component
// ---------------------------------------------------------------------------
export default function App() {
  const [isEntered, setIsEntered] = useState(
    () => localStorage.getItem(ENTRY_STORAGE_KEY) === "true"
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
  const [activeLegalKey, setActiveLegalKey] = useState(null);

  const syncConfirmationToProfile = async (userId, confirmedAt) => {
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

  const handleEntryVerified = async (confirmedAt) => {
    setIsEntered(true);
    if (session?.user?.id) {
      await syncConfirmationToProfile(session.user.id, confirmedAt);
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

  const checkAccess = async (activeSession) => {
    if (!activeSession?.user) {
      setIsAdmin(false);
      setIsSubscribed(false);
      return { isAdmin: false, isSubscribed: false };
    }

    if (API_BASE && activeSession.access_token) {
      try {
        const res = await fetch(`${API_BASE}/api/me`, {
          headers: { Authorization: `Bearer ${activeSession.access_token}` },
        });
        if (res.ok) {
          const access = await res.json();
          const adminFlag = Boolean(access.is_admin);
          const subFlag = Boolean(access.is_subscribed);
          setIsAdmin(adminFlag);
          setIsSubscribed(subFlag);
          return { isAdmin: adminFlag, isSubscribed: subFlag };
        }
      } catch (err) {
        console.warn("Backend /api/me check failed, falling back to Supabase:", err);
      }
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", activeSession.user.id)
      .maybeSingle();
    const adminFlag = profile?.role === "admin";
    setIsAdmin(adminFlag);

    const { data: subs } = await supabase
      .from("subscriptions")
      .select("status")
      .eq("user_id", activeSession.user.id)
      .eq("status", "active")
      .limit(1);
    const subFlag = Boolean(subs && subs.length > 0);
    setIsSubscribed(subFlag);

    return { isAdmin: adminFlag, isSubscribed: subFlag };
  };

  useEffect(() => {
    const loadUserAccess = async () => {
      if (!session?.user) {
        setIsAdmin(false);
        setIsSubscribed(false);
        return;
      }

      if (localStorage.getItem(ENTRY_STORAGE_KEY) === "true") {
        await syncConfirmationToProfile(
          session.user.id,
          localStorage.getItem(ENTRY_TIME_STORAGE_KEY)
        );
      }

      const access = await checkAccess(session);

      if (localStorage.getItem(PENDING_CHECKOUT_KEY) === "true") {
        localStorage.removeItem(PENDING_CHECKOUT_KEY);
        if (!access.isSubscribed && !access.isAdmin) {
          window.location.href = INSTAMOJO_LINK;
          return;
        }
      }

      const params = new URLSearchParams(window.location.search);
      const returnedFromPayment =
        params.get("payment") === "success" ||
        params.get("payment_status") === "Credit" ||
        Boolean(params.get("payment_id"));

      if (returnedFromPayment && !access.isSubscribed) {
        for (let attempt = 0; attempt < 5; attempt++) {
          await new Promise((r) => setTimeout(r, 2000));
          const refreshed = await checkAccess(session);
          if (refreshed.isSubscribed) break;
        }
      }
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

  useEffect(() => {
    if (!sets.length || (!isSubscribed && !isAdmin)) return;
    const pendingSetId = localStorage.getItem(PENDING_SET_KEY);
    if (pendingSetId) {
      const targetSet = sets.find((s) => String(s.id) === String(pendingSetId));
      localStorage.removeItem(PENDING_SET_KEY);
      if (targetSet) {
        setViewingSet(targetSet);
      }
    }
  }, [sets, isSubscribed, isAdmin]);

  const handleOpenOrSubscribeSet = (set) => {
    if (isSubscribed || isAdmin) {
      setViewingSet(set);
      return;
    }

    localStorage.setItem(PENDING_SET_KEY, String(set.id));

    if (!session?.user) {
      localStorage.setItem(PENDING_CHECKOUT_KEY, "true");
      setShowAuthModal(true);
      return;
    }

    window.location.href = INSTAMOJO_LINK;
  };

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
      {!isEntered && <WelcomeGateModal onVerified={handleEntryVerified} />}

      <div
        style={{
          ...styles.siteShell,
          filter: isEntered ? "none" : "blur(12px)",
          pointerEvents: isEntered ? "auto" : "none",
          userSelect: isEntered ? "auto" : "none",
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

        <PublicHeroHeader isSubscribed={isSubscribed} />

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
                  onClick={() => handleOpenOrSubscribeSet(set)}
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

                    {isSubscribed || isAdmin ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setViewingSet(set);
                        }}
                        style={{
                          ...styles.primaryBtn,
                          width: "100%",
                          marginTop: "6px",
                        }}
                      >
                        Open Set &amp; Download HD
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenOrSubscribeSet(set);
                        }}
                        style={{
                          ...styles.primaryBtn,
                          width: "100%",
                          marginTop: "6px",
                        }}
                      >
                        Subscribe to Open (
                        <del style={{ opacity: 0.78, marginRight: "4px" }}>₹97</del>
                        ₹17/- only)
                      </button>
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

        {isEntered && (
          <ComplianceFooter onOpenLegal={(key) => setActiveLegalKey(key)} />
        )}
      </div>

      {isEntered && showAuthModal && (
        <AuthModal onClose={() => setShowAuthModal(false)} />
      )}

      {isEntered && showCreateModal && isAdmin && (
        <CreateSetModal
          session={session}
          onClose={() => setShowCreateModal(false)}
          onCreated={() => fetchSets()}
        />
      )}

      {isEntered && editingSet && isAdmin && (
        <EditSetModal
          set={editingSet}
          session={session}
          onClose={() => setEditingSet(null)}
          onSetUpdated={() => fetchSets()}
        />
      )}

      {isEntered && viewingSet && (
        <SetViewerModal
          set={viewingSet}
          session={session}
          isSubscribed={isSubscribed}
          isAdmin={isAdmin}
          onSubscribeSet={handleOpenOrSubscribeSet}
          onClose={() => setViewingSet(null)}
        />
      )}

      {isEntered && activeLegalKey && (
        <LegalInfoModal
          activeKey={activeLegalKey}
          onSelectTab={(key) => setActiveLegalKey(key)}
          onClose={() => setActiveLegalKey(null)}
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
  siteShell: {
    minHeight: "100vh",
    display: "flex",
    flexDirection: "column",
  },
  gateBackdrop: {
    position: "fixed",
    inset: 0,
    backgroundColor: "rgba(9, 9, 11, 0.88)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2000,
    padding: "16px",
  },
  gateCard: {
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
    padding: "44px 20px 24px",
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
    margin: "0 0 20px",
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
    flex: 1,
    width: "100%",
    maxWidth: "1180px",
    margin: "0 auto",
    padding: "12px 24px 60px",
    boxSizing: "border-box",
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
    marginTop: "6px",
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
    padding: "10px 14px",
    borderRadius: "8px",
    border: "none",
    backgroundColor: "#e11d48",
    color: "#fff",
    fontWeight: 600,
    cursor: "pointer",
    fontSize: "0.88rem",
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
  legalTabRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
    marginBottom: "18px",
    paddingBottom: "12px",
    borderBottom: "1px solid #27272a",
  },
  legalTabBtn: {
    padding: "6px 12px",
    borderRadius: "999px",
    border: "none",
    cursor: "pointer",
    fontSize: "0.82rem",
    fontWeight: 600,
  },
  footer: {
    marginTop: "auto",
    borderTop: "1px solid #27272a",
    padding: "28px 20px",
    textAlign: "center",
    backgroundColor: "#111113",
  },
  footerLinks: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: "18px",
    marginBottom: "14px",
  },
  footerLinkBtn: {
    background: "none",
    border: "none",
    color: "#e4e4e7",
    cursor: "pointer",
    fontSize: "0.86rem",
    fontWeight: 500,
    padding: "2px 4px",
    textDecoration: "underline",
    textUnderlineOffset: "4px",
  },
};