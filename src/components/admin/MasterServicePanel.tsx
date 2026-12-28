import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Edit3,
  Eye,
  FileText,
  Film,
  HelpCircle,
  Image as ImageIcon,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { optionalAuthFetch } from '../../lib/firebase.ts';
import {
  DEFAULT_INSTRUCTIONS,
  DEFAULT_INTERACTIONS,
  type MasterCategoryDTO,
  type MasterServiceDTO,
  type ServiceDownloadDocDTO,
  type ServiceFaqDTO,
  type ServiceInstructionsDTO,
  type ServiceInteractionsDTO,
} from './masterCatalogTypes.ts';
import { CatalogIconBadge } from './catalogIconRegistry.tsx';

type EditorTab = 'basic' | 'pricing' | 'media' | 'instructions' | 'faq' | 'interaction' | 'publish' | 'preview';

interface Props {
  onToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  initialCategoryId?: number;
  initialSubcategoryId?: number;
  onServicesChanged?: () => void;
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'খসড়া',
  pending_approval: 'যাচাই বাকি',
  published: 'প্রকাশিত',
  inactive: 'নিষ্ক্রিয়',
};

const INSTRUCTION_FIELDS: Array<[keyof ServiceInstructionsDTO, string]> = [
  ['whatIsIt', 'সার্ভিসটি কী?'],
  ['whyNeeded', 'কেন প্রয়োজন?'],
  ['whoCanUse', 'কারা ব্যবহার করতে পারবেন?'],
  ['howToApply', 'কীভাবে আবেদন করবেন?'],
  ['requiredInfo', 'কী কী তথ্য লাগবে?'],
  ['requiredDocuments', 'কী কী ডকুমেন্ট লাগবে?'],
  ['estimatedTime', 'কত সময় লাগবে?'],
  ['costInfo', 'কত টাকা লাগবে?'],
  ['afterApplication', 'আবেদন করার পরে কী হবে?'],
  ['completionProcess', 'কীভাবে সার্ভিস সম্পন্ন হবে?'],
  ['cancellationPolicy', 'বাতিল করার নিয়ম কী?'],
  ['refundPolicy', 'রিফান্ড নীতি কী?'],
];

const INTERACTION_TOGGLES: Array<[keyof ServiceInteractionsDTO, string]> = [
  ['chatNow', 'Chat Now (লাইভ চ্যাট)'],
  ['aiAssistant', 'AI Assistant (এআই সহায়তা)'],
  ['callNow', 'Call Now (কল করুন)'],
  ['whatsapp', 'WhatsApp যোগাযোগ'],
  ['applyNow', 'Apply Now (আবেদন করুন)'],
  ['bookNow', 'Book Now (বুকিং)'],
  ['requestQuotation', 'Request Quotation (কোটেশন)'],
  ['appointment', 'Appointment (অ্যাপয়েন্টমেন্ট)'],
  ['trackApplication', 'Track Application (আবেদন ট্র্যাক)'],
];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}

function emptyForm() {
  return {
    nameBn: '',
    nameEn: '',
    primaryCategoryId: 0,
    primarySubcategoryId: 0,
    extraCategoryIds: [] as number[],
    shortDescription: '',
    fullDescription: '',
    servicePurpose: '',
    customerBenefits: '',
    whoCanUse: '',
    howItWorks: '',
    providerInfo: '',
    providerPhone: '',
    providerWhatsapp: '',
    serviceLocation: '',
    serviceAvailability: '',
    searchKeywords: '',
    tagsText: '',
    minPrice: '',
    maxPrice: '',
    fixedPrice: '',
    serviceCharge: '0',
    platformCommission: '0',
    discountAmount: '0',
    promotionalPrice: '',
    isFreeService: false,
    isCustomQuotation: false,
    priceVisible: true,
    vatTaxInfo: '',
    additionalCharges: '',
    coverImageUrl: '',
    galleryImages: [] as string[],
    videoUploadUrl: '',
    youtubeVideoUrl: '',
    audioUploadUrl: '', // Bangla Audio Explanation
    audioExternalUrl: '', // English Audio Explanation (upload or URL)
    pdfInfoSheetUrl: '',
    downloadableDocs: [] as ServiceDownloadDocDTO[],
    instructionsJson: { ...DEFAULT_INSTRUCTIONS },
    interactionsJson: { ...DEFAULT_INTERACTIONS },
    status: 'draft' as 'draft' | 'pending_approval' | 'published' | 'inactive',
    isActive: true,
    isFeatured: false,
    displayOrder: 1,
    termsAndConditions: '',
    aiSyncEnabled: true,
    aiKnowledgeSummary: '',
  };
}

export function MasterServicePanel({
  onToast,
  initialCategoryId = 0,
  initialSubcategoryId = 0,
  onServicesChanged,
}: Props) {
  const [categories, setCategories] = useState<MasterCategoryDTO[]>([]);
  const [services, setServices] = useState<MasterServiceDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [filterCatId, setFilterCatId] = useState(initialCategoryId);
  const [filterSubId, setFilterSubId] = useState(initialSubcategoryId);
  const [filterStatus, setFilterStatus] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editorTab, setEditorTab] = useState<EditorTab>('basic');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingCode, setEditingCode] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState('');

  const [galleryUrlInput, setGalleryUrlInput] = useState('');
  const [docTitleInput, setDocTitleInput] = useState('');
  const [docUrlInput, setDocUrlInput] = useState('');

  // FAQs for currently edited service
  const [faqs, setFaqs] = useState<ServiceFaqDTO[]>([]);
  const [faqDraft, setFaqDraft] = useState({
    questionBn: '',
    questionEn: '',
    answerBn: '',
    answerEn: '',
    audioUrl: '',
    videoUrl: '',
    displayOrder: 1,
  });
  const [faqSaving, setFaqSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<MasterServiceDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setFilterCatId(initialCategoryId);
    setFilterSubId(initialSubcategoryId);
    setPage(1);
  }, [initialCategoryId, initialSubcategoryId]);

  const loadCategories = useCallback(async () => {
    try {
      const res = await optionalAuthFetch('/api/master-catalog/admin/categories');
      const data = await res.json();
      if (res.ok) setCategories(Array.isArray(data.categories) ? data.categories : []);
    } catch {
      // handled silently
    }
  }, []);

  const loadServices = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('page', String(page));
      qs.set('limit', '20');
      if (search.trim()) qs.set('search', search.trim());
      if (filterCatId > 0) qs.set('categoryId', String(filterCatId));
      if (filterSubId > 0) qs.set('subcategoryId', String(filterSubId));
      if (filterStatus) qs.set('status', filterStatus);

      const res = await optionalAuthFetch(`/api/master-catalog/admin/services?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সার্ভিস তালিকা লোড করা যায়নি।');
      setServices(Array.isArray(data.services) ? data.services : []);
      setTotal(Number(data.total || 0));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'লোড ব্যর্থ।', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, filterCatId, filterSubId, filterStatus, onToast]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filterSubOptions = useMemo(() => {
    if (!filterCatId) return [];
    return categoryMap.get(filterCatId)?.subcategories || [];
  }, [filterCatId, categoryMap]);

  const formSubOptions = useMemo(() => {
    if (!form.primaryCategoryId) return [];
    return categoryMap.get(form.primaryCategoryId)?.subcategories || [];
  }, [form.primaryCategoryId, categoryMap]);

  const openNewService = () => {
    setEditingId(null);
    setEditingCode('');
    setFaqs([]);
    setForm({
      ...emptyForm(),
      primaryCategoryId: filterCatId || categories[0]?.id || 0,
      primarySubcategoryId: filterSubId || 0,
      displayOrder: total + 1,
    });
    setEditorTab('basic');
    setModalOpen(true);
  };

  const openEditService = async (svc: MasterServiceDTO, tab: EditorTab = 'basic') => {
    setEditingId(svc.id);
    setEditingCode(svc.serviceCode);
    setEditorTab(tab);
    setModalOpen(true);
    try {
      const res = await optionalAuthFetch(`/api/master-catalog/admin/services/${svc.id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সার্ভিস তথ্য লোড করা যায়নি।');
      const s: MasterServiceDTO = data.service;
      const mappings: Array<{ categoryId: number; isPrimary: boolean }> = data.mappings || [];
      setForm({
        nameBn: s.nameBn,
        nameEn: s.nameEn || '',
        primaryCategoryId: s.primaryCategoryId || 0,
        primarySubcategoryId: s.primarySubcategoryId || 0,
        extraCategoryIds: mappings
          .filter((m) => !m.isPrimary && m.categoryId !== s.primaryCategoryId)
          .map((m) => m.categoryId),
        shortDescription: s.shortDescription || '',
        fullDescription: s.fullDescription || '',
        servicePurpose: s.servicePurpose || '',
        customerBenefits: s.customerBenefits || '',
        whoCanUse: s.whoCanUse || '',
        howItWorks: s.howItWorks || '',
        providerInfo: s.providerInfo || '',
        providerPhone: s.providerPhone || '',
        providerWhatsapp: s.providerWhatsapp || '',
        serviceLocation: s.serviceLocation || '',
        serviceAvailability: s.serviceAvailability || '',
        searchKeywords: s.searchKeywords || '',
        tagsText: (s.tags || []).join(', '),
        minPrice: s.minPrice ?? '',
        maxPrice: s.maxPrice ?? '',
        fixedPrice: s.fixedPrice ?? '',
        serviceCharge: s.serviceCharge ?? '0',
        platformCommission: s.platformCommission ?? '0',
        discountAmount: s.discountAmount ?? '0',
        promotionalPrice: s.promotionalPrice ?? '',
        isFreeService: Boolean(s.isFreeService),
        isCustomQuotation: Boolean(s.isCustomQuotation),
        priceVisible: s.priceVisible !== false,
        vatTaxInfo: s.vatTaxInfo || '',
        additionalCharges: s.additionalCharges || '',
        coverImageUrl: s.coverImageUrl || '',
        galleryImages: Array.isArray(s.galleryImages) ? s.galleryImages : [],
        videoUploadUrl: s.videoUploadUrl || '',
        youtubeVideoUrl: s.youtubeVideoUrl || '',
        audioUploadUrl: s.audioUploadUrl || '',
        audioExternalUrl: s.audioExternalUrl || '',
        pdfInfoSheetUrl: s.pdfInfoSheetUrl || '',
        downloadableDocs: Array.isArray(s.downloadableDocs) ? s.downloadableDocs : [],
        instructionsJson: { ...DEFAULT_INSTRUCTIONS, ...(s.instructionsJson || {}) },
        interactionsJson: { ...DEFAULT_INTERACTIONS, ...(s.interactionsJson || {}) },
        status: s.status || 'draft',
        isActive: s.isActive !== false,
        isFeatured: Boolean(s.isFeatured),
        displayOrder: s.displayOrder ?? 1,
        termsAndConditions: s.termsAndConditions || '',
        aiSyncEnabled: s.aiSyncEnabled !== false,
        aiKnowledgeSummary: s.aiKnowledgeSummary || '',
      });
      setFaqs(Array.isArray(data.faqs) ? data.faqs : []);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'লোড ব্যর্থ।', 'error');
    }
  };

  const uploadMedia = async (
    file: File | undefined,
    target: 'cover' | 'gallery' | 'video' | 'audio_bn' | 'audio_en' | 'pdf' | 'doc',
    maxMb: number,
  ) => {
    if (!file) return;
    if (file.size > maxMb * 1024 * 1024) {
      onToast(`ফাইলের সর্বোচ্চ সাইজ ${maxMb}MB।`, 'error');
      return;
    }
    if (target === 'gallery' && form.galleryImages.length >= 8) {
      onToast('সর্বোচ্চ ৮টি গ্যালারি ছবি যোগ করা যাবে।', 'error');
      return;
    }
    setUploading(target);
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await optionalAuthFetch('/api/master-catalog/admin/media/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, fileName: file.name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'আপলোড ব্যর্থ।');

      if (target === 'cover') setForm((p) => ({ ...p, coverImageUrl: data.url }));
      if (target === 'gallery') setForm((p) => ({ ...p, galleryImages: [...p.galleryImages, data.url].slice(0, 8) }));
      if (target === 'video') setForm((p) => ({ ...p, videoUploadUrl: data.url }));
      if (target === 'audio_bn') setForm((p) => ({ ...p, audioUploadUrl: data.url }));
      if (target === 'audio_en') setForm((p) => ({ ...p, audioExternalUrl: data.url }));
      if (target === 'pdf') setForm((p) => ({ ...p, pdfInfoSheetUrl: data.url }));
      if (target === 'doc') {
        setForm((p) => ({
          ...p,
          downloadableDocs: [
            ...p.downloadableDocs,
            { title: file.name, url: data.url, fileType: data.kind || 'pdf', sizeBytes: data.sizeBytes || 0 },
          ].slice(0, 10),
        }));
      }
      onToast('ফাইল সফলভাবে আপলোড হয়েছে।', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'আপলোড ব্যর্থ।', 'error');
    } finally {
      setUploading('');
    }
  };

  const handleSave = async (overrideStatus?: 'draft' | 'published' | 'inactive') => {
    if (!form.nameBn.trim()) {
      setEditorTab('basic');
      onToast('সার্ভিসের বাংলা নাম বাধ্যতামূলক।', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        status: overrideStatus ?? form.status,
        primaryCategoryId: form.primaryCategoryId || null,
        primarySubcategoryId: form.primarySubcategoryId || null,
        tags: form.tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        categoryMappings: form.extraCategoryIds.map((cId) => ({ categoryId: cId, subcategoryId: null })),
      };
      const url = editingId
        ? `/api/master-catalog/admin/services/${editingId}`
        : '/api/master-catalog/admin/services';
      const method = editingId ? 'PUT' : 'POST';
      const res = await optionalAuthFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'সার্ভিস সংরক্ষণ ব্যর্থ।');
      const saved: MasterServiceDTO = data.service;
      setEditingId(saved.id);
      setEditingCode(saved.serviceCode);
      setForm((p) => ({ ...p, status: saved.status }));
      onToast(
        overrideStatus === 'published'
          ? `সার্ভিস প্রকাশিত ও AI নলেজ বেসে সিঙ্ক হয়েছে (${saved.serviceCode})।`
          : `সার্ভিস সংরক্ষিত হয়েছে (${saved.serviceCode})।`,
        'success',
      );
      await Promise.all([loadServices(), loadCategories()]);
      onServicesChanged?.();
      if (overrideStatus === 'published') setModalOpen(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'সংরক্ষণ ব্যর্থ।', 'error');
    } finally {
      setSaving(false);
    }
  };

  const addFaq = async () => {
    if (!editingId) {
      onToast('FAQ যোগ করার আগে সার্ভিসটি একবার সংরক্ষণ করুন।', 'info');
      return;
    }
    if (!faqDraft.questionBn.trim() || !faqDraft.answerBn.trim()) {
      onToast('প্রশ্ন ও উত্তর (বাংলা) বাধ্যতামূলক।', 'error');
      return;
    }
    setFaqSaving(true);
    try {
      const res = await optionalAuthFetch(`/api/master-catalog/admin/services/${editingId}/faqs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...faqDraft, displayOrder: faqs.length + 1 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'FAQ যোগ করা যায়নি।');
      setFaqs((prev) => [...prev, data.faq]);
      setFaqDraft({ questionBn: '', questionEn: '', answerBn: '', answerEn: '', audioUrl: '', videoUrl: '', displayOrder: faqs.length + 2 });
      onToast('FAQ যোগ ও AI নলেজ বেসে আপডেট হয়েছে।', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'FAQ যোগ ব্যর্থ।', 'error');
    } finally {
      setFaqSaving(false);
    }
  };

  const removeFaq = async (faqId: number) => {
    try {
      const res = await optionalAuthFetch(`/api/master-catalog/admin/faqs/${faqId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('FAQ মোছা যায়নি।');
      setFaqs((prev) => prev.filter((f) => f.id !== faqId));
      onToast('FAQ মুছে ফেলা হয়েছে।', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'মোছা ব্যর্থ।', 'error');
    }
  };

  const confirmSoftDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await optionalAuthFetch(`/api/master-catalog/admin/services/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'মোছা ব্যর্থ।');
      onToast(`"${deleteTarget.nameBn}" রিসাইকেল বিনে পাঠানো হয়েছে।`, 'info');
      setDeleteTarget(null);
      await Promise.all([loadServices(), loadCategories()]);
      onServicesChanged?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'মোছা ব্যর্থ।', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const formatPrice = (s: MasterServiceDTO) => {
    if (s.isFreeService) return 'ফ্রি সেবা';
    if (s.isCustomQuotation) return 'কাস্টম কোটেশন';
    if (!s.priceVisible) return 'মূল্য গোপন';
    if (s.fixedPrice) return `৳${Number(s.fixedPrice).toLocaleString('en-US')}`;
    if (s.minPrice || s.maxPrice) {
      return `৳${Number(s.minPrice || 0).toLocaleString('en-US')} – ৳${Number(s.maxPrice || 0).toLocaleString('en-US')}`;
    }
    return 'আলোচনা সাপেক্ষে';
  };

  const totalPages = Math.max(1, Math.ceil(total / 20));
  const selectedPrimaryCat = categoryMap.get(form.primaryCategoryId);

  const EDITOR_TABS: Array<{ id: EditorTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'basic', label: 'মৌলিক তথ্য', icon: FileText },
    { id: 'pricing', label: 'মূল্য', icon: CheckCircle2 },
    { id: 'media', label: 'মিডিয়া', icon: ImageIcon },
    { id: 'instructions', label: 'নির্দেশনা (১২)', icon: FileText },
    { id: 'faq', label: `FAQ (${faqs.length})`, icon: HelpCircle },
    { id: 'interaction', label: 'যোগাযোগ', icon: MessageSquare },
    { id: 'publish', label: 'প্রকাশ ও AI', icon: Bot },
    { id: 'preview', label: 'প্রিভিউ', icon: Eye },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">সার্ভিস ও মিডিয়া ম্যানেজমেন্ট</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ৫০০+ থেকে হাজার হাজার সার্ভিস পরিচালনা, আলাদা ছবি/ভিডিও/বাংলা ও ইংরেজি অডিও, FAQ এবং AI নলেজ বেস সিঙ্ক।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadServices()}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> রিফ্রেশ
          </button>
          <button
            type="button"
            onClick={openNewService}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F52] rounded-lg hover:bg-[#142f75] flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> নতুন সার্ভিস
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="md:col-span-4 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="সার্ভিস নাম, SRV কোড বা কিওয়ার্ড..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1668E3]/25 focus:bg-white"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={filterCatId}
            onChange={(e) => {
              setFilterCatId(Number(e.target.value));
              setFilterSubId(0);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
          >
            <option value={0}>সব ক্যাটাগরি</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameBn} ({c.serviceCount ?? 0})
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-3">
          <select
            value={filterSubId}
            disabled={!filterCatId}
            onChange={(e) => {
              setFilterSubId(Number(e.target.value));
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-50"
          >
            <option value={0}>সব সাবক্যাটাগরি</option>
            {filterSubOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nameBn}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
          >
            <option value="">সব অবস্থা</option>
            <option value="published">প্রকাশিত</option>
            <option value="draft">খসড়া</option>
            <option value="pending_approval">যাচাই বাকি</option>
            <option value="inactive">নিষ্ক্রিয়</option>
          </select>
        </div>
      </div>

      {/* Services Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : services.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-700">এখনো কোনো সার্ভিস যোগ করা হয়নি</p>
            <p className="text-xs text-slate-500 mt-1">
              কোনো ভুয়া ডেমো ডেটা রাখা হয়নি। আপনার আসল সার্ভিস তৈরি করতে নিচের বাটনে ক্লিক করুন।
            </p>
            <button
              type="button"
              onClick={openNewService}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F52] rounded-lg hover:bg-[#142f75]"
            >
              নতুন সার্ভিস তৈরি করুন
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">সার্ভিস ও কোড</th>
                    <th className="px-4 py-3">ক্যাটাগরি</th>
                    <th className="px-4 py-3 text-right">মূল্য</th>
                    <th className="px-4 py-3">মিডিয়া ও AI</th>
                    <th className="px-4 py-3">অবস্থা</th>
                    <th className="px-4 py-3 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {services.map((s) => {
                    const cat = s.primaryCategoryId ? categoryMap.get(s.primaryCategoryId) : undefined;
                    const mediaCount =
                      (s.coverImageUrl ? 1 : 0) +
                      (s.galleryImages?.length || 0) +
                      (s.videoUploadUrl || s.youtubeVideoUrl ? 1 : 0) +
                      (s.audioUploadUrl || s.audioExternalUrl ? 1 : 0);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <CatalogIconBadge
                              iconKey={cat?.iconKey || 'Layers'}
                              imageUrl={s.coverImageUrl}
                              colorHex={cat?.colorHex || '#0F172A'}
                              alt={s.nameBn}
                            />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-900 text-[13px] truncate max-w-[260px]">
                                {s.nameBn}
                              </p>
                              <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                                {s.serviceCode} · FAQ: {s.faqCount ?? 0}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700">
                          {cat?.nameBn || 'অনির্ধারিত'}
                          {s.categoryMappings && s.categoryMappings.length > 1 && (
                            <span className="text-[11px] text-slate-400">
                              {' '}
                              (+{s.categoryMappings.length - 1})
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                          {formatPrice(s)}
                        </td>
                        <td className="px-4 py-3 text-[11px] text-slate-600">
                          {mediaCount} মিডিয়া · {s.aiSyncEnabled ? 'AI সিঙ্ক চালু' : 'AI বন্ধ'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-[11px] font-semibold ${
                              s.status === 'published' && s.isActive
                                ? 'text-emerald-700'
                                : s.status === 'draft'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {STATUS_LABEL[s.status] || s.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openEditService(s, 'media')}
                              className="px-2.5 py-1.5 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md whitespace-nowrap"
                            >
                              এডিট মিডিয়া
                            </button>
                            <button
                              type="button"
                              onClick={() => void openEditService(s, 'basic')}
                              className="p-1.5 text-slate-600 hover:text-[#1668E3] hover:bg-slate-100 rounded-md"
                              title="সম্পাদনা"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              title="রিসাইকেল বিনে পাঠান"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span className="tabular-nums">
                  মোট {total}টি সার্ভিস · পাতা {page} / {totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 border border-slate-200 rounded-md disabled:opacity-40"
                  >
                    আগে
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 border border-slate-200 rounded-md disabled:opacity-40"
                  >
                    পরে
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Full Service Editor & Media Manager Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  {editingId ? `সার্ভিস সম্পাদনা: ${form.nameBn || ''}` : 'নতুন সার্ভিস তৈরি'}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono">
                  {editingCode ? `Service ID: ${editingCode}` : 'সংরক্ষণ করলে অটোমেটিক ইউনিক Service ID তৈরি হবে'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Editor Tabs */}
            <div className="px-4 py-2 border-b border-slate-200 bg-slate-50 flex items-center gap-1 overflow-x-auto shrink-0">
              {EDITOR_TABS.map((t) => {
                const IconC = t.icon;
                const active = editorTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setEditorTab(t.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition ${
                      active
                        ? 'bg-[#0B1F52] text-white'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <IconC className="w-3.5 h-3.5" /> {t.label}
                  </button>
                );
              })}
            </div>

            {/* Editor Body */}
            <div className="flex-1 overflow-y-auto p-5 text-xs space-y-4">
              {/* TAB: BASIC */}
              {editorTab === 'basic' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সার্ভিসের নাম (বাংলা) *</span>
                      <input
                        value={form.nameBn}
                        onChange={(e) => setForm({ ...form, nameBn: e.target.value })}
                        placeholder="যেমন: জমি ক্রয় সহায়তা"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সার্ভিসের নাম (English)</span>
                      <input
                        value={form.nameEn}
                        onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
                        placeholder="Land Purchase Assistance"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">মূল ক্যাটাগরি</span>
                      <select
                        value={form.primaryCategoryId}
                        onChange={(e) =>
                          setForm({ ...form, primaryCategoryId: Number(e.target.value), primarySubcategoryId: 0 })
                        }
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
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">মূল সাবক্যাটাগরি</span>
                      <select
                        value={form.primarySubcategoryId}
                        disabled={!form.primaryCategoryId}
                        onChange={(e) => setForm({ ...form, primarySubcategoryId: Number(e.target.value) })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white disabled:opacity-50"
                      >
                        <option value={0}>নির্বাচন করুন (ঐচ্ছিক)</option>
                        {formSubOptions.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nameBn}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Multi-Category Mapping (No Duplicate Services!) */}
                  <div className="space-y-1.5">
                    <span className="font-semibold text-slate-700 block">
                      অতিরিক্ত ক্যাটাগরি ম্যাপিং (একই সার্ভিস ডুপ্লিকেট না করে অন্য ক্যাটাগরিতে দেখান)
                    </span>
                    <div className="flex flex-wrap gap-1.5 p-2.5 bg-slate-50 border border-slate-200 rounded-lg max-h-28 overflow-y-auto">
                      {categories
                        .filter((c) => c.id !== form.primaryCategoryId)
                        .map((c) => {
                          const checked = form.extraCategoryIds.includes(c.id);
                          return (
                            <label
                              key={c.id}
                              className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer flex items-center gap-1.5 ${
                                checked
                                  ? 'bg-[#0B1F52] text-white border-[#0B1F52]'
                                  : 'bg-white text-slate-700 border-slate-200'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setForm((p) => ({
                                    ...p,
                                    extraCategoryIds: e.target.checked
                                      ? [...p.extraCategoryIds, c.id]
                                      : p.extraCategoryIds.filter((id) => id !== c.id),
                                  }))
                                }
                                className="hidden"
                              />
                              {c.nameBn}
                            </label>
                          );
                        })}
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700">এক লাইনের সংক্ষিপ্ত পরিচিতি</span>
                    <input
                      value={form.shortDescription}
                      onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="font-semibold text-slate-700">সম্পূর্ণ বিবরণ</span>
                    <textarea
                      rows={4}
                      value={form.fullDescription}
                      onChange={(e) => setForm({ ...form, fullDescription: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সার্ভিসের উদ্দেশ্য</span>
                      <textarea
                        rows={2}
                        value={form.servicePurpose}
                        onChange={(e) => setForm({ ...form, servicePurpose: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">কাস্টমারের সুবিধা</span>
                      <textarea
                        rows={2}
                        value={form.customerBenefits}
                        onChange={(e) => setForm({ ...form, customerBenefits: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">কারা ব্যবহার করতে পারবেন</span>
                      <input
                        value={form.whoCanUse}
                        onChange={(e) => setForm({ ...form, whoCanUse: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">কীভাবে কাজ করে</span>
                      <input
                        value={form.howItWorks}
                        onChange={(e) => setForm({ ...form, howItWorks: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সেবাদাতার নাম/প্রতিষ্ঠান</span>
                      <input
                        value={form.providerInfo}
                        onChange={(e) => setForm({ ...form, providerInfo: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">কল নম্বর</span>
                      <input
                        value={form.providerPhone}
                        onChange={(e) => setForm({ ...form, providerPhone: e.target.value })}
                        placeholder="01XXXXXXXXX"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">WhatsApp নম্বর</span>
                      <input
                        value={form.providerWhatsapp}
                        onChange={(e) => setForm({ ...form, providerWhatsapp: e.target.value })}
                        placeholder="8801XXXXXXXXX"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সেবার এলাকা (Location)</span>
                      <input
                        value={form.serviceLocation}
                        onChange={(e) => setForm({ ...form, serviceLocation: e.target.value })}
                        placeholder="সারা বাংলাদেশ / ঢাকা"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সময়সূচি (Availability)</span>
                      <input
                        value={form.serviceAvailability}
                        onChange={(e) => setForm({ ...form, serviceAvailability: e.target.value })}
                        placeholder="সকাল ৯টা – রাত ৯টা"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">Search Keywords</span>
                      <input
                        value={form.searchKeywords}
                        onChange={(e) => setForm({ ...form, searchKeywords: e.target.value })}
                        placeholder="জমি, দলিল, যাচাই, land"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">Tags (কমা দিয়ে)</span>
                      <input
                        value={form.tagsText}
                        onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                        placeholder="verified, fast, consultation"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB: PRICING */}
              {editorTab === 'pricing' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সর্বনিম্ন মূল্য (৳)</span>
                      <input
                        type="number"
                        min={0}
                        value={form.minPrice}
                        onChange={(e) => setForm({ ...form, minPrice: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সর্বোচ্চ মূল্য (৳)</span>
                      <input
                        type="number"
                        min={0}
                        value={form.maxPrice}
                        onChange={(e) => setForm({ ...form, maxPrice: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">নির্ধারিত মূল্য (Fixed ৳)</span>
                      <input
                        type="number"
                        min={0}
                        value={form.fixedPrice}
                        onChange={(e) => setForm({ ...form, fixedPrice: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">সার্ভিস চার্জ (৳)</span>
                      <input
                        type="number"
                        min={0}
                        value={form.serviceCharge}
                        onChange={(e) => setForm({ ...form, serviceCharge: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">প্ল্যাটফর্ম কমিশন (%)</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={form.platformCommission}
                        onChange={(e) => setForm({ ...form, platformCommission: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">ছাড় (Discount ৳)</span>
                      <input
                        type="number"
                        min={0}
                        value={form.discountAmount}
                        onChange={(e) => setForm({ ...form, discountAmount: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">প্রমোশনাল মূল্য (৳)</span>
                      <input
                        type="number"
                        min={0}
                        value={form.promotionalPrice}
                        onChange={(e) => setForm({ ...form, promotionalPrice: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">VAT / Tax তথ্য</span>
                      <input
                        value={form.vatTaxInfo}
                        onChange={(e) => setForm({ ...form, vatTaxInfo: e.target.value })}
                        placeholder="ভ্যাট অন্তর্ভুক্ত / প্রযোজ্য নয়"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">অতিরিক্ত চার্জ</span>
                      <input
                        value={form.additionalCharges}
                        onChange={(e) => setForm({ ...form, additionalCharges: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-6 pt-2">
                    <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isFreeService}
                        onChange={(e) => setForm({ ...form, isFreeService: e.target.checked })}
                      />
                      ফ্রি সেবা (Free Service)
                    </label>
                    <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isCustomQuotation}
                        onChange={(e) => setForm({ ...form, isCustomQuotation: e.target.checked })}
                      />
                      কাস্টম কোটেশন
                    </label>
                    <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.priceVisible}
                        onChange={(e) => setForm({ ...form, priceVisible: e.target.checked })}
                      />
                      কাস্টমার সাইটে মূল্য দেখাও (ON/OFF)
                    </label>
                  </div>
                </div>
              )}

              {/* TAB: MEDIA MANAGER */}
              {editorTab === 'media' && (
                <div className="space-y-5">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-[11px] text-slate-600">
                    স্ট্যান্ডার্ড: মূল ছবি <strong>1200×800 px (3:2 WebP, ≤5MB)</strong> · গ্যালারি সর্বোচ্চ{' '}
                    <strong>৮টি ছবি</strong> · ভিডিও ও অডিও আপলোড (≤10MB) অথবা YouTube/External লিংক · PDF (≤8MB)।
                  </div>

                  {/* Cover Image */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    <div className="aspect-[3/2] rounded-lg border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
                      {form.coverImageUrl ? (
                        <img
                          src={form.coverImageUrl}
                          alt="Cover"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-center space-y-2 p-3">
                          <CatalogIconBadge
                            iconKey={selectedPrimaryCat?.iconKey || 'Layers'}
                            colorHex={selectedPrimaryCat?.colorHex || '#0F172A'}
                            size="lg"
                            alt="Default Icon"
                          />
                          <p className="text-[11px] text-slate-500">ছবি না থাকলে Default Icon দেখাবে</p>
                        </div>
                      )}
                    </div>
                    <div className="md:col-span-2 space-y-2">
                      <span className="font-semibold text-slate-700 block">প্রধান কভার ছবি (3:2)</span>
                      <div className="flex gap-2">
                        <input
                          value={form.coverImageUrl}
                          onChange={(e) => setForm({ ...form, coverImageUrl: e.target.value })}
                          placeholder="ছবির URL অথবা আপলোড করুন..."
                          className="flex-1 px-3 py-2 border border-slate-300 rounded-lg min-w-0"
                        />
                        <label className="px-3.5 py-2 bg-[#0B1F52] text-white rounded-lg cursor-pointer flex items-center gap-1.5 font-semibold shrink-0">
                          <Upload className="w-3.5 h-3.5" />
                          {uploading === 'cover' ? '...' : 'আপলোড'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => void uploadMedia(e.target.files?.[0], 'cover', 5)}
                          />
                        </label>
                      </div>
                      {form.coverImageUrl && (
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, coverImageUrl: '' })}
                          className="text-rose-600 text-[11px] font-semibold hover:underline"
                        >
                          কভার ছবি সরান
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Gallery Images (Max 8) */}
                  <div className="space-y-2 pt-3 border-t border-slate-200">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700">
                        গ্যালারি ছবি ({form.galleryImages.length} / 8)
                      </span>
                      <label className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer font-semibold flex items-center gap-1">
                        <Upload className="w-3.5 h-3.5" />
                        {uploading === 'gallery' ? 'আপলোড হচ্ছে...' : 'গ্যালারিতে আপলোড'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => void uploadMedia(e.target.files?.[0], 'gallery', 5)}
                        />
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <input
                        value={galleryUrlInput}
                        onChange={(e) => setGalleryUrlInput(e.target.value)}
                        placeholder="অথবা ছবির URL দিন..."
                        className="flex-1 px-3 py-2 border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!galleryUrlInput.trim() || form.galleryImages.length >= 8) return;
                          setForm((p) => ({
                            ...p,
                            galleryImages: [...p.galleryImages, galleryUrlInput.trim()].slice(0, 8),
                          }));
                          setGalleryUrlInput('');
                        }}
                        className="px-4 py-2 bg-slate-800 text-white rounded-lg font-semibold"
                      >
                        যোগ করুন
                      </button>
                    </div>
                    {form.galleryImages.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                        {form.galleryImages.map((u, idx) => (
                          <div key={`${u}-${idx}`} className="relative aspect-[3/2] rounded-lg border border-slate-200 overflow-hidden group">
                            <img src={u} alt={`Gallery ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() =>
                                setForm((p) => ({
                                  ...p,
                                  galleryImages: p.galleryImages.filter((_, i) => i !== idx),
                                }))
                              }
                              className="absolute top-1 right-1 p-1 bg-slate-900/75 text-white rounded-md hover:bg-rose-600"
                              title="মুছুন"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Video Section */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                    <div className="space-y-1.5">
                      <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                        <Film className="w-3.5 h-3.5" /> সার্ভিস ভিডিও আপলোড (MP4/WEBM, ≤10MB)
                      </span>
                      <div className="flex gap-2">
                        <input
                          value={form.videoUploadUrl}
                          onChange={(e) => setForm({ ...form, videoUploadUrl: e.target.value })}
                          placeholder="/uploads/catalog/..."
                          className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg min-w-0"
                        />
                        <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer shrink-0 font-semibold">
                          {uploading === 'video' ? '...' : 'আপলোড'}
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime"
                            className="hidden"
                            onChange={(e) => void uploadMedia(e.target.files?.[0], 'video', 10)}
                          />
                        </label>
                      </div>
                    </div>
                    <label className="space-y-1.5">
                      <span className="font-semibold text-slate-700 block">YouTube ভিডিও টিউটোরিয়াল URL</span>
                      <input
                        value={form.youtubeVideoUrl}
                        onChange={(e) => setForm({ ...form, youtubeVideoUrl: e.target.value })}
                        placeholder="https://youtube.com/watch?v=..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </label>
                  </div>

                  {/* Bilingual Audio Explanation */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                    <div className="space-y-1.5">
                      <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5" /> বাংলা অডিও ব্যাখ্যা (MP3/WAV/OGG, ≤10MB)
                      </span>
                      <div className="flex gap-2">
                        <input
                          value={form.audioUploadUrl}
                          onChange={(e) => setForm({ ...form, audioUploadUrl: e.target.value })}
                          placeholder="URL বা আপলোড করুন..."
                          className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg min-w-0"
                        />
                        <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer shrink-0 font-semibold">
                          {uploading === 'audio_bn' ? '...' : 'আপলোড'}
                          <input
                            type="file"
                            accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/mp4"
                            className="hidden"
                            onChange={(e) => void uploadMedia(e.target.files?.[0], 'audio_bn', 10)}
                          />
                        </label>
                      </div>
                      {form.audioUploadUrl && (
                        <audio controls src={form.audioUploadUrl} className="w-full h-8 mt-1" />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5" /> ইংরেজি অডিও ব্যাখ্যা (MP3/WAV/OGG, ≤10MB)
                      </span>
                      <div className="flex gap-2">
                        <input
                          value={form.audioExternalUrl}
                          onChange={(e) => setForm({ ...form, audioExternalUrl: e.target.value })}
                          placeholder="URL বা আপলোড করুন..."
                          className="flex-1 px-2.5 py-2 border border-slate-300 rounded-lg min-w-0"
                        />
                        <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer shrink-0 font-semibold">
                          {uploading === 'audio_en' ? '...' : 'আপলোড'}
                          <input
                            type="file"
                            accept="audio/mpeg,audio/wav,audio/ogg,audio/webm,audio/mp4"
                            className="hidden"
                            onChange={(e) => void uploadMedia(e.target.files?.[0], 'audio_en', 10)}
                          />
                        </label>
                      </div>
                      {form.audioExternalUrl && (
                        <audio controls src={form.audioExternalUrl} className="w-full h-8 mt-1" />
                      )}
                    </div>
                  </div>

                  {/* PDF Information Sheet & Downloadable Docs */}
                  <div className="space-y-3 pt-3 border-t border-slate-200">
                    <div className="space-y-1.5">
                      <span className="font-semibold text-slate-700 block">PDF তথ্যপত্র (Information Sheet, ≤8MB)</span>
                      <div className="flex gap-2">
                        <input
                          value={form.pdfInfoSheetUrl}
                          onChange={(e) => setForm({ ...form, pdfInfoSheetUrl: e.target.value })}
                          placeholder="PDF URL বা আপলোড করুন..."
                          className="flex-1 px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        <label className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer font-semibold shrink-0">
                          {uploading === 'pdf' ? '...' : 'PDF আপলোড'}
                          <input
                            type="file"
                            accept="application/pdf"
                            className="hidden"
                            onChange={(e) => void uploadMedia(e.target.files?.[0], 'pdf', 8)}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="font-semibold text-slate-700 block">অতিরিক্ত ডাউনলোডযোগ্য ডকুমেন্ট</span>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        <input
                          value={docTitleInput}
                          onChange={(e) => setDocTitleInput(e.target.value)}
                          placeholder="ডকুমেন্টের নাম"
                          className="sm:col-span-4 px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        <input
                          value={docUrlInput}
                          onChange={(e) => setDocUrlInput(e.target.value)}
                          placeholder="URL"
                          className="sm:col-span-5 px-3 py-2 border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!docUrlInput.trim()) return;
                            setForm((p) => ({
                              ...p,
                              downloadableDocs: [
                                ...p.downloadableDocs,
                                { title: docTitleInput.trim() || 'ডকুমেন্ট', url: docUrlInput.trim(), fileType: 'pdf' },
                              ].slice(0, 10),
                            }));
                            setDocTitleInput('');
                            setDocUrlInput('');
                          }}
                          className="sm:col-span-3 px-3 py-2 bg-slate-800 text-white rounded-lg font-semibold"
                        >
                          লিংক যোগ
                        </button>
                      </div>
                      {form.downloadableDocs.map((d, i) => (
                        <div key={`${d.url}-${i}`} className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                          <span className="truncate font-medium">{d.title}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                downloadableDocs: p.downloadableDocs.filter((_, idx) => idx !== i),
                              }))
                            }
                            className="text-rose-600 text-[11px] font-semibold"
                          >
                            মুছুন
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: INSTRUCTIONS */}
              {editorTab === 'instructions' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {INSTRUCTION_FIELDS.map(([key, label]) => (
                      <label key={key} className="space-y-1">
                        <span className="font-semibold text-slate-700">{label}</span>
                        <textarea
                          rows={2}
                          value={form.instructionsJson[key]}
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              instructionsJson: { ...p.instructionsJson, [key]: e.target.value },
                            }))
                          }
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                        />
                      </label>
                    ))}
                  </div>
                  <label className="block space-y-1 pt-2 border-t border-slate-200">
                    <span className="font-semibold text-slate-700">সার্ভিসের শর্তাবলি (Terms & Conditions)</span>
                    <textarea
                      rows={3}
                      value={form.termsAndConditions}
                      onChange={(e) => setForm({ ...form, termsAndConditions: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </label>
                </div>
              )}

              {/* TAB: FAQ */}
              {editorTab === 'faq' && (
                <div className="space-y-4">
                  {!editingId ? (
                    <div className="p-6 bg-slate-50 border border-dashed border-slate-300 rounded-lg text-center space-y-2">
                      <p className="font-semibold text-slate-700">FAQ যোগ করার আগে সার্ভিসটি একবার সংরক্ষণ করুন</p>
                      <button
                        type="button"
                        onClick={() => void handleSave()}
                        className="px-4 py-2 bg-[#0B1F52] text-white rounded-lg font-semibold"
                      >
                        এখনই সংরক্ষণ করুন
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                        <p className="font-bold text-slate-800">নতুন প্রশ্নোত্তর যোগ করুন (Unlimited)</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            value={faqDraft.questionBn}
                            onChange={(e) => setFaqDraft({ ...faqDraft, questionBn: e.target.value })}
                            placeholder="প্রশ্ন (বাংলা) *"
                            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                          <input
                            value={faqDraft.questionEn}
                            onChange={(e) => setFaqDraft({ ...faqDraft, questionEn: e.target.value })}
                            placeholder="Question (English)"
                            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                          <textarea
                            rows={2}
                            value={faqDraft.answerBn}
                            onChange={(e) => setFaqDraft({ ...faqDraft, answerBn: e.target.value })}
                            placeholder="উত্তর (বাংলা) *"
                            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                          <textarea
                            rows={2}
                            value={faqDraft.answerEn}
                            onChange={(e) => setFaqDraft({ ...faqDraft, answerEn: e.target.value })}
                            placeholder="Answer (English)"
                            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                          <input
                            value={faqDraft.audioUrl}
                            onChange={(e) => setFaqDraft({ ...faqDraft, audioUrl: e.target.value })}
                            placeholder="অডিও উত্তরের URL (ঐচ্ছিক)"
                            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                          <input
                            value={faqDraft.videoUrl}
                            onChange={(e) => setFaqDraft({ ...faqDraft, videoUrl: e.target.value })}
                            placeholder="ভিডিও ব্যাখ্যার URL (ঐচ্ছিক)"
                            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={faqSaving}
                          onClick={() => void addFaq()}
                          className="px-4 py-2 bg-[#0B1F52] text-white rounded-lg font-semibold disabled:opacity-60"
                        >
                          {faqSaving ? 'যোগ হচ্ছে...' : 'FAQ যোগ করুন'}
                        </button>
                      </div>

                      <div className="space-y-2">
                        {faqs.length === 0 ? (
                          <p className="text-slate-500 text-center py-4">এখনো কোনো FAQ যোগ করা হয়নি।</p>
                        ) : (
                          faqs.map((f, idx) => (
                            <div
                              key={f.id}
                              className="p-3.5 bg-white border border-slate-200 rounded-lg flex items-start justify-between gap-3"
                            >
                              <div className="space-y-1 min-w-0">
                                <p className="font-bold text-slate-900">
                                  {idx + 1}. {f.questionBn}
                                </p>
                                <p className="text-slate-600">{f.answerBn}</p>
                                {(f.audioUrl || f.videoUrl) && (
                                  <p className="text-[11px] text-[#1668E3]">
                                    {f.audioUrl ? 'অডিও যুক্ত' : ''}{' '}
                                    {f.audioUrl && f.videoUrl ? '· ' : ''}
                                    {f.videoUrl ? 'ভিডিও যুক্ত' : ''}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => void removeFaq(f.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 shrink-0"
                                title="মুছুন"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB: INTERACTION TOGGLES */}
              {editorTab === 'interaction' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {INTERACTION_TOGGLES.map(([key, label]) => (
                    <label
                      key={key}
                      className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 cursor-pointer ${
                        form.interactionsJson[key]
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <span className="font-semibold text-slate-800">{label}</span>
                      <input
                        type="checkbox"
                        checked={form.interactionsJson[key]}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            interactionsJson: { ...p.interactionsJson, [key]: e.target.checked },
                          }))
                        }
                      />
                    </label>
                  ))}
                </div>
              )}

              {/* TAB: PUBLISH & AI */}
              {editorTab === 'publish' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">প্রকাশনা অবস্থা</span>
                      <select
                        value={form.status}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            status: e.target.value as 'draft' | 'pending_approval' | 'published' | 'inactive',
                          })
                        }
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="draft">খসড়া (Draft — কাস্টমার দেখবে না)</option>
                        <option value="pending_approval">যাচাই বাকি (Pending Approval)</option>
                        <option value="published">প্রকাশিত (Published — লাইভ)</option>
                        <option value="inactive">নিষ্ক্রিয় (Inactive — নতুনদের কাছে বন্ধ)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="font-semibold text-slate-700">ক্রম (Display Order)</span>
                      <input
                        type="number"
                        min={0}
                        value={form.displayOrder}
                        onChange={(e) => setForm({ ...form, displayOrder: Number(e.target.value) || 0 })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </label>
                    <div className="flex flex-col justify-end gap-2 pb-1">
                      <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.isActive}
                          onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                        />
                        সক্রিয় (Active)
                      </label>
                      <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.isFeatured}
                          onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                        />
                        Featured সার্ভিস
                      </label>
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                    <label className="flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.aiSyncEnabled}
                        onChange={(e) => setForm({ ...form, aiSyncEnabled: e.target.checked })}
                      />
                      AI Assistant Knowledge Base-এ স্বয়ংক্রিয় সিঙ্ক চালু রাখুন
                    </label>
                    <p className="text-[11px] text-slate-600">
                      প্রকাশিত হলে এই সার্ভিসের নাম, মূল্য, শর্তাবলি, নির্দেশনা এবং FAQ স্বয়ংক্রিয়ভাবে AI নলেজ বেসে আপডেট হবে। খসড়া বা নিষ্ক্রিয় সার্ভিস AI থেকে বন্ধ থাকবে।
                    </p>
                    <label className="block space-y-1">
                      <span className="font-semibold text-slate-700">AI-এর জন্য অতিরিক্ত সংক্ষিপ্ত নির্দেশনা (ঐচ্ছিক)</span>
                      <textarea
                        rows={3}
                        value={form.aiKnowledgeSummary}
                        onChange={(e) => setForm({ ...form, aiKnowledgeSummary: e.target.value })}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* TAB: PREVIEW */}
              {editorTab === 'preview' && (
                <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <div className="aspect-[3/2] bg-slate-100 flex items-center justify-center overflow-hidden">
                    {form.coverImageUrl ? (
                      <img src={form.coverImageUrl} alt="Preview" className="w-full h-full object-cover" />
                    ) : (
                      <CatalogIconBadge
                        iconKey={selectedPrimaryCat?.iconKey || 'Layers'}
                        colorHex={selectedPrimaryCat?.colorHex || '#0F172A'}
                        size="lg"
                        alt="Fallback"
                      />
                    )}
                  </div>
                  <div className="p-4 space-y-2">
                    <p className="text-[11px] text-slate-500">
                      {selectedPrimaryCat?.nameBn || 'ক্যাটাগরি'} · {STATUS_LABEL[form.status]}
                    </p>
                    <h4 className="text-base font-bold text-slate-900">{form.nameBn || 'সার্ভিসের নাম'}</h4>
                    <p className="text-xs text-slate-600">
                      {form.shortDescription || 'এক লাইনের সংক্ষিপ্ত পরিচিতি এখানে দেখাবে।'}
                    </p>
                    <p className="text-sm font-bold text-[#0B1F52] font-mono tabular-nums pt-1">
                      {form.isFreeService
                        ? 'ফ্রি সেবা'
                        : form.isCustomQuotation
                          ? 'কাস্টম কোটেশন'
                          : form.fixedPrice
                            ? `৳${form.fixedPrice}`
                            : form.minPrice || form.maxPrice
                              ? `৳${form.minPrice || 0} – ৳${form.maxPrice || 0}`
                              : 'আলোচনা সাপেক্ষে'}
                    </p>
                    <div className="pt-2 flex flex-wrap gap-1.5 text-[11px]">
                      {form.interactionsJson.chatNow && <span className="px-2.5 py-1 bg-slate-100 rounded-md">চ্যাট</span>}
                      {form.interactionsJson.callNow && <span className="px-2.5 py-1 bg-slate-100 rounded-md">কল</span>}
                      {form.interactionsJson.applyNow && (
                        <span className="px-2.5 py-1 bg-[#0B1F52] text-white rounded-md">আবেদন করুন</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg text-slate-700 hover:bg-slate-100"
              >
                বন্ধ করুন
              </button>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('draft')}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 bg-white rounded-lg text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                >
                  খসড়া সংরক্ষণ
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="px-4 py-2 text-xs font-semibold bg-slate-800 text-white rounded-lg hover:bg-slate-900 disabled:opacity-60"
                >
                  {saving ? 'সংরক্ষণ হচ্ছে...' : 'সংরক্ষণ করুন'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave('published')}
                  className="px-4 py-2 text-xs font-semibold bg-[#0B1F52] text-white rounded-lg hover:bg-[#142f75] disabled:opacity-60"
                >
                  প্রকাশ করুন (Live)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Soft Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-sm w-full space-y-4 shadow-xl">
            <h4 className="text-base font-bold text-slate-900">সার্ভিসটি রিসাইকেল বিনে পাঠাবেন?</h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              <strong>{deleteTarget.nameBn}</strong> ({deleteTarget.serviceCode}) নিষ্ক্রিয় করে রিসাইকেল বিনে পাঠানো হবে। ৩০ দিনের মধ্যে পুনরুদ্ধার করা যাবে।
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700"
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
