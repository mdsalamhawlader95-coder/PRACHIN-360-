import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Search, Trash2, X } from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type {
  ContentSliderDTO,
  DoctorDTO,
  DoctorSpecialtyDTO,
  HealthCategoryDTO,
  HealthConditionDTO,
  LifestyleArticleDTO,
} from './adminTypes.ts';

export function ContentHealthPanel({
  mode,
}: {
  mode: 'sliders' | 'doctors' | 'health' | 'lifestyle';
}) {
  const [sliders, setSliders] = useState<ContentSliderDTO[]>([]);
  const [specialties, setSpecialties] = useState<DoctorSpecialtyDTO[]>([]);
  const [doctors, setDoctors] = useState<DoctorDTO[]>([]);
  const [categories, setCategories] = useState<HealthCategoryDTO[]>([]);
  const [conditions, setConditions] = useState<HealthConditionDTO[]>([]);
  const [lifestyle, setLifestyle] = useState<LifestyleArticleDTO[]>([]);

  const [newSlider, setNewSlider] = useState({
    sliderType: 'hero_product',
    title: '',
    subtitle: '',
    badgeText: 'নতুন',
    imageUrl: '',
    linkType: 'service',
    linkTarget: 'supplements',
    durationMs: 5000,
    sortOrder: 1,
    isNewPriority: true,
  });

  const [newDoc, setNewDoc] = useState({
    fullName: '',
    specialtyId: 0,
    specialtyName: '',
    qualification: '',
    registrationNumber: '',
    experienceYears: 0,
    chamberAddress: '',
    consultationType: 'Chamber & Online',
    appointmentLink: '',
    contactPhone: '',
    photoUrl: '',
    status: 'draft',
  });

  const [healthQ, setHealthQ] = useState('');
  const [healthCatId, setHealthCatId] = useState<string>('all');
  const [editCond, setEditCond] = useState<HealthConditionDTO | null>(null);
  const [editLife, setEditLife] = useState<LifestyleArticleDTO | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadData = async () => {
    setErr('');
    try {
      if (mode === 'sliders') {
        const res = await optionalAuthFetch('/api/platform/sliders');
        const d = await res.json();
        setSliders(d.sliders || []);
      } else if (mode === 'doctors') {
        const res = await optionalAuthFetch('/api/platform/doctors?scope=admin');
        const d = await res.json();
        setSpecialties(d.specialties || []);
        setDoctors(d.doctors || []);
        if (!newDoc.specialtyName && d.specialties?.[0]) {
          setNewDoc((p) => ({
            ...p,
            specialtyId: d.specialties[0].id,
            specialtyName: d.specialties[0].nameEn,
          }));
        }
      } else if (mode === 'health') {
        const params = new URLSearchParams();
        if (healthQ.trim()) params.set('q', healthQ.trim());
        else if (healthCatId !== 'all') params.set('categoryId', healthCatId);
        const res = await optionalAuthFetch(`/api/platform/health?${params.toString()}`);
        const d = await res.json();
        setCategories(d.categories || []);
        setConditions(d.conditions || []);
      } else {
        const res = await optionalAuthFetch('/api/platform/lifestyle');
        const d = await res.json();
        setLifestyle(d.articles || []);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'তথ্য লোড করা যায়নি।');
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, healthCatId]);

  const handleAddSlider = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch('/api/platform/sliders', {
      method: 'POST',
      body: JSON.stringify(newSlider),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'স্লাইডার যোগ ব্যর্থ');
    setSliders((p) => [d.slider, ...p]);
    setNewSlider({ ...newSlider, title: '', subtitle: '', imageUrl: '' });
    setMsg('নতুন স্লাইডার / নোটিফিকেশন যুক্ত হয়েছে।');
  };

  const handleToggleSlider = async (s: ContentSliderDTO) => {
    const res = await optionalAuthFetch(`/api/platform/sliders/${s.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: !s.active }),
    });
    const d = await res.json();
    if (res.ok) setSliders((p) => p.map((x) => (x.id === s.id ? d.slider : x)));
  };

  const handleDeleteSlider = async (id: number) => {
    const res = await optionalAuthFetch(`/api/platform/sliders/${id}`, { method: 'DELETE' });
    if (res.ok) setSliders((p) => p.filter((x) => x.id !== id));
  };

  const handleAddDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    const res = await optionalAuthFetch('/api/platform/doctors', {
      method: 'POST',
      body: JSON.stringify(newDoc),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'ডাক্তার যোগ ব্যর্থ');
    setDoctors((p) => [d.doctor, ...p]);
    setNewDoc({
      ...newDoc,
      fullName: '',
      qualification: '',
      registrationNumber: '',
      chamberAddress: '',
      contactPhone: '',
      appointmentLink: '',
      photoUrl: '',
    });
    setMsg('ডাক্তার প্রোফাইল সংরক্ষিত হয়েছে (রেজিস্ট্রেশন নম্বর যাচাইয়ের পর Verified করুন)।');
  };

  const handleUpdateDoctor = async (id: number, patch: Record<string, unknown>) => {
    setErr('');
    const res = await optionalAuthFetch(`/api/platform/doctors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'আপডেট ব্যর্থ');
    setDoctors((p) => p.map((x) => (x.id === id ? d.doctor : x)));
  };

  const handleSaveCondition = async () => {
    if (!editCond) return;
    const res = await optionalAuthFetch(`/api/platform/health/${editCond.id}`, {
      method: 'PATCH',
      body: JSON.stringify(editCond),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'আপডেট ব্যর্থ');
    setConditions((p) => p.map((x) => (x.id === editCond.id ? d.condition : x)));
    setEditCond(null);
    setMsg('স্বাস্থ্য তথ্য আপডেট হয়েছে।');
  };

  const handleSaveLifestyle = async () => {
    if (!editLife) return;
    const res = await optionalAuthFetch(`/api/platform/lifestyle/${editLife.id}`, {
      method: 'PATCH',
      body: JSON.stringify(editLife),
    });
    const d = await res.json();
    if (!res.ok) return setErr(d.error || 'আপডেট ব্যর্থ');
    setLifestyle((p) => p.map((x) => (x.id === editLife.id ? d.article : x)));
    setEditLife(null);
    setMsg('সুস্থ জীবনধারা গাইড আপডেট হয়েছে।');
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-semibold text-emerald-900">{msg}</div>}
      {err && <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-900">{err}</div>}

      {mode === 'sliders' && (
        <div className="space-y-4">
          <form onSubmit={handleAddSlider} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">নতুন স্লাইডার / ডান-থেকে-বাম নোটিফিকেশন টিকার যোগ করুন</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
              <select value={newSlider.sliderType} onChange={(e) => setNewSlider({ ...newSlider, sliderType: e.target.value })} className="rounded-xl border border-slate-300 px-3 py-2 bg-white">
                <option value="hero_product">Hero Product Slider</option>
                <option value="service">Service Slider</option>
                <option value="notification_ticker">Notification Ticker (RTL)</option>
              </select>
              <input value={newSlider.title} onChange={(e) => setNewSlider({ ...newSlider, title: e.target.value })} placeholder="শিরোনাম *" className="rounded-xl border border-slate-300 px-3 py-2 sm:col-span-2" required />
              <input value={newSlider.badgeText} onChange={(e) => setNewSlider({ ...newSlider, badgeText: e.target.value })} placeholder="ব্যাজ (নতুন / অফার)" className="rounded-xl border border-slate-300 px-3 py-2" />
              <input value={newSlider.subtitle} onChange={(e) => setNewSlider({ ...newSlider, subtitle: e.target.value })} placeholder="সাবটাইটেল / সংক্ষিপ্ত বিবরণ" className="rounded-xl border border-slate-300 px-3 py-2 sm:col-span-2" />
              <input value={newSlider.imageUrl} onChange={(e) => setNewSlider({ ...newSlider, imageUrl: e.target.value })} placeholder="ব্যানার ছবির URL (ঐচ্ছিক)" className="rounded-xl border border-slate-300 px-3 py-2" />
              <input type="number" min={2000} max={20000} value={newSlider.durationMs} onChange={(e) => setNewSlider({ ...newSlider, durationMs: Number(e.target.value) })} placeholder="সময় (ms)" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={newSlider.isNewPriority} onChange={(e) => setNewSlider({ ...newSlider, isNewPriority: e.target.checked })} />
                নতুন অগ্রাধিকার (আগে দেখাবে)
              </label>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#8E1B31] text-white text-xs font-bold flex items-center gap-1.5">
                <Plus className="w-3.5 h-3.5" /> যুক্ত করুন
              </button>
            </div>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
            {sliders.map((s) => (
              <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">{s.sliderType}</span>
                    {s.isNewPriority && <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">NEW PRIORITY</span>}
                    <span className="text-xs font-bold text-slate-900 truncate">{s.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">{s.subtitle || '—'} · {s.durationMs}ms</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleSlider(s)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold ${s.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}
                  >
                    {s.active ? 'চালু' : 'বন্ধ'}
                  </button>
                  <button type="button" onClick={() => handleDeleteSlider(s.id)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === 'doctors' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <h3 className="text-xs font-bold text-slate-900 mb-2">১৮টি এডিটেবল বিশেষজ্ঞ বিভাগ (কোনো ভুয়া ডাক্তার যুক্ত করা হয়নি)</h3>
            <div className="flex flex-wrap gap-1.5">
              {specialties.map((sp) => (
                <span key={sp.id} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-medium">
                  {sp.nameBn} ({sp.nameEn})
                </span>
              ))}
            </div>
          </div>

          <form onSubmit={handleAddDoctor} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">নতুন ডাক্তার প্রোফাইল যুক্ত করুন</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input value={newDoc.fullName} onChange={(e) => setNewDoc({ ...newDoc, fullName: e.target.value })} placeholder="ডাক্তারের পূর্ণ নাম *" className="rounded-xl border border-slate-300 px-3 py-2" required />
              <select
                value={newDoc.specialtyName}
                onChange={(e) => {
                  const found = specialties.find((x) => x.nameEn === e.target.value);
                  setNewDoc({ ...newDoc, specialtyId: found?.id || 0, specialtyName: e.target.value });
                }}
                className="rounded-xl border border-slate-300 px-3 py-2 bg-white"
              >
                {specialties.map((sp) => (
                  <option key={sp.id} value={sp.nameEn}>{sp.nameBn} — {sp.nameEn}</option>
                ))}
              </select>
              <input value={newDoc.qualification} onChange={(e) => setNewDoc({ ...newDoc, qualification: e.target.value })} placeholder="যোগ্যতা (যেমন: MBBS, FCPS)" className="rounded-xl border border-slate-300 px-3 py-2" />
              <input value={newDoc.registrationNumber} onChange={(e) => setNewDoc({ ...newDoc, registrationNumber: e.target.value })} placeholder="BMDC / রেজিস্ট্রেশন নম্বর" className="rounded-xl border border-slate-300 px-3 py-2 font-mono" />
              <input value={newDoc.chamberAddress} onChange={(e) => setNewDoc({ ...newDoc, chamberAddress: e.target.value })} placeholder="চেম্বার ঠিকানা" className="rounded-xl border border-slate-300 px-3 py-2" />
              <input value={newDoc.contactPhone} onChange={(e) => setNewDoc({ ...newDoc, contactPhone: e.target.value })} placeholder="যোগাযোগ নম্বর" className="rounded-xl border border-slate-300 px-3 py-2" />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold">ড্রাফট হিসেবে সংরক্ষণ করুন</button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3">নাম ও বিভাগ</th>
                  <th className="p-3">রেজিস্ট্রেশন নম্বর</th>
                  <th className="p-3">যাচাই অবস্থা</th>
                  <th className="p-3">স্ট্যাটাস</th>
                  <th className="p-3 text-right">পদক্ষেপ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doctors.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-400">এখনো কোনো ডাক্তার প্রোফাইল যুক্ত হয়নি। উপরের ফর্ম থেকে প্রকৃত ডাক্তার যুক্ত ও যাচাই করুন।</td></tr>
                ) : (
                  doctors.map((d) => (
                    <tr key={d.id}>
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{d.fullName}</div>
                        <div className="text-[11px] text-slate-500">{d.specialtyName} · {d.qualification}</div>
                      </td>
                      <td className="p-3 font-mono">{d.registrationNumber || '—'}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${d.verificationStatus === 'verified' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                          {d.verificationStatus}
                        </span>
                      </td>
                      <td className="p-3 font-semibold">{d.status}</td>
                      <td className="p-3 text-right space-x-1 whitespace-nowrap">
                        {d.verificationStatus !== 'verified' && (
                          <button type="button" onClick={() => handleUpdateDoctor(d.id, { verificationStatus: 'verified' })} className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Verify
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleUpdateDoctor(d.id, { status: d.status === 'published' ? 'hidden' : 'published' })}
                          className="px-2.5 py-1 rounded bg-slate-900 text-white text-[10px] font-bold"
                        >
                          {d.status === 'published' ? 'Hide' : 'Publish'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'health' && (
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-950 font-medium">
            শিক্ষামূলক স্বাস্থ্য তথ্য লাইব্রেরি: ১০টি বিভাগে ২০০টি সাধারণ রোগ। এগুলো রোগ নির্ণয় বা চিকিৎসা নির্দেশনা নয়; যোগ্য মেডিকেল রিভিউয়ার কর্তৃক পর্যালোচনার পর `medically_reviewed` করুন।
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={healthQ} onChange={(e) => setHealthQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && loadData()} placeholder="রোগের নাম বাংলা বা ইংরেজিতে খুঁজুন..." className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs" />
            </div>
            <select value={healthCatId} onChange={(e) => setHealthCatId(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white">
              <option value="all">সব বিভাগ (১০টি)</option>
              {categories.map((c) => <option key={c.id} value={String(c.id)}>{c.nameBn}</option>)}
            </select>
            <button type="button" onClick={loadData} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">খুঁজুন</button>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-slate-600">
                <tr>
                  <th className="p-3">কোড</th>
                  <th className="p-3">রোগ / অবস্থা</th>
                  <th className="p-3">রিভিউয়ার</th>
                  <th className="p-3">স্ট্যাটাস</th>
                  <th className="p-3 text-right">এডিট</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {conditions.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono text-[11px] text-slate-500">{c.code}</td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{c.nameBn}</div>
                      <div className="text-[11px] text-slate-500">{c.nameEn}</div>
                    </td>
                    <td className="p-3 text-[11px] text-slate-600">{c.medicalReviewer}</td>
                    <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">{c.publicationStatus}</span></td>
                    <td className="p-3 text-right">
                      <button type="button" onClick={() => setEditCond(c)} className="px-3 py-1 rounded bg-[#0F766E] text-white text-[10px] font-bold">সম্পাদনা</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'lifestyle' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {lifestyle.map((a) => (
            <div key={a.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">{a.titleBn}</h4>
                <p className="text-[11px] text-slate-500">{a.titleEn}</p>
                <p className="text-xs text-slate-700 mt-2 line-clamp-3">{a.summary}</p>
              </div>
              <button type="button" onClick={() => setEditLife(a)} className="w-full py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">সম্পাদনা করুন</button>
            </div>
          ))}
        </div>
      )}

      {/* Edit Health Condition Modal */}
      {editCond && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-slate-900">{editCond.nameBn} ({editCond.nameEn})</h3>
              <button type="button" onClick={() => setEditCond(null)}><X className="w-5 h-5" /></button>
            </div>
            {(
              [
                ['overview', 'সংক্ষিপ্ত বিবরণ'],
                ['commonSymptoms', 'সাধারণ লক্ষণ'],
                ['riskFactors', 'ঝুঁকির কারণ'],
                ['prevention', 'প্রতিরোধ'],
                ['whenToSeekCare', 'কখন ডাক্তার দেখাবেন'],
                ['referencesText', 'তথ্যসূত্র'],
                ['medicalReviewer', 'মেডিকেল রিভিউয়ার'],
                ['reviewDate', 'রিভিউ তারিখ'],
              ] as const
            ).map(([k, lbl]) => (
              <label key={k} className="block space-y-1 text-xs">
                <span className="font-semibold text-slate-700">{lbl}</span>
                <textarea
                  rows={k === 'medicalReviewer' || k === 'reviewDate' ? 1 : 2}
                  value={editCond[k]}
                  onChange={(e) => setEditCond({ ...editCond, [k]: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </label>
            ))}
            <select
              value={editCond.publicationStatus}
              onChange={(e) => setEditCond({ ...editCond, publicationStatus: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
            >
              <option value="draft">draft</option>
              <option value="educational_reference">educational_reference</option>
              <option value="medically_reviewed">medically_reviewed</option>
              <option value="hidden">hidden</option>
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditCond(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold">বাতিল</button>
              <button type="button" onClick={handleSaveCondition} className="px-5 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold">সেভ করুন</button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Lifestyle Modal */}
      {editLife && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-xl p-6 space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-slate-900">{editLife.titleBn}</h3>
              <button type="button" onClick={() => setEditLife(null)}><X className="w-5 h-5" /></button>
            </div>
            <textarea rows={2} value={editLife.summary} onChange={(e) => setEditLife({ ...editLife, summary: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <textarea rows={3} value={editLife.keyGuidance} onChange={(e) => setEditLife({ ...editLife, keyGuidance: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <textarea rows={2} value={editLife.warningNotes} onChange={(e) => setEditLife({ ...editLife, warningNotes: e.target.value })} className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditLife(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-xs font-bold">বাতিল</button>
              <button type="button" onClick={handleSaveLifestyle} className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">সেভ করুন</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
