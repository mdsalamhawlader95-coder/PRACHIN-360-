import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  HeartPulse,
  PhoneCall,
  Search,
  Stethoscope,
} from 'lucide-react';
import { optionalAuthFetch } from '../lib/firebase.ts';
import { ReadAloudButton } from './ReadAloudButton.tsx';
import type {
  DoctorDTO,
  DoctorSpecialtyDTO,
  HealthCategoryDTO,
  HealthConditionDTO,
  LifestyleArticleDTO,
} from './admin/adminTypes.ts';

export function DoctorDirectoryView({ onAskAi }: { onAskAi: (ctx: string) => void }) {
  const [specialties, setSpecialties] = useState<DoctorSpecialtyDTO[]>([]);
  const [doctors, setDoctors] = useState<DoctorDTO[]>([]);
  const [activeSpec, setActiveSpec] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    optionalAuthFetch('/api/platform/doctors')
      .then((r) => r.json())
      .then((d) => {
        setSpecialties(d.specialties || []);
        setDoctors(d.doctors || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const filtered = doctors.filter(
    (d) => activeSpec === 'all' || String(d.specialtyId) === activeSpec || d.specialtyName === activeSpec,
  );

  return (
    <section className="space-y-5">
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Stethoscope className="w-6 h-6 text-[#0F766E]" /> ডাক্তার ডিরেক্টরি
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            ১৮টি বিশেষজ্ঞ বিভাগ · কেবল যাচাইকৃত ও প্রকাশিত ডাক্তার প্রোফাইল এখানে দেখানো হয়।
          </p>
        </div>
        <button
          type="button"
          onClick={() => onAskAi('ডাক্তার ডিরেক্টরি ও বিশেষজ্ঞ বাছাই সম্পর্কে জানতে চাই।')}
          className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold whitespace-nowrap"
        >
          AI সহকারীকে জিজ্ঞাসা করুন
        </button>
      </div>

      {/* 18 Specialty Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setActiveSpec('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${activeSpec === 'all' ? 'bg-[#8E1B31] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
        >
          সব বিভাগ ({specialties.length})
        </button>
        {specialties.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setActiveSpec(String(s.id))}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${activeSpec === String(s.id) ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}
          >
            {s.nameBn}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12 text-xs text-slate-500">তথ্য লোড হচ্ছে...</div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-2">
          <Stethoscope className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">এই বিভাগে এখনো কোনো যাচাইকৃত ডাক্তার প্রকাশিত হয়নি</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            বিশ্বস্ততার জন্য আমরা কোনো কাল্পনিক বা অযাচাইকৃত ডাক্তার প্রোফাইল দেখাই না। প্রকৃত BMDC রেজিস্ট্রেশন যাচাইয়ের পর প্রোফাইল প্রকাশিত হবে।
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((d) => (
            <article key={d.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-start gap-3">
                {d.photoUrl ? (
                  <img src={d.photoUrl} alt={d.fullName} className="w-14 h-14 rounded-2xl object-cover border" />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-teal-50 text-teal-800 flex items-center justify-center shrink-0">
                    <Stethoscope className="w-6 h-6" />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1">
                    {d.fullName}
                    {d.verificationStatus === 'verified' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                  </h3>
                  <p className="text-xs text-[#0F766E] font-semibold">{d.specialtyName}</p>
                  <p className="text-[11px] text-slate-500">{d.qualification}</p>
                </div>
              </div>
              <div className="text-xs text-slate-600 space-y-1">
                {d.chamberAddress && <p>চেম্বার: {d.chamberAddress}</p>}
                <p>পরামর্শ: {d.consultationType} · অভিজ্ঞতা: {d.experienceYears} বছর</p>
              </div>
              <div className="flex gap-2">
                {d.contactPhone && (
                  <a href={`tel:${d.contactPhone}`} className="flex-1 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1">
                    <PhoneCall className="w-3.5 h-3.5" /> কল করুন
                  </a>
                )}
                {d.appointmentLink && (
                  <a href={d.appointmentLink} target="_blank" rel="noreferrer" className="flex-1 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold text-center">
                    অ্যাপয়েন্টমেন্ট
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function HealthLibraryView({ onAskAi }: { onAskAi: (ctx: string) => void }) {
  const [tab, setTab] = useState<'conditions' | 'lifestyle'>('conditions');
  const [categories, setCategories] = useState<HealthCategoryDTO[]>([]);
  const [conditions, setConditions] = useState<HealthConditionDTO[]>([]);
  const [lifestyle, setLifestyle] = useState<LifestyleArticleDTO[]>([]);
  const [catId, setCatId] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<HealthConditionDTO | null>(null);
  const [disclaimer, setDisclaimer] = useState('');

  const loadConditions = async () => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    else if (catId !== 'all') params.set('categoryId', catId);
    const res = await optionalAuthFetch(`/api/platform/health?${params.toString()}`);
    const d = await res.json();
    setCategories(d.categories || []);
    setConditions(d.conditions || []);
    setDisclaimer(d.disclaimer || '');
  };

  useEffect(() => {
    loadConditions();
    optionalAuthFetch('/api/platform/lifestyle')
      .then((r) => r.json())
      .then((d) => setLifestyle(d.articles || []));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catId]);

  return (
    <section className="space-y-5">
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-6 h-6 text-[#8E1B31]" /> স্বাস্থ্য তথ্য লাইব্রেরি (২০০ রোগ ও ১২ গাইড)
            </h1>
            <p className="text-xs text-slate-600 mt-1">বাংলাদেশের সাধারণ ২০০টি রোগের শিক্ষামূলক নির্দেশিকা এবং সুস্থ জীবনধারার ১২টি অধ্যায়।</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setTab('conditions')} className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'conditions' ? 'bg-[#8E1B31] text-white' : 'bg-slate-100 text-slate-800'}`}>
              ২০০ রোগ ({conditions.length})
            </button>
            <button type="button" onClick={() => setTab('lifestyle')} className={`px-4 py-2 rounded-xl text-xs font-bold ${tab === 'lifestyle' ? 'bg-[#0F766E] text-white' : 'bg-slate-100 text-slate-800'}`}>
              সুস্থ জীবনধারা (১২)
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-950 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>{disclaimer || 'এই তথ্যসমূহ শুধুমাত্র শিক্ষামূলক ও সচেতনতামূলক উদ্দেশ্যে; এটি রোগ নির্ণয় বা চিকিৎসার বিকল্প নয়। জরুরি অবস্থায় ৯৯৯-এ কল করুন।'}</span>
        </div>
      </div>

      {tab === 'conditions' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadConditions()}
                placeholder="বাংলা বা ইংরেজিতে রোগ খুঁজুন (যেমন: ডায়াবেটিস, Dengue, Migraine)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <button type="button" onClick={loadConditions} className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">খুঁজুন</button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setCatId('all')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${catId === 'all' ? 'bg-[#8E1B31] text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>সব বিভাগ (১০টি)</button>
            {categories.map((c) => (
              <button key={c.id} type="button" onClick={() => setCatId(String(c.id))} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${catId === String(c.id) ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
                {c.nameBn}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {conditions.map((c) => (
              <article key={c.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 hover:border-[#0F766E] transition-colors">
                <div>
                  <span className="text-[10px] font-mono text-slate-400">{c.code}</span>
                  <h3 className="text-sm font-bold text-slate-900">{c.nameBn}</h3>
                  <p className="text-xs text-[#0F766E] font-medium">{c.nameEn}</p>
                  <p className="text-xs text-slate-600 mt-2 line-clamp-2">{c.overview}</p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <ReadAloudButton compact text={`${c.nameBn}. ${c.overview} প্রতিরোধ: ${c.prevention}`} />
                  <button
                    type="button"
                    onClick={() => setSelected(c)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold"
                  >
                    বিস্তারিত পড়ুন
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {tab === 'lifestyle' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {lifestyle.map((a) => (
            <article key={a.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                    <HeartPulse className="w-4 h-4 text-[#0F766E]" /> {a.titleBn}
                  </h3>
                  <p className="text-[11px] text-slate-500">{a.titleEn}</p>
                </div>
                <ReadAloudButton compact text={`${a.titleBn}. ${a.summary} ${a.keyGuidance}`} />
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{a.keyGuidance}</p>
              <ul className="list-disc list-inside text-xs text-slate-600 space-y-1">
                {(a.dailyTips || []).map((t) => <li key={t}>{t}</li>)}
              </ul>
              {a.warningNotes && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-[11px] text-rose-900">{a.warningNotes}</div>
              )}
            </article>
          ))}
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{selected.nameBn}</h2>
                <p className="text-xs text-[#0F766E] font-semibold">{selected.nameEn} · {selected.code}</p>
              </div>
              <ReadAloudButton text={`${selected.nameBn}. ${selected.overview}. লক্ষণ: ${selected.commonSymptoms}. প্রতিরোধ: ${selected.prevention}. কখন ডাক্তার দেখাবেন: ${selected.whenToSeekCare}`} />
            </div>
            <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
              <div><strong className="text-slate-900">বিবরণ:</strong> {selected.overview}</div>
              <div><strong className="text-slate-900">সাধারণ লক্ষণ:</strong> {selected.commonSymptoms}</div>
              <div><strong className="text-slate-900">ঝুঁকির কারণ:</strong> {selected.riskFactors}</div>
              <div><strong className="text-slate-900">প্রতিরোধ:</strong> {selected.prevention}</div>
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-950">
                <strong>কখন দ্রুত ডাক্তার দেখাবেন:</strong> {selected.whenToSeekCare}
              </div>
              <div className="text-[11px] text-slate-500">
                মেডিকেল রিভিউয়ার: {selected.medicalReviewer} · তথ্যসূত্র: {selected.referencesText}
              </div>
            </div>
            <div className="flex flex-wrap justify-between gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => {
                  const n = selected.nameBn;
                  setSelected(null);
                  onAskAi(`${n} সম্পর্কে সাধারণ শিক্ষামূলক সচেতনতা তথ্য দিন।`);
                }}
                className="px-4 py-2 rounded-xl bg-[#0F766E] text-white text-xs font-bold"
              >
                AI সহকারীকে জিজ্ঞাসা করুন
              </button>
              <button type="button" onClick={() => setSelected(null)} className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">বন্ধ করুন</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
