import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Edit3,
  Eye,
  FolderPlus,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import type { MasterCategoryDTO, MasterSubcategoryDTO } from './masterCatalogTypes.ts';
import {
  CATALOG_ICON_OPTIONS,
  CATEGORY_ACCENT_SWATCHES,
  CatalogIconBadge,
} from './catalogIconRegistry.tsx';

interface Props {
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onCategoriesChanged?: () => void;
  onOpenServicesForCategory?: (categoryId: number, subcategoryId?: number) => void;
}

const EMPTY_CAT_FORM = {
  nameBn: '',
  nameEn: '',
  slug: '',
  description: '',
  iconKey: 'Layers',
  iconUrl: '',
  bannerUrl: '',
  seoTitle: '',
  seoDescription: '',
  displayOrder: 1,
  isFeatured: false,
  isActive: true,
  visibility: 'published' as 'published' | 'draft' | 'hidden',
  colorHex: '#0F172A',
};

const EMPTY_SUB_FORM = {
  categoryId: 0,
  nameBn: '',
  nameEn: '',
  slug: '',
  description: '',
  iconKey: 'FolderOpen',
  iconUrl: '',
  bannerUrl: '',
  seoTitle: '',
  seoDescription: '',
  displayOrder: 1,
  isFeatured: false,
  isActive: true,
  visibility: 'published' as 'published' | 'draft' | 'hidden',
};

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}

const VIS_LABEL: Record<string, string> = {
  published: 'প্রকাশিত',
  draft: 'খসড়া',
  hidden: 'লুকানো',
};

export function MasterCategoryPanel({ onToast, onCategoriesChanged, onOpenServicesForCategory }: Props) {
  const [categories, setCategories] = useState<MasterCategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [visFilter, setVisFilter] = useState<'all' | 'published' | 'draft' | 'hidden'>('all');
  const [expandedIds, setExpandedIds] = useState<number[]>([]);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [catForm, setCatForm] = useState(EMPTY_CAT_FORM);
  const [catSaving, setCatSaving] = useState(false);

  const [subModalOpen, setSubModalOpen] = useState(false);
  const [editingSubId, setEditingSubId] = useState<number | null>(null);
  const [subForm, setSubForm] = useState(EMPTY_SUB_FORM);
  const [subSaving, setSubSaving] = useState(false);

  const [uploadingField, setUploadingField] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'category' | 'subcategory';
    id: number;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await optionalAuthFetch('/api/master-catalog/admin/categories');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ক্যাটাগরি লোড করা যায়নি।');
      const list = Array.isArray(data.categories) ? (data.categories as MasterCategoryDTO[]) : [];
      setCategories(list);
      // Expand first category containing subcategories for immediate discovery
      setExpandedIds((prev) => {
        if (prev.length > 0) return prev;
        const firstWithSubs = list.find((c) => (c.subcategories?.length || 0) > 0);
        return firstWithSubs ? [firstWithSubs.id] : [];
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ক্যাটাগরি লোড ব্যর্থ।', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((c) => {
      if (visFilter !== 'all' && c.visibility !== visFilter) return false;
      if (!q) return true;
      const inCat =
        c.nameBn.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q);
      const inSub = (c.subcategories || []).some(
        (s) =>
          s.nameBn.toLowerCase().includes(q) ||
          s.nameEn.toLowerCase().includes(q) ||
          s.slug.toLowerCase().includes(q),
      );
      return inCat || inSub;
    });
  }, [categories, search, visFilter]);

  const totals = useMemo(() => {
    const subCount = categories.reduce((acc, c) => acc + (c.subcategoryCount ?? c.subcategories?.length ?? 0), 0);
    const srvCount = categories.reduce((acc, c) => acc + (c.serviceCount ?? 0), 0);
    const publishedCount = categories.filter((c) => c.visibility === 'published' && c.isActive).length;
    return { catCount: categories.length, subCount, srvCount, publishedCount };
  }, [categories]);

  const handleImageUpload = async (
    file: File | undefined,
    fieldKey: 'cat_icon' | 'cat_banner' | 'sub_icon' | 'sub_banner',
  ) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onToast('ছবির সর্বোচ্চ সাইজ ৫MB।', 'error');
      return;
    }
    setUploadingField(fieldKey);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await optionalAuthFetch('/api/master-catalog/admin/media/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, fileName: file.name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'আপলোড ব্যর্থ।');
      if (fieldKey === 'cat_icon') setCatForm((p) => ({ ...p, iconUrl: data.url }));
      if (fieldKey === 'cat_banner') setCatForm((p) => ({ ...p, bannerUrl: data.url }));
      if (fieldKey === 'sub_icon') setSubForm((p) => ({ ...p, iconUrl: data.url }));
      if (fieldKey === 'sub_banner') setSubForm((p) => ({ ...p, bannerUrl: data.url }));
      onToast('ছবি সফলভাবে আপলোড হয়েছে।', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ছবি আপলোড ব্যর্থ।', 'error');
    } finally {
      setUploadingField('');
    }
  };

  const openNewCategory = () => {
    setEditingCatId(null);
    setCatForm({ ...EMPTY_CAT_FORM, displayOrder: categories.length + 1 });
    setCatModalOpen(true);
  };

  const openEditCategory = (cat: MasterCategoryDTO) => {
    setEditingCatId(cat.id);
    setCatForm({
      nameBn: cat.nameBn,
      nameEn: cat.nameEn,
      slug: cat.slug,
      description: cat.description,
      iconKey: cat.iconKey || 'Layers',
      iconUrl: cat.iconUrl,
      bannerUrl: cat.bannerUrl,
      seoTitle: cat.seoTitle,
      seoDescription: cat.seoDescription,
      displayOrder: cat.displayOrder,
      isFeatured: cat.isFeatured,
      isActive: cat.isActive,
      visibility: cat.visibility,
      colorHex: cat.colorHex || '#0F172A',
    });
    setCatModalOpen(true);
  };

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catForm.nameBn.trim()) {
      onToast('ক্যাটাগরির বাংলা নাম বাধ্যতামূলক।', 'error');
      return;
    }
    setCatSaving(true);
    try {
      const url = editingCatId
        ? `/api/master-catalog/admin/categories/${editingCatId}`
        : '/api/master-catalog/admin/categories';
      const method = editingCatId ? 'PUT' : 'POST';
      const res = await optionalAuthFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(catForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ক্যাটাগরি সংরক্ষণ ব্যর্থ।');
      onToast(editingCatId ? 'ক্যাটাগরি আপডেট হয়েছে।' : 'নতুন ক্যাটাগরি তৈরি হয়েছে।', 'success');
      setCatModalOpen(false);
      await loadCategories();
      onCategoriesChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ।', 'error');
    } finally {
      setCatSaving(false);
    }
  };

  const openNewSubcategory = (categoryId: number) => {
    const parent = categories.find((c) => c.id === categoryId);
    setEditingSubId(null);
    setSubForm({
      ...EMPTY_SUB_FORM,
      categoryId,
      displayOrder: (parent?.subcategories?.length || 0) + 1,
    });
    setSubModalOpen(true);
  };

  const openEditSubcategory = (sub: MasterSubcategoryDTO) => {
    setEditingSubId(sub.id);
    setSubForm({
      categoryId: sub.categoryId,
      nameBn: sub.nameBn,
      nameEn: sub.nameEn,
      slug: sub.slug,
      description: sub.description,
      iconKey: sub.iconKey || 'FolderOpen',
      iconUrl: sub.iconUrl,
      bannerUrl: sub.bannerUrl,
      seoTitle: sub.seoTitle,
      seoDescription: sub.seoDescription,
      displayOrder: sub.displayOrder,
      isFeatured: sub.isFeatured,
      isActive: sub.isActive,
      visibility: sub.visibility,
    });
    setSubModalOpen(true);
  };

  const saveSubcategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subForm.categoryId || !subForm.nameBn.trim()) {
      onToast('মূল ক্যাটাগরি ও সাবক্যাটাগরির বাংলা নাম দিন।', 'error');
      return;
    }
    setSubSaving(true);
    try {
      const url = editingSubId
        ? `/api/master-catalog/admin/subcategories/${editingSubId}`
        : '/api/master-catalog/admin/subcategories';
      const method = editingSubId ? 'PUT' : 'POST';
      const res = await optionalAuthFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সাবক্যাটাগরি সংরক্ষণ ব্যর্থ।');
      onToast(editingSubId ? 'সাবক্যাটাগরি আপডেট হয়েছে।' : 'নতুন সাবক্যাটাগরি তৈরি হয়েছে।', 'success');
      setSubModalOpen(false);
      setExpandedIds((prev) => (prev.includes(subForm.categoryId) ? prev : [...prev, subForm.categoryId]));
      await loadCategories();
      onCategoriesChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ।', 'error');
    } finally {
      setSubSaving(false);
    }
  };

  const toggleCatActive = async (cat: MasterCategoryDTO) => {
    try {
      const res = await optionalAuthFetch(`/api/master-catalog/admin/categories/${cat.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'আপডেট ব্যর্থ।');
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? { ...c, isActive: !cat.isActive } : c)));
      onToast(`${cat.nameBn} ${!cat.isActive ? 'চালু' : 'বন্ধ'} করা হয়েছে।`, 'info');
      onCategoriesChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'আপডেট ব্যর্থ।', 'error');
    }
  };

  const confirmSoftDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const path =
        deleteTarget.type === 'category'
          ? `/api/master-catalog/admin/categories/${deleteTarget.id}`
          : `/api/master-catalog/admin/subcategories/${deleteTarget.id}`;
      const res = await optionalAuthFetch(path, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'মুছে ফেলা যায়নি।');
      onToast(`"${deleteTarget.name}" রিসাইকেল বিনে পাঠানো হয়েছে (৩০ দিন রিকভারি)।`, 'info');
      setDeleteTarget(null);
      await loadCategories();
      onCategoriesChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'মোছা ব্যর্থ।', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">ক্যাটাগরি ও সাবক্যাটাগরি ম্যানেজমেন্ট</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ক্যাটাগরি এবং সার্ভিস সম্পূর্ণ আলাদা কাঠামো। এখান থেকে আনলিমিটেড ক্যাটাগরি ও সাবক্যাটাগরি তৈরি করা যায়।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadCategories()}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> রিফ্রেশ
          </button>
          <button
            type="button"
            onClick={openNewCategory}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F52] rounded-lg hover:bg-[#142f75] flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> নতুন ক্যাটাগরি
          </button>
        </div>
      </div>

      {/* Summary Strip (clean unboxed hairline dividers, tabular numbers) */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs text-slate-500">মোট ক্যাটাগরি</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{totals.catCount}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">সক্রিয় ও প্রকাশিত</p>
          <p className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{totals.publishedCount}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">মোট সাবক্যাটাগরি</p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{totals.subCount}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">সংযুক্ত সার্ভিস</p>
          <p className="text-2xl font-bold text-[#1668E3] mt-1 tabular-nums">{totals.srvCount}</p>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ক্যাটাগরি, সাবক্যাটাগরি বা স্লাগ খুঁজুন..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1668E3]/25 focus:bg-white"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          {(['all', 'published', 'draft', 'hidden'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVisFilter(v)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                visFilter === v ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {v === 'all' ? 'সবগুলো' : VIS_LABEL[v]}
            </button>
          ))}
        </div>
      </div>

      {/* Category Data Table with Expandable Subcategories */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-700">কোনো ক্যাটাগরি পাওয়া যায়নি</p>
            <p className="text-xs text-slate-500 mt-1">নতুন ক্যাটাগরি যোগ করতে উপরের বাটনে ক্লিক করুন।</p>
            <button
              type="button"
              onClick={openNewCategory}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F52] rounded-lg hover:bg-[#142f75]"
            >
              প্রথম ক্যাটাগরি তৈরি করুন
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3 w-12">ক্রম</th>
                  <th className="px-4 py-3">ক্যাটাগরি</th>
                  <th className="px-4 py-3 text-right">সাবক্যাটাগরি</th>
                  <th className="px-4 py-3 text-right">সার্ভিস</th>
                  <th className="px-4 py-3">অবস্থা</th>
                  <th className="px-4 py-3 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((cat) => {
                  const isExp = expandedIds.includes(cat.id);
                  const subs = cat.subcategories || [];
                  return (
                    <React.Fragment key={cat.id}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-500">{cat.displayOrder}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => toggleExpand(cat.id)}
                              className="p-1 text-slate-400 hover:text-slate-700 rounded shrink-0"
                              title="সাবক্যাটাগরি দেখুন"
                            >
                              {isExp ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                            </button>
                            <CatalogIconBadge
                              iconKey={cat.iconKey}
                              imageUrl={cat.iconUrl}
                              colorHex={cat.colorHex}
                              alt={cat.nameBn}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-slate-900 text-[13px]">{cat.nameBn}</span>
                                {cat.isFeatured && (
                                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 truncate">
                                {cat.nameEn || '—'} · <span className="font-mono">{cat.slug}</span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-700">
                          {subs.length}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => onOpenServicesForCategory?.(cat.id)}
                            className="font-mono tabular-nums font-semibold text-[#1668E3] hover:underline"
                          >
                            {cat.serviceCount ?? 0} টি
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => void toggleCatActive(cat)}
                              className={`font-semibold whitespace-nowrap ${
                                cat.isActive ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              {cat.isActive ? 'চালু' : 'বন্ধ'}
                            </button>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-600">{VIS_LABEL[cat.visibility] || cat.visibility}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openNewSubcategory(cat.id)}
                              className="px-2.5 py-1.5 text-[11px] font-semibold text-[#0B1F52] bg-slate-100 hover:bg-slate-200 rounded-md flex items-center gap-1 whitespace-nowrap"
                              title="সাবক্যাটাগরি যোগ করুন"
                            >
                              <FolderPlus className="w-3.5 h-3.5" /> সাবক্যাটাগরি
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditCategory(cat)}
                              className="p-1.5 text-slate-600 hover:text-[#1668E3] hover:bg-slate-100 rounded-md"
                              title="এডিট করুন"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'category', id: cat.id, name: cat.nameBn })}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              title="রিসাইকেল বিনে পাঠান"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Subcategories Panel */}
                      {isExp && (
                        <tr className="bg-slate-50/60">
                          <td colSpan={6} className="px-6 py-4">
                            <div className="flex items-center justify-between mb-3">
                              <p className="text-xs font-semibold text-slate-700">
                                {cat.nameBn} — সাবক্যাটাগরি তালিকা ({subs.length})
                              </p>
                              <button
                                type="button"
                                onClick={() => openNewSubcategory(cat.id)}
                                className="text-xs font-semibold text-[#1668E3] hover:underline flex items-center gap-1"
                              >
                                <Plus className="w-3.5 h-3.5" /> নতুন সাবক্যাটাগরি যোগ করুন
                              </button>
                            </div>
                            {subs.length === 0 ? (
                              <p className="text-xs text-slate-500 py-3">
                                এই ক্যাটাগরিতে এখনো কোনো সাবক্যাটাগরি নেই।
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                                {subs.map((sub) => (
                                  <div
                                    key={sub.id}
                                    className="bg-white border border-slate-200 rounded-lg p-3 flex items-center justify-between gap-2"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <CatalogIconBadge
                                        iconKey={sub.iconKey}
                                        imageUrl={sub.iconUrl}
                                        colorHex={cat.colorHex}
                                        size="sm"
                                        alt={sub.nameBn}
                                      />
                                      <div className="min-w-0">
                                        <p className="font-semibold text-slate-900 truncate">{sub.nameBn}</p>
                                        <p className="text-[11px] text-slate-500 truncate">
                                          {sub.serviceCount ?? 0} টি সার্ভিস ·{' '}
                                          {sub.isActive ? 'চালু' : 'বন্ধ'}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => onOpenServicesForCategory?.(cat.id, sub.id)}
                                        className="p-1.5 text-slate-500 hover:text-[#1668E3] rounded"
                                        title="সার্ভিস তালিকা"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openEditSubcategory(sub)}
                                        className="p-1.5 text-slate-500 hover:text-[#1668E3] rounded"
                                        title="এডিট"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDeleteTarget({ type: 'subcategory', id: sub.id, name: sub.nameBn })
                                        }
                                        className="p-1.5 text-slate-500 hover:text-rose-600 rounded"
                                        title="রিসাইকেল বিনে পাঠান"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Category Create / Edit Modal */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingCatId ? 'ক্যাটাগরি সম্পাদনা' : 'নতুন ক্যাটাগরি তৈরি'}
              </h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveCategory} className="overflow-y-auto p-5 space-y-4 text-xs">
              {/* Live Card Preview */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex items-center gap-3">
                <CatalogIconBadge
                  iconKey={catForm.iconKey}
                  imageUrl={catForm.iconUrl}
                  colorHex={catForm.colorHex}
                  size="lg"
                  alt="Preview"
                />
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500">লাইভ প্রিভিউ (কাস্টমার সাইট)</p>
                  <p className="font-bold text-slate-900 text-sm truncate">
                    {catForm.nameBn || 'ক্যাটাগরির নাম'}
                  </p>
                  <p className="text-[11px] text-slate-600 truncate">
                    {catForm.description || 'সংক্ষিপ্ত পরিচিতি এখানে দেখাবে।'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">নাম (বাংলা) *</span>
                  <input
                    required
                    value={catForm.nameBn}
                    onChange={(e) => setCatForm({ ...catForm, nameBn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1668E3]/25"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">নাম (English)</span>
                  <input
                    value={catForm.nameEn}
                    onChange={(e) => setCatForm({ ...catForm, nameEn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1668E3]/25"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">Slug (URL)</span>
                  <input
                    value={catForm.slug}
                    onChange={(e) => setCatForm({ ...catForm, slug: e.target.value })}
                    placeholder="auto-generated"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#1668E3]/25"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">ক্রম (Display Order)</span>
                  <input
                    type="number"
                    min={0}
                    value={catForm.displayOrder}
                    onChange={(e) => setCatForm({ ...catForm, displayOrder: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-[#1668E3]/25"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">দৃশ্যমানতা (Visibility)</span>
                  <select
                    value={catForm.visibility}
                    onChange={(e) =>
                      setCatForm({ ...catForm, visibility: e.target.value as 'published' | 'draft' | 'hidden' })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1668E3]/25"
                  >
                    <option value="published">প্রকাশিত (Published)</option>
                    <option value="draft">খসড়া (Draft)</option>
                    <option value="hidden">লুকানো (Hidden)</option>
                  </select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">বিবরণ</span>
                <textarea
                  rows={2}
                  value={catForm.description}
                  onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1668E3]/25"
                />
              </label>

              {/* Icon Selector & Accent Color */}
              <div className="space-y-2">
                <span className="font-semibold text-slate-700 block">Outline SVG আইকন নির্বাচন</span>
                <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5 max-h-36 overflow-y-auto p-2 border border-slate-200 rounded-lg bg-slate-50">
                  {CATALOG_ICON_OPTIONS.map((opt) => {
                    const IconC = opt.Icon;
                    const active = catForm.iconKey === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setCatForm({ ...catForm, iconKey: opt.key })}
                        title={`${opt.labelBn} (${opt.domain})`}
                        className={`p-2 rounded-lg border flex items-center justify-center transition ${
                          active
                            ? 'bg-white border-[#1668E3] text-[#1668E3] shadow-xs'
                            : 'border-transparent text-slate-600 hover:bg-white'
                        }`}
                      >
                        <IconC className="w-4 h-4" strokeWidth={1.8} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="font-semibold text-slate-700 block">Accent Color</span>
                <div className="flex flex-wrap items-center gap-2">
                  {CATEGORY_ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setCatForm({ ...catForm, colorHex: hex })}
                      className={`w-7 h-7 rounded-lg border-2 ${
                        catForm.colorHex.toLowerCase() === hex.toLowerCase()
                          ? 'border-slate-900 scale-110'
                          : 'border-white'
                      }`}
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                  <input
                    type="color"
                    value={catForm.colorHex}
                    onChange={(e) => setCatForm({ ...catForm, colorHex: e.target.value })}
                    className="w-8 h-7 rounded cursor-pointer border border-slate-300"
                  />
                </div>
              </div>

              {/* Icon & Banner Image Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="font-semibold text-slate-700 block">কাস্টম আইকন ছবি (ঐচ্ছিক, ≤5MB)</span>
                  <div className="flex items-center gap-2">
                    <input
                      value={catForm.iconUrl}
                      onChange={(e) => setCatForm({ ...catForm, iconUrl: e.target.value })}
                      placeholder="https://... বা আপলোড করুন"
                      className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg min-w-0"
                    />
                    <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer shrink-0 flex items-center gap-1 font-semibold">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingField === 'cat_icon' ? '...' : 'আপলোড'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => void handleImageUpload(e.target.files?.[0], 'cat_icon')}
                      />
                    </label>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="font-semibold text-slate-700 block">ক্যাটাগরি ব্যানার (3:2 WebP, ≤5MB)</span>
                  <div className="flex items-center gap-2">
                    <input
                      value={catForm.bannerUrl}
                      onChange={(e) => setCatForm({ ...catForm, bannerUrl: e.target.value })}
                      placeholder="https://... বা আপলোড করুন"
                      className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg min-w-0"
                    />
                    <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer shrink-0 flex items-center gap-1 font-semibold">
                      <ImageIcon className="w-3.5 h-3.5" />
                      {uploadingField === 'cat_banner' ? '...' : 'আপলোড'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => void handleImageUpload(e.target.files?.[0], 'cat_banner')}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* SEO */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">SEO Title</span>
                  <input
                    value={catForm.seoTitle}
                    onChange={(e) => setCatForm({ ...catForm, seoTitle: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">SEO Description</span>
                  <input
                    value={catForm.seoDescription}
                    onChange={(e) => setCatForm({ ...catForm, seoDescription: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={catForm.isFeatured}
                    onChange={(e) => setCatForm({ ...catForm, isFeatured: e.target.checked })}
                    className="rounded"
                  />
                  Featured ক্যাটাগরি
                </label>
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={catForm.isActive}
                    onChange={(e) => setCatForm({ ...catForm, isActive: e.target.checked })}
                    className="rounded"
                  />
                  সক্রিয় (Active)
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700 hover:bg-slate-50"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={catSaving}
                  className="px-5 py-2 bg-[#0B1F52] text-white rounded-lg font-semibold hover:bg-[#142f75] disabled:opacity-60"
                >
                  {catSaving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Subcategory Create / Edit Modal */}
      {subModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editingSubId ? 'সাবক্যাটাগরি সম্পাদনা' : 'নতুন সাবক্যাটাগরি তৈরি'}
              </h3>
              <button
                type="button"
                onClick={() => setSubModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={saveSubcategory} className="overflow-y-auto p-5 space-y-4 text-xs">
              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">মূল ক্যাটাগরি *</span>
                <select
                  required
                  value={subForm.categoryId}
                  onChange={(e) => setSubForm({ ...subForm, categoryId: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value={0}>নির্বাচন করুন...</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameBn}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">নাম (বাংলা) *</span>
                  <input
                    required
                    value={subForm.nameBn}
                    onChange={(e) => setSubForm({ ...subForm, nameBn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">নাম (English)</span>
                  <input
                    value={subForm.nameEn}
                    onChange={(e) => setSubForm({ ...subForm, nameEn: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="font-semibold text-slate-700">বিবরণ</span>
                <textarea
                  rows={2}
                  value={subForm.description}
                  onChange={(e) => setSubForm({ ...subForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">ক্রম</span>
                  <input
                    type="number"
                    min={0}
                    value={subForm.displayOrder}
                    onChange={(e) => setSubForm({ ...subForm, displayOrder: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700">দৃশ্যমানতা</span>
                  <select
                    value={subForm.visibility}
                    onChange={(e) =>
                      setSubForm({ ...subForm, visibility: e.target.value as 'published' | 'draft' | 'hidden' })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="published">প্রকাশিত</option>
                    <option value="draft">খসড়া</option>
                    <option value="hidden">লুকানো</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={subForm.isActive}
                    onChange={(e) => setSubForm({ ...subForm, isActive: e.target.checked })}
                  />
                  সক্রিয় (Active)
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700 hover:bg-slate-50"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={subSaving}
                  className="px-5 py-2 bg-[#0B1F52] text-white rounded-lg font-semibold hover:bg-[#142f75] disabled:opacity-60"
                >
                  {subSaving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Soft Delete */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-sm w-full space-y-4 shadow-xl">
            <h4 className="text-base font-bold text-slate-900">রিসাইকেল বিনে পাঠাতে নিশ্চিত?</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              <strong>{deleteTarget.name}</strong> রিসাইকেল বিনে পাঠানো হবে। আগামী ৩০ দিনের মধ্যে যেকোনো সময় এটি
              পুনরুদ্ধার করা যাবে।
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmSoftDelete()}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'হচ্ছে...' : 'হ্যাঁ, পাঠান'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
