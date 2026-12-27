import React, { useState } from 'react';
import { CheckCircle2, Copy, Loader2, MessageCircle, Send } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';

interface Props {
  onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function SuperAdminAiPostBox({ onToast }: Props) {
  const [productName, setProductName] = useState('');
  const [offerNote, setOfferNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [generatedPost, setGeneratedPost] = useState('');

  const handleGenerate = async () => {
    const cleanName = productName.trim();
    if (!cleanName) {
      onToast('অনুগ্রহ করে পণ্যের নাম লিখুন।', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await optionalAuthFetch('/api/ai-agent/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: cleanName,
          offerNote: offerNote.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'পোস্ট তৈরি করা যায়নি।');
      setGeneratedPost(String(data.post || '').trim());
      onToast('এআই সফলভাবে পোস্ট ক্যাপশন ও পোস্টার প্রিভিউ তৈরি করেছে!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'এআই কমান্ড ব্যর্থ হয়েছে।', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedPost) return;
    try {
      await navigator.clipboard.writeText(generatedPost);
      onToast('ক্যাপশন ক্লিপবোর্ডে কপি হয়েছে!', 'success');
    } catch {
      onToast('কপি করা যায়নি, ম্যানুয়ালি সিলেক্ট করে কপি করুন।', 'error');
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 flex flex-col overflow-hidden h-full">
      <div className="p-4 border-b border-slate-100 bg-gradient-to-r from-emerald-600 to-teal-600 text-white">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <MessageCircle className="w-4 h-4" /> হোয়াটসঅ্যাপ এআই কমান্ড বক্স
        </h3>
        <p className="text-[11px] text-emerald-100 mt-0.5">সোশ্যাল মিডিয়া পোস্ট ও পোস্টার জেনারেটর (লাইভ Gemini API)</p>
      </div>

      <div className="p-4 flex-1 flex flex-col gap-4">
        <div className="space-y-2.5">
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">পণ্যের নাম:</label>
            <input
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="যেমন: ডাই কেয়ার প্লাস / কালোজিরা তেল"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-slate-50 focus:bg-white"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1">অফার বা নির্দেশনা:</label>
            <textarea
              rows={2}
              value={offerNote}
              onChange={(e) => setOfferNote(e.target.value)}
              className="w-full p-3 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-slate-50 focus:bg-white"
              placeholder="যেমন: সারাদেশে ক্যাশ অন ডেলিভারি ও বিশেষ ছাড়..."
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="w-full py-2.5 rounded-xl bg-[#8E1B31] hover:bg-[#721527] text-white text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {loading ? 'তৈরি হচ্ছে...' : 'কমান্ড পাঠান ও পোস্ট তৈরি করুন'}
          </button>
        </div>

        {generatedPost ? (
          <div className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3 p360-admin-fade">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> এআই জেনারেটেড পোস্ট
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="text-[11px] font-semibold text-[#8E1B31] hover:underline flex items-center gap-1"
              >
                <Copy className="w-3 h-3" /> কপি করুন
              </button>
            </div>
            <div className="rounded-xl overflow-hidden bg-gradient-to-br from-[#020617] via-[#8E1B31] to-rose-700 text-white p-4 text-center shadow-md">
              <span className="inline-block text-[10px] bg-white/20 px-2 py-0.5 rounded-full mb-1">
                প্রাচীন বাজার বিশেষ অফার
              </span>
              <h4 className="font-extrabold text-base">{productName.trim() || 'পণ্য'}</h4>
              <p className="text-[11px] text-rose-100 mt-1">
                {offerNote.trim() || 'মানসম্মত প্রাকৃতিক পণ্য • সারাদেশে ক্যাশ অন ডেলিভারি'}
              </p>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap bg-white p-3 rounded-xl border border-slate-200">
              {generatedPost}
            </p>
          </div>
        ) : (
          <div className="flex-1 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4 flex items-center justify-center text-center">
            <p className="text-[11px] text-slate-500">
              পণ্যের নাম ও অফার লিখে ক্লিক করলে Gemini এআই সরাসরি বাংলা ফেসবুক পোস্ট ও পোস্টার প্রিভিউ তৈরি করবে।
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
