import React, { useState, useEffect } from "react";

const POLICY_ROUTES = {
  "/about": "about",
  "/pricing": "pricing",
  "/terms": "terms",
  "/privacy": "privacy",
  "/refund": "refund",
  "/contact": "contact",
};

const POLICIES = {
  about: {
    title: "About Us",
    updated: "January 1, 2027",
    sections: [
      {
        heading: "Independent Digital Photography & Editorial Publication",
        body: "Editorial Studio (operated from Gurugram, Haryana, India) is an independent creator publication offering curated, studio-produced portrait photography and editorial lookbooks to registered members.",
      },
      {
        heading: "Curated Creator Content Only (No File Hosting)",
        body: "All photography sets and editorial reels are produced and published exclusively by Editorial Studio. Members receive personal download access to our published editorial collections; users cannot upload, store, or host files on this platform.",
      },
    ],
  },
  pricing: {
    title: "Membership Pricing",
    updated: "January 1, 2027",
    sections: [
      {
        heading: "All-Access Editorial Pass — ₹13.00 / 7 Days",
        body: "One simple membership unlocks high-resolution, watermark-free downloads across all published editorial photography sets and lookbooks for 7 days.",
      },
      {
        heading: "What Is Included",
        body: "Instant access to full-resolution editorial downloads upon payment confirmation, high-speed direct downloads, and no hidden platform fees.",
      },
    ],
  },
  terms: {
    title: "Terms & Conditions",
    updated: "January 1, 2027",
    sections: [
      {
        heading: "1. Service Overview",
        body: "Editorial Studio (operated from Gurugram, Haryana, India) provides registered members with online access to view and download studio-published editorial photography collections. This platform is a digital publication and does not offer user file storage or cloud hosting.",
      },
      {
        heading: "2. Personal Non-Commercial License",
        body: "Memberships grant an individual, personal, non-commercial license to view and download published editorial files. Redistributing, reselling, scraping, or publicly re-uploading content is strictly prohibited.",
      },
      {
        heading: "3. Membership Billing",
        body: "The All-Access Editorial Pass is priced at ₹13.00 INR for 7 days of full-resolution download access.",
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    updated: "January 1, 2027",
    sections: [
      {
        heading: "1. Information We Collect",
        body: "We collect your email address and account identifier through Supabase Authentication to manage your membership, along with payment confirmation metadata to activate download access.",
      },
      {
        heading: "2. Payment Security",
        body: "Editorial Studio does not store your UPI PIN, bank credentials, or card numbers on our servers. All transactions are processed securely through PCI-DSS compliant payment partners.",
      },
      {
        heading: "3. Data Usage & Sharing",
        body: "Your account details are used strictly to authenticate logins, unlock editorial downloads, and send billing receipts. We never sell or rent user data to third parties.",
      },
    ],
  },
  refund: {
    title: "Refund & Cancellation Policy",
    updated: "January 1, 2027",
    sections: [
      {
        heading: "1. Membership Cancellation",
        body: "Because the 7-day All-Access Editorial Pass is billed per pass without locked-in annual contracts, you are never obligated to renew. For any active recurring mandate, you may cancel anytime via your UPI app or by emailing singhventuresprivatelimited@gmail.com.",
      },
      {
        heading: "2. Digital Content Refund Policy",
        body: "Because Editorial Studio grants immediate access to downloadable high-resolution digital photography upon activation, completed ₹13.00 passes are non-refundable once download access has been provisioned.",
      },
      {
        heading: "3. Duplicate or Failed Transactions",
        body: "If an amount is debited due to a technical error without activating your membership, or if a duplicate charge occurs, email singhventuresprivatelimited@gmail.com with your Payment ID. Verified duplicate or failed-activation charges are refunded to the original payment source within 5–7 business days.",
      },
    ],
  },
  contact: {
    title: "Contact Us",
    updated: "January 1, 2027",
    sections: [
      {
        heading: "Reader & Member Support",
        body: "For help with account login, editorial downloads, or billing inquiries, contact our support desk and we will respond within 24–48 business hours.",
      },
      {
        heading: "Support Email",
        body: "singhventuresprivatelimited@gmail.com",
      },
      {
        heading: "Operating Location",
        body: "Editorial Studio — Gurugram, Haryana, India",
      },
    ],
  },
};

export function PublicHeroPricing() {
  return (
    <section className="w-full max-w-4xl mx-auto px-4 pt-10 pb-2 text-center">
      <span className="inline-block px-3 py-1 mb-4 text-xs font-medium tracking-wide text-indigo-300 bg-indigo-950/60 border border-indigo-800/60 rounded-full">
        Curated Digital Photography & Lookbooks
      </span>
      <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight mb-3">
        Editorial Studio
      </h1>
      <p className="text-zinc-400 max-w-2xl mx-auto text-sm sm:text-base mb-8">
        Explore studio-produced fashion and portrait photography collections. Subscribe for instant access to full-resolution, watermark-free editorial downloads.
      </p>

      <div className="max-w-md mx-auto bg-zinc-900/90 border border-zinc-800 rounded-2xl p-6 text-left shadow-xl mb-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-lg font-semibold text-white">All-Access Editorial Pass</h2>
          <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800/60">
            Instant Access
          </span>
        </div>
        <div className="flex items-baseline gap-1.5 mb-4">
          <span className="text-3xl font-bold text-white">₹13.00</span>
          <span className="text-sm text-zinc-400">/ 7 days</span>
        </div>
        <ul className="space-y-2 text-sm text-zinc-300 border-t border-zinc-800 pt-4">
          <li>• Full-resolution editorial photo & lookbook downloads</li>
          <li>• Studio-published collections with zero watermarks</li>
          <li>• Simple 7-day pass with transparent pricing</li>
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
                ← Back to Studio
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
            © {new Date().getFullYear()} Editorial Studio. Digital Photography Publication.
          </p>
          <nav className="flex flex-wrap items-center justify-center gap-4">
            <a
              href="/about"
              onClick={(e) => openPolicy(e, "/about", "about")}
              className="hover:text-white transition"
            >
              About Us
            </a>
            <a
              href="/pricing"
              onClick={(e) => openPolicy(e, "/pricing", "pricing")}
              className="hover:text-white transition"
            >
              Pricing
            </a>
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
              Refund Policy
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