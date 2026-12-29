import { useEffect, useState } from "react";
import axios from "axios";
import { Download, Lock, CheckCircle } from "lucide-react";

const API = import.meta.env.VITE_API_URL;

export default function Gallery({ session, profile, onRefreshProfile }) {
  const [items, setItems] = useState([]);
  const [loadingId, setLoadingId] = useState(null);

  useEffect(() => {
    axios.get(`${API}/api/media`).then((res) => setItems(res.data)).catch(() => {});
  }, []);

  const handleSubscribe = async () => {
    try {
      const { data } = await axios.post(
        `${API}/api/subscriptions/create`,
        {},
        { headers: { Authorization: `Bearer ${session.access_token}` } }
      );

      const options = {
        key: data.key_id,
        subscription_id: data.subscription_id,
        name: "Media Vault Pro",
        description: "Unlimited Full-Resolution Downloads",
        handler: () => {
          alert("Payment received! Refreshing your access...");
          setTimeout(onRefreshProfile, 2500);
        },
      };
      new window.Razorpay(options).open();
    } catch (err) {
      alert(err.response?.data?.detail || "Could not start subscription checkout. Check backend terminal.");
    }
  };

  const handleDownload = async (mediaId) => {
    if (!profile?.is_subscribed) {
      return handleSubscribe();
    }

    setLoadingId(mediaId);
    try {
      const { data } = await axios.post(
        `${API}/api/media/${mediaId}/download`,
        {},
        { headers: { Authorization: `Bearer ${session.access_token}` } }
      );
      window.location.href = data.download_url;
    } catch (err) {
      alert(err.response?.data?.detail || "Download failed");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-zinc-900/70 border border-zinc-800 p-4 rounded-xl">
        <div>
          <h2 className="font-semibold text-white">Full-Resolution Library</h2>
          <p className="text-xs text-zinc-400">Hover over videos to preview. Subscribe once to unlock all downloads.</p>
        </div>

        {profile?.is_subscribed ? (
          <span className="flex items-center gap-1.5 text-xs font-medium bg-emerald-950 text-emerald-400 border border-emerald-800 px-3 py-1.5 rounded-full">
            <CheckCircle size={14} /> Active Member
          </span>
        ) : (
          <button
            onClick={handleSubscribe}
            className="bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm px-4 py-2 rounded-lg transition"
          >
            Unlock All Downloads
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-center text-zinc-500 py-12">No media uploaded yet.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => (
            <div key={item.id} className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden flex flex-col">
              <div className="relative aspect-video bg-black">
                {item.media_type === "video" ? (
                  <video
                    src={item.preview_url}
                    muted
                    loop
                    onMouseOver={(e) => e.target.play()}
                    onMouseOut={(e) => e.target.pause()}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img src={item.preview_url} alt={item.title} className="w-full h-full object-cover" />
                )}
                <span className="absolute top-2 right-2 bg-black/75 text-xs px-2 py-0.5 rounded text-zinc-300">
                  {item.file_size_mb} MB
                </span>
              </div>

              <div className="p-4 flex items-center justify-between mt-auto">
                <div>
                  <h3 className="font-medium text-white text-sm">{item.title}</h3>
                  <p className="text-xs text-zinc-400 capitalize">{item.media_type}</p>
                </div>

                <button
                  onClick={() => handleDownload(item.id)}
                  disabled={loadingId === item.id}
                  className={`flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg transition ${
                    profile?.is_subscribed
                      ? "bg-indigo-600 hover:bg-indigo-500 text-white"
                      : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  }`}
                >
                  {profile?.is_subscribed ? <Download size={14} /> : <Lock size={14} />}
                  {loadingId === item.id ? "Preparing..." : profile?.is_subscribed ? "Download" : "Subscribe"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}