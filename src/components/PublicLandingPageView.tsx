import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  HelpCircle,
  MessageCircle,
  Package,
  PhoneCall,
  ShieldCheck,
  Star,
  Truck,
  Video,
} from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';
import { ReadAloudButton } from './ReadAloudButton.tsx';
import type { ProductDTO } from '../data/services.ts';

interface LandingPageRecord {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  bannerImageUrl: string;
  themeTone: string;
  productIds: number[];
  commissionPercent: number;
  whatsappNumber: string;
  hotline: string;
  youtubeUrl: string;
  extraImages: string[];
  speakerEnabled: boolean;
  publishedToWeb: boolean;
  faqs: Array<{ q: string; a: string }>;
}

export function PublicLandingPageView({
  slug,
  onBack,
  onOrderProduct,
  onLiveChat,
}: {
  slug: string;
  onBack: () => void;
  onOrderProduct: (p: ProductDTO) => void;
  onLiveChat: (msg: string) => void;
}) {
  const [page, setPage] = useState<LandingPageRecord | null>(null);
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState<Record<number, number>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    optionalAuthFetch(`/api/platform/landing-pages/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'ল্যান্ডিং পেজ পাওয়া যায়নি।');
        return data;
      })
      .then((data) => {
        if (!cancelled) {
          setPage(data.landingPage);
          setProducts(data.products || []);
        }
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : 'লোড ব্যর্থ');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return <div className="min-h-[60vh] flex items-center justify-center text-sm text-slate-500">ল্যান্ডিং পেজ লোড হচ্ছে...</div>;
  }

  if (err || !page) {
    return (
      <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-4">
        <div className="text-base font-bold text-rose-800">{err || 'ল্যান্ডিং পেজ পাওয়া যায়নি।'}</div>
        <button type="button" onClick={onBack} className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold">
          হোমপেজে ফিরে যান
        </button>
      </div>
    );
  }

  if (!page.publishedToWeb) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center bg-[#F4F5F7]">
        <div className="bg-yellow-50 border border-yellow-200 p-8 rounded-2xl max-w-md shadow-sm space-y-4">
          <h2 className="text-2xl font-bold text-yellow-800 mb-2">পেজটি বর্তমানে বন্ধ আছে</h2>
          <p className="text-gray-600 text-sm leading-relaxed">সুপার অ্যাডমিন প্যানেল থেকে এই ল্যান্ডিং পেজটি সাময়িকভাবে বন্ধ (OFF) করে রাখা হয়েছে। অনুগ্রহ করে পরে আবার চেষ্টা করুন।</p>
          <button type="button" onClick={onBack} className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold">
            হোমপেজে ফিরে যান
          </button>
        </div>
      </div>
    );
  }

  const allImages = [page.bannerImageUrl, ...(page.extraImages || [])].filter(Boolean);
  const speakerText = `${page.title}. ${page.subtitle}. মেসার্স প্রাচীন কেয়ার লিমিটেড। হটলাইন: ${page.hotline}.`;

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-slate-900 pb-20">
      {/* Top Bar Navigation */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900">
            <ArrowLeft className="w-4 h-4" /> ফিরে যান
          </button>
          <div className="flex items-center gap-2">
            {page.speakerEnabled && <ReadAloudButton text={speakerText} />}
            <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-bold font-mono">
              কমিশন: {page.commissionPercent}%
            </span>
          </div>
        </div>
      </div>

      <main className="max-w-5xl mx-auto px-4 pt-6 space-y-8">
        {/* Brand & Hero Banner */}
        <div className="bg-gradient-to-br from-[#8E1B31] via-[#7A1529] to-[#5C0E1E] text-white rounded-3xl p-6 sm:p-10 shadow-lg space-y-4">
          <div className="flex items-center justify-between gap-4">
            <span className="px-3 py-1 rounded-full bg-[#F2D874] text-[#2A1B02] text-xs font-bold">
              মেসার্স প্রাচীন কেয়ার লিমিটেড · M/S Prachin Care Limited
            </span>
            <span className="text-xs text-rose-100 font-mono">হটলাইন: {page.hotline}</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-snug">{page.title}</h1>
          <p className="text-sm sm:text-base text-rose-100/90 leading-relaxed max-w-2xl">{page.subtitle}</p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href={`https://wa.me/${page.whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(`হ্যালো, ${page.title} সম্পর্কে জানতে চাই।`)}`}
              target="_blank"
              rel="noreferrer"
              className="px-5 py-2.5 rounded-full bg-[#0F766E] hover:bg-[#0D5C56] text-white text-xs sm:text-sm font-bold flex items-center gap-2"
            >
              <MessageCircle className="w-4 h-4" /> হোয়াটসঅ্যাপে চ্যাট
            </a>
            <a
              href={`tel:${page.hotline}`}
              className="px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs sm:text-sm font-bold flex items-center gap-2"
            >
              <PhoneCall className="w-4 h-4 text-[#F2D874]" /> সরাসরি কল
            </a>
          </div>
        </div>

        {/* Gallery / Banner Image */}
        {allImages.length > 0 && (
          <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-6 space-y-4">
            <div className="aspect-video bg-slate-100 rounded-2xl overflow-hidden border">
              <img
                src={allImages[activeImageIdx[0] || 0] || allImages[0]}
                alt={page.title}
                className="w-full h-full object-cover"
              />
            </div>
            {allImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {allImages.map((img, i) => (
                  <button
                    key={`${img}-${i}`}
                    type="button"
                    onClick={() => setActiveImageIdx({ 0: i })}
                    className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 ${
                      (activeImageIdx[0] || 0) === i ? 'border-[#8E1B31]' : 'border-slate-200'
                    }`}
                  >
                    <img src={img} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* YouTube Video Embed if available */}
        {page.youtubeUrl && (
          <div className="bg-white rounded-3xl border border-slate-200 p-5 space-y-3">
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Video className="w-5 h-5 text-[#8E1B31]" /> পণ্য ও সেবা টিউটোরিয়াল ভিডিও
            </div>
            <div className="aspect-video rounded-2xl overflow-hidden bg-slate-900">
              <iframe
                src={page.youtubeUrl.replace('watch?v=', 'embed/')}
                title="Tutorial Video"
                className="w-full h-full border-0"
                allowFullScreen
              />
            </div>
          </div>
        )}

        {/* 1–7 Product Cards */}
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">নির্বাচিত পণ্য ও অফারসমূহ ({products.length})</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {products.map((p) => (
              <article key={p.id} className="bg-white rounded-3xl border border-slate-200 p-5 flex flex-col justify-between gap-4 shadow-xs">
                <div className="space-y-3">
                  {p.imageUrls?.[0] && (
                    <div className="aspect-square bg-slate-100 rounded-2xl overflow-hidden border">
                      <img src={p.imageUrls[0]} alt={p.name} className="w-full h-full object-cover" />
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">{p.name}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">{p.category} · {p.formType}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-bold font-mono text-[#8E1B31]">৳{p.price}</div>
                      {p.oldPrice > p.price && (
                        <div className="text-xs text-slate-400 line-through font-mono">৳{p.oldPrice}</div>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed line-clamp-3">{p.details || p.shortDesc}</p>
                </div>
                <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                  <ReadAloudButton compact text={`${p.name}. মূল্য: ${p.price} টাকা। ${p.shortDesc}`} />
                  <button
                    type="button"
                    onClick={() => onOrderProduct(p)}
                    className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-[#8E1B31] text-white text-xs font-bold transition-colors"
                  >
                    অর্ডার করুন
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>

        {/* FAQs */}
        {page.faqs && page.faqs.length > 0 && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[#0F766E]" /> সাধারণ জিজ্ঞাসা (FAQ)
            </h2>
            <div className="space-y-3">
              {page.faqs.map((f, i) => (
                <div key={i} className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1">
                  <h4 className="text-xs font-bold text-slate-900">প্রশ্ন: {f.q}</h4>
                  <p className="text-xs text-slate-600 leading-relaxed">উত্তর: {f.a}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Trust Badges */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
            <Truck className="w-6 h-6 text-[#0F766E] mx-auto" />
            <div className="text-xs font-bold text-slate-900">২৪–৭২ ঘণ্টায় ডেলিভারি</div>
            <div className="text-[11px] text-slate-500">সারাদেশে নিরাপদ ক্যাশ অন ডেলিভারি</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
            <ShieldCheck className="w-6 h-6 text-[#8E1B31] mx-auto" />
            <div className="text-xs font-bold text-slate-900">১০০% মানসম্মত পণ্য</div>
            <div className="text-[11px] text-slate-500">যাচাইকৃত ও পরীক্ষিত ভেষজ ও ফুড সাপ্লিমেন্ট</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-1">
            <Star className="w-6 h-6 text-amber-500 mx-auto" />
            <div className="text-xs font-bold text-slate-900">উদ্যোক্তা কমিশন</div>
            <div className="text-[11px] text-slate-500">স্বচ্ছ {page.commissionPercent}% পর্যন্ত কমিশন</div>
          </div>
        </div>

        {/* Footer */}
        <footer className="text-center pt-8 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <p>© ২০২৬ {page.title} · মেসার্স প্রাচীন কেয়ার লিমিটেড</p>
          <p className="font-mono">হটলাইন: {page.hotline} · হোয়াটসঅ্যাপ: {page.whatsappNumber}</p>
        </footer>
      </main>
    </div>
  );
}
