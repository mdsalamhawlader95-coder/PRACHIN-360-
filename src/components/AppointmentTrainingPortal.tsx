import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, FileText, HeartPulse, MessageSquare, Plus, ShieldAlert, Sparkles, User, Video } from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';

interface AppointmentRecord {
  id: number;
  customerName: string;
  customerPhone: string;
  customerAge: string;
  customerWeight: string;
  issueNote: string;
  slotTime: string;
  consultationType: 'chamber' | 'online';
  status: 'booked' | 'confirmed' | 'completed' | 'cancelled';
  supplementPlan: string;
  orderConverted: boolean;
  createdAt: string;
}

interface AiTrainingRecord {
  id: number;
  categoryName: string;
  trainingNotes: string;
  tone: string;
  strictMedicalGuardrail: boolean;
  faqs: Array<{ q: string; a: string }>;
}

export function AppointmentTrainingPortal({
  onOrderConverted,
}: {
  onOrderConverted?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<'appointments' | 'training' | 'book'>('appointments');
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [aiTrainings, setAiTrainings] = useState<AiTrainingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // Booking form state
  const [bookName, setBookName] = useState('');
  const [bookPhone, setBookPhone] = useState('');
  const [bookAge, setBookAge] = useState('');
  const [bookWeight, setBookWeight] = useState('');
  const [bookIssue, setBookIssue] = useState('');
  const [bookReports, setBookReports] = useState('');
  const [bookSlot, setBookSlot] = useState('2026-12-28 15:30');
  const [bookType, setBookType] = useState<'chamber' | 'online'>('chamber');

  // AI Training form state
  const [categoryName, setCategoryName] = useState('');
  const [trainingNotes, setTrainingNotes] = useState('');
  const [tone, setTone] = useState('professional');
  const [strictGuardrail, setStrictGuardrail] = useState(true);
  const [faqQ, setFaqQ] = useState('');
  const [faqA, setFaqA] = useState('');
  const [faqsList, setFaqsList] = useState<Array<{ q: string; a: string }>>([]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [appRes, trainRes] = await Promise.all([
        optionalAuthFetch('/api/platform/appointments'),
        optionalAuthFetch('/api/platform/ai-training'),
      ]);
      const appData = await appRes.json();
      const trainData = await trainRes.json();
      if (appRes.ok) setAppointments(appData.appointments || []);
      if (trainRes.ok) setAiTrainings(trainData.aiTraining || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/appointments', {
        method: 'POST',
        body: JSON.stringify({
          customerName: bookName,
          customerPhone: bookPhone,
          customerAge: bookAge,
          customerWeight: bookWeight,
          issueNote: bookIssue,
          reportsNote: bookReports,
          slotTime: bookSlot,
          consultationType: bookType,
          doctorId: 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'বুকিং ব্যর্থ হয়েছে।');
      setMsg('আপনার অ্যাপয়েন্টমেন্ট সফলভাবে বুক করা হয়েছে! প্রতিনিধি শীঘ্রই যোগাযোগ করবেন।');
      setBookName('');
      setBookPhone('');
      setBookAge('');
      setBookWeight('');
      setBookIssue('');
      setBookReports('');
      await loadData();
      setActiveTab('appointments');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'বুকিং ব্যর্থ');
    }
  };

  const handleTrainingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      const res = await optionalAuthFetch('/api/platform/ai-training', {
        method: 'POST',
        body: JSON.stringify({
          categoryName,
          trainingNotes,
          tone,
          strictMedicalGuardrail: strictGuardrail,
          faqs: faqsList,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ট্রেনিং কনফিগারেশন সেভ করা যায়নি।');
      setMsg('এআই ট্রেনিং হাব সফলভাবে আপডেট করা হয়েছে!');
      setCategoryName('');
      setTrainingNotes('');
      setFaqsList([]);
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'সেভ ব্যর্থ');
    }
  };

  const handleUpdateStatus = async (id: number, status: string) => {
    await optionalAuthFetch(`/api/platform/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadData();
  };

  const handleSaveSupplementPlan = async (id: number, plan: string) => {
    await optionalAuthFetch(`/api/platform/appointments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ supplementPlan: plan, orderConverted: true }),
    });
    setMsg('সাপ্লিমেন্ট প্ল্যান সংরক্ষিত এবং অর্ডার কনভার্ট করা হয়েছে!');
    await loadData();
    if (onOrderConverted) onOrderConverted();
  };

  return (
    <div className="space-y-6">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-900">{err}</div>}

      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <HeartPulse className="w-6 h-6 text-[#8E1B31]" /> স্মার্ট অ্যাপয়েন্টমেন্ট ও এআই ট্রেনিং হাব
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            ক্লিনিক ও অনলাইন কনসালটেশন স্লট বুকিং, কঠোর মেডিকেল এআই গার্ড্রেল এবং ডায়নামিক এআই ট্রেনিং ম্যানেজমেন্ট।
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('appointments')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${activeTab === 'appointments' ? 'bg-[#8E1B31] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            অ্যাপয়েন্টমেন্ট কিউ ({appointments.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('book')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${activeTab === 'book' ? 'bg-[#8E1B31] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            নতুন বুকিং
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('training')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${activeTab === 'training' ? 'bg-[#0F766E] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            এআই ট্রেনিং হাব
          </button>
        </div>
      </div>

      {/* TAB 1: APPOINTMENTS QUEUE */}
      {activeTab === 'appointments' && (
        <div className="space-y-4">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">অ্যাপয়েন্টমেন্ট লোড হচ্ছে...</div>
          ) : appointments.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center text-sm text-slate-500">
              কোনো অ্যাপয়েন্টমেন্ট বুক করা হয়নি। "নতুন বুকিং" ট্যাব থেকে বুক করুন।
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {appointments.map((app) => (
                <div key={app.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${app.consultationType === 'online' ? 'bg-teal-100 text-teal-900' : 'bg-amber-100 text-amber-900'}`}>
                      {app.consultationType === 'online' ? 'ভিডিও/অনলাইন কনসালটেশন' : 'সরাসরি চেম্বার'}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-600">{app.slotTime}</span>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{app.customerName}</h3>
                    <p className="text-xs text-slate-500 font-mono">মোবাইল: {app.customerPhone} · বয়স: {app.customerAge || 'প্রযোজ্য নয়'}</p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 text-xs text-slate-700 space-y-1">
                    <p><strong className="text-slate-900">সমস্যা:</strong> {app.issueNote || 'উল্লেখ্য নেই'}</p>
                    {app.supplementPlan && <p className="text-[#0F766E]"><strong className="text-slate-900">সাপ্লিমেন্ট প্ল্যান:</strong> {app.supplementPlan}</p>}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <div className="flex items-center gap-2">
                      <select
                        value={app.status}
                        onChange={(e) => handleUpdateStatus(app.id, e.target.value)}
                        className="bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold"
                      >
                        <option value="booked">বুকড</option>
                        <option value="confirmed">কনফার্মড</option>
                        <option value="completed">সম্পন্ন</option>
                        <option value="cancelled">বাতিল</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const plan = prompt('গ্রাহকের জন্য সাপ্লিমেন্ট প্ল্যান ও ডোজ লিখুন:', app.supplementPlan || 'ডাই কেয়ার প্লাস + প্রাচীন কালজিরা মিক্স (খাবারের ৩০ মিনিট পর)');
                        if (plan) handleSaveSupplementPlan(app.id, plan);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#0F766E] text-white font-bold text-xs"
                    >
                      {app.supplementPlan ? 'প্ল্যান এডিট' : 'সাপ্লিমেন্ট প্ল্যান দিন'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BOOKING FORM */}
      {activeTab === 'book' && (
        <div className="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm">
          <h3 className="text-lg font-bold text-slate-900 mb-1">স্মার্ট অ্যাপয়েন্টমেন্ট বুকিং ফর্ম</h3>
          <p className="text-xs text-slate-500 mb-6">চেম্বার অথবা অনলাইন কনসালটেশনের জন্য তথ্য পূরণ করুন।</p>
          <form onSubmit={handleBookSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">পূর্ণ নাম *</label>
              <input type="text" required value={bookName} onChange={(e) => setBookName(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold" placeholder="আপনার নাম লিখুন" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">মোবাইল নম্বর *</label>
                <input type="tel" required value={bookPhone} onChange={(e) => setBookPhone(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-mono" placeholder="017XXXXXXXX" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">বয়স (বছর)</label>
                <input type="text" value={bookAge} onChange={(e) => setBookAge(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-mono" placeholder="যেমন: ৩৫" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">পরামর্শের মাধ্যম</label>
                <select value={bookType} onChange={(e) => setBookType(e.target.value as any)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold">
                  <option value="chamber">সরাসরি চেম্বার</option>
                  <option value="online">অনলাইন (ভিডিও/অডিও কল)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">স্লট সময় *</label>
                <input type="text" required value={bookSlot} onChange={(e) => setBookSlot(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-mono" placeholder="2026-12-28 15:30" />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">শারীরিক সমস্যার বিবরণ *</label>
              <textarea required rows={3} value={bookIssue} onChange={(e) => setBookIssue(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs" placeholder="আপনার সমস্যা সংক্ষেপে লিখুন..." />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">রিপোর্ট নোট (যদি থাকে)</label>
              <input type="text" value={bookReports} onChange={(e) => setBookReports(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs" placeholder="যেমন: সুগার লেভেল ১১.২, প্রেশার ১৪০/৯০" />
            </div>
            <button type="submit" className="w-full py-3 rounded-xl bg-[#8E1B31] text-white text-xs font-bold shadow-md hover:bg-[#721526] transition-colors">
              অ্যাপয়েন্টমেন্ট কনফার্ম করুন
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: DYNAMIC AI TRAINING HUB & MEDICAL GUARDRAILS */}
      {activeTab === 'training' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#0F766E]" /> নতুন ক্যাটাগরি ও এআই ট্রেনিং কনফিগারেশন
            </h3>
            <p className="text-xs text-slate-500">
              বিভিন্ন পেশা বা সার্ভিসের (ডাক্তার, ইলেকট্রিক্যাল, রিয়েল এস্টেট ইত্যাদি) জন্য এআই-কে নতুন ডেটা ও প্রম্পট দিয়ে ট্রেনিং করান।
            </p>
            <form onSubmit={handleTrainingSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">সার্ভিস / পেশা ক্যাটাগরি নাম *</label>
                <input type="text" required value={categoryName} onChange={(e) => setCategoryName(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold" placeholder="যেমন: আয়ুর্বেদিক স্বাস্থ্য সেবা / রিয়েল এস্টেট" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">এআই ট্রেনিং নির্দেশিকা ও রুলস *</label>
                <textarea required rows={4} value={trainingNotes} onChange={(e) => setTrainingNotes(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs" placeholder="এআই কীভাবে কথা বলবে, কোন নিয়ম মানবে তা লিখুন..." />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">কথার ভঙ্গি (Tone)</label>
                  <select value={tone} onChange={(e) => setTone(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold">
                    <option value="professional">পেশাদার (Professional)</option>
                    <option value="friendly">আন্তরিক (Friendly)</option>
                    <option value="concise">সংক্ষিপ্ত (Concise)</option>
                  </select>
                </div>
                <div className="flex flex-col justify-end">
                  <label className="flex items-center gap-2 cursor-pointer pt-2">
                    <input type="checkbox" checked={strictGuardrail} onChange={(e) => setStrictGuardrail(e.target.checked)} className="w-4 h-4 accent-[#8E1B31]" />
                    <span className="font-bold text-rose-800">কঠোর মেডিকেল গার্ড্রেল (ওষুধ নিষেধ, কেবল অর্গানিক সাপ্লিমেন্ট)</span>
                  </label>
                </div>
              </div>
              <button type="submit" className="w-full py-3 rounded-xl bg-[#0F766E] text-white text-xs font-bold shadow-md hover:bg-[#0D5C56] transition-colors">
                এআই ট্রেনিং আপডেট ও সেভ করুন
              </button>
            </form>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-[#8E1B31]" /> সক্রিয় এআই ট্রেনিং ও গার্ড্রেল তালিকা ({aiTrainings.length})
            </h3>
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {aiTrainings.map((tr) => (
                <div key={tr.id} className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-900">{tr.categoryName}</h4>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${tr.strictMedicalGuardrail ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'}`}>
                      {tr.strictMedicalGuardrail ? '🛡️ কঠোর মেডিকেল গার্ড্রেল সক্রিয়' : 'সাধারণ মোড'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-3">{tr.trainingNotes}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
