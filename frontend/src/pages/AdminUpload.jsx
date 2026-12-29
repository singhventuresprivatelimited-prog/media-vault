import { useState } from "react";
import axios from "axios";
import { UploadCloud } from "lucide-react";

const API = import.meta.env.VITE_API_URL;

export default function AdminUpload({ session, onUploaded }) {
  const [title, setTitle] = useState("");
  const [mediaType, setMediaType] = useState("image");
  const [previewFile, setPreviewFile] = useState(null);
  const [vaultFile, setVaultFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!previewFile || !vaultFile) return alert("Select both files first.");

    setUploading(true);
    try {
      const headers = { Authorization: `Bearer ${session.access_token}` };

      const { data } = await axios.post(
        `${API}/api/admin/prepare-upload`,
        {
          preview_filename: previewFile.name,
          preview_type: previewFile.type || "application/octet-stream",
          vault_filename: vaultFile.name,
          vault_type: vaultFile.type || "application/octet-stream",
        },
        { headers }
      );

      await fetch(data.preview_put_url, {
        method: "PUT",
        body: previewFile,
        headers: { "Content-Type": previewFile.type || "application/octet-stream" },
      });

      await fetch(data.vault_put_url, {
        method: "PUT",
        body: vaultFile,
        headers: { "Content-Type": vaultFile.type || "application/octet-stream" },
      });

      const fileSizeMb = +(vaultFile.size / (1024 * 1024)).toFixed(2);
      await axios.post(
        `${API}/api/admin/save-media`,
        {
          title,
          media_type: mediaType,
          preview_url: data.public_preview_url,
          vault_object_key: data.vault_object_key,
          file_size_mb: fileSizeMb,
        },
        { headers }
      );

      alert("Uploaded successfully!");
      setTitle("");
      setPreviewFile(null);
      setVaultFile(null);
      onUploaded();
    } catch (err) {
      alert(err.response?.data?.detail || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <form onSubmit={handleUpload} className="max-w-lg mx-auto bg-zinc-900 border border-zinc-800 p-6 rounded-2xl space-y-4">
      <h2 className="text-lg font-bold flex items-center gap-2">
        <UploadCloud size={20} className="text-indigo-400" /> Upload New Content
      </h2>

      <div>
        <label className="block text-xs text-zinc-400 mb-1">Title</label>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Cyberpunk City 4K Loop"
          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs text-zinc-400 mb-1">Content Type</label>
        <select
          value={mediaType}
          onChange={(e) => setMediaType(e.target.value)}
          className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
        >
          <option value="image">Image</option>
          <option value="video">Video</option>
        </select>
      </div>

      <div>
        <label className="block text-xs text-zinc-400 mb-1">1. Public Preview File (Watermarked / Low-Res)</label>
        <input type="file" required onChange={(e) => setPreviewFile(e.target.files[0])} className="text-sm text-zinc-300" />
      </div>

      <div>
        <label className="block text-xs text-zinc-400 mb-1">2. Full-Resolution Paid File (Stored in Private Vault)</label>
        <input type="file" required onChange={(e) => setVaultFile(e.target.files[0])} className="text-sm text-zinc-300" />
      </div>

      <button
        disabled={uploading}
        className="w-full bg-indigo-600 hover:bg-indigo-500 py-2.5 rounded-lg font-medium text-sm transition"
      >
        {uploading ? "Uploading to Cloudflare R2..." : "Publish to Vault"}
      </button>
    </form>
  );
}