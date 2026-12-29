import React, { useState, useEffect } from "react";

const POLICY_ROUTES = {
  "/terms": "terms",
  "/privacy": "privacy",
  "/refund": "refund",
  "/contact": "contact",
};

const POLICIES = {
  terms: {
    title: "Terms & Conditions",
    updated: "December 30, 2026",
    sections: [
      {
        heading: "1. Service Overview",
        body: "MediaVault (operated from Gurugram, Haryana, India) provides registered subscribers with online access to stream and download curated high-resolution digital media assets, including photography and video collections.",
      },
      {
        heading: "2. Account & Personal License",
        body: "Subscriptions are for individual, personal, non-commercial viewing and downloading only. Redistributing, reselling, scraping, or publicly re-uploading downloaded files from MediaVault is strictly prohibited.",
      },
      {
        heading: "3. Subscription Billing",
        body: "The Media Vault Pro membership is billed at ₹13.00 INR every 7 days via Razorpay recurring payments (UPI Autopay / e-Mandate). Access remains active for as long as your recurring billing cycle stays current.",
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    updated: "December 30, 2026",
    sections: [
      {
        heading: "1. Information We Collect",
        body: "We collect your email address and account identifier through Supabase Authentication to manage your membership, along with subscription status metadata from Razorpay to unlock downloads.",
      },
      {
        heading: "2. Payment Security",
        body: "MediaVault does not store your UPI PIN, bank credentials, or card numbers on our servers. All payment instruments and recurring mandates are processed directly by Razorpay under PCI-DSS compliant standards.",
      },
      {
        heading: "3. Data Usage & Sharing",
        body: "Your account details are used strictly to authenticate logins, deliver digital downloads via Cloudflare R2, and send essential billing notices. We never sell or rent user data to third parties.",
      },
    ],
  },
  refund: {
    title: "Refund & Cancellation Policy",
    updated: "December 30, 2026",
    sections: [
      {
        heading: "1. Subscription Cancellation",
        body: "You may cancel your Media Vault Pro recurring subscription at any time directly through your UPI app's Autopay/Mandate section or by emailing ayushjha2004smhs@gmail.com at least 24 hours before your next 7-day renewal date. Cancellation stops all future charges immediately.",
      },
      {
        heading: "2. Digital Goods Refund Policy",
        body: "Because MediaVault grants instant digital access to full-resolution downloadable files upon activation, completed billing cycles of ₹13.00 are non-refundable once access has been provisioned.",
      },
      {
        heading: "3. Duplicate or Failed Transactions",
        body: "If an amount is debited due to a technical error without activating your membership, or if a duplicate charge occurs, contact ayushjha2004smhs@gmail.com with your Razorpay Payment ID. Verified duplicate or failed-activation charges are refunded to the original payment source within 5–7 business days.",
      },
    ],
  },
  contact: {
    title: "Contact Us",
    updated: "December 30, 2026",
    sections: [
      {
        heading: "Customer Support & Billing Inquiries",
        body: "For help with account access, download issues, subscription cancellations, or billing questions, reach out to our support desk and we will respond within 24–48 business hours.",
      },
      {
        heading: "Support Email",
        body: "ayushjha2004smhs@gmail.com",
      },
      {
        heading: "Operating Location",
        body: "MediaVault — Gurugram, Haryana, India",
      },
    ],
  },
};

export function PublicHeroPricing() {
  return (
    <section className="w-full max-w-4xl mx-auto px-4 pt-10 pb-2 text-center">
      <span className="inline-block px-3 py-1 mb-4 text-xs font-medium tracking-wide text-indigo-300 bg-indigo-950/60 border border-indigo-800/60 rounded-full">
        Digital Media Membership
      </span>
      <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-3">
        Full-Resolution Photo & Video Vault
      </h1>
      <p className="text-zinc-400 max-w-2xl mx-auto text-sm sm:text-base mb-8">
        Stream previews and download original, uncompressed high-resolution images and videos directly to your device with an active MediaVault membership.
      </p>

      <div className="max-w-md mx-auto bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 text-left shadow-xl mb-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-semibold text-white">Media Vault Pro</h2>
          <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800/60">
            Instant Access
          </span>
        </div>
        <div className="flex items-baseline gap-1.5 mb-4">
          <span className="text-3xl font-bold text-white">₹13.00</span>
          <span className="text-sm text-zinc-400">/ 7 days (recurring)</span>
        </div>
        <ul className="space-y-2 text-sm text-zinc-300 border-t border-zinc-800 pt-4">
          <li>• Unlimited full-resolution image and video downloads</li>
          <li>• Instant cloud delivery with zero watermarks</li>
          <li>• Cancel anytime via UPI Autopay or support email</li>
        </ul>
      </div>
    </section>
  );
}

export function ComplianceFooter() {
  const [activePolicy, setActivePolicy] = useState(() => {
    if (typeof window !== "undefined") {
      return POLICY_ROUTES[window.location.pathname] || null;
    }
    return null;
  });

  useEffect(() => {
    const handlePopState = () => {
      setActivePolicy(POLICY_ROUTES[window.location.pathname] || null);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const openPolicy = (e, path, key) => {
    e.preventDefault();
    window.history.pushState({}, "", path);
    setActivePolicy(key);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closePolicy = () => {
    window.history.pushState({}, "", "/");
    setActivePolicy(null);
  };

  const currentDoc = activePolicy ? POLICIES[activePolicy] : null;

  return (
    <>
      {currentDoc && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm overflow-y-auto p-4 sm:p-8 flex items-start justify-center">
          <div className="w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl p-6 sm:p-8 my-8 text-left shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4 mb-6">
              <div>
                <h2 className="text-2xl font-bold text-white">{currentDoc.title}</h2>
                <p className="text-xs text-zinc-400 mt-1">Last updated: {currentDoc.updated}</p>
              </div>
              <button
                onClick={closePolicy}
                className="px-3 py-1.5 text-sm font-medium text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg transition"
              >
                ← Back to MediaVault
              </button>
            </div>

            <div className="space-y-5">
              {currentDoc.sections.map((sec, idx) => (
                <div key={idx}>
                  <h3 className="text-base font-semibold text-white mb-1">{sec.heading}</h3>
                  <p className="text-sm text-zinc-300 leading-relaxed">{sec.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <footer className="w-full border-t border-zinc-800/80 bg-zinc-950/90 mt-16 py-8 px-4 text-center text-xs text-zinc-400">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-zinc-500">
            © {new Date().getFullYear()} MediaVault. Digital Media Subscription Service.
          </p>
          <nav className="flex flex-wrap items-center justify-center gap-5">
            <a
              href="/terms"
              onClick={(e) => openPolicy(e, "/terms", "terms")}
              className="hover:text-white transition"
            >
              Terms & Conditions
            </a>
            <a
              href="/privacy"
              onClick={(e) => openPolicy(e, "/privacy", "privacy")}
              className="hover:text-white transition"
            >
              Privacy Policy
            </a>
            <a
              href="/refund"
              onClick={(e) => openPolicy(e, "/refund", "refund")}
              className="hover:text-white transition"
            >
              Refund & Cancellation Policy
            </a>
            <a
              href="/contact"
              onClick={(e) => openPolicy(e, "/contact", "contact")}
              className="hover:text-white transition"
            >
              Contact Us
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
}