import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  MessageCircle,
  PhoneCall,
  ShoppingBag,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ProductDTO } from '../data/services.ts';
import { ProductVisual } from './ProductVisual.tsx';

export function ProductDetailModal({
  product,
  onClose,
  onOrderProduct,
  onLiveChat,
}: {
  product: ProductDTO;
  onClose: () => void;
  onOrderProduct: (product: ProductDTO) => void;
  onLiveChat: (message: string) => void;
}) {
  const images = Array.isArray(product.imageUrls)
    ? product.imageUrls.filter((u) => typeof u === 'string' && u.trim().length > 0)
    : [];
  const [imgIdx, setImgIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [panOrigin, setPanOrigin] = useState('50% 50%');
  const [fullscreen, setFullscreen] = useState(false);

  const activeImg = images[imgIdx] || '';
  const contactPhone = product.contactPhone || '01719397864';
  const whatsappClean = contactPhone.replace(/\D/g, '');
  const waNumber = whatsappClean.startsWith('88') ? whatsappClean : `88${whatsappClean}`;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!zoomed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setPanOrigin(`${x.toFixed(1)}% ${y.toFixed(1)}%`);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-2"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Left: Gallery + Interactive Zoom + Fullscreen */}
          <div className="p-4 sm:p-5 bg-slate-50 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <div
                onMouseMove={handleMouseMove}
                onClick={() => activeImg && setZoomed((z) => !z)}
                className={`relative aspect-[4/3] rounded-2xl bg-white border border-slate-200 overflow-hidden flex items-center justify-center ${
                  activeImg ? (zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in') : ''
                }`}
              >
                {activeImg ? (
                  <img
                    src={activeImg}
                    alt={product.name}
                    style={{ transformOrigin: panOrigin }}
                    className={`w-full h-full object-contain transition-transform duration-200 ${
                      zoomed ? 'scale-175' : 'scale-100'
                    }`}
                  />
                ) : (
                  <ProductVisual
                    name={product.name}
                    accentTone={product.accentTone}
                    giftNote={product.giftNote}
                    discountPercent={product.discountPercent}
                    className="w-full h-full"
                  />
                )}

                {activeImg && (
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setZoomed((z) => !z);
                      }}
                      className="p-2 rounded-xl bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-xs"
                      title={zoomed ? 'Zoom Out' : 'Zoom In'}
                    >
                      {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setFullscreen(true);
                      }}
                      className="p-2 rounded-xl bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-xs"
                      title="Fullscreen View"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setImgIdx((i) => (i - 1 + images.length) % images.length);
                      }}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-800 flex items-center justify-center shadow-sm"
                      aria-label="পূর্বের ছবি"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setImgIdx((i) => (i + 1) % images.length);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-800 flex items-center justify-center shadow-sm"
                      aria-label="পরের ছবি"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>

              {images.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {images.map((u, idx) => (
                    <button
                      key={`${u}-${idx}`}
                      type="button"
                      onClick={() => {
                        setImgIdx(idx);
                        setZoomed(false);
                      }}
                      className={`w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 bg-white ${
                        imgIdx === idx ? 'border-[#8E1B31]' : 'border-slate-200'
                      }`}
                    >
                      <img src={u} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {activeImg && (
              <p className="text-[11px] text-slate-500 text-center">
                ছবিতে ক্লিক করে জুম করুন বা ডান পাশের আইকন দিয়ে ফুল-স্ক্রিন দেখুন
              </p>
            )}
          </div>

          {/* Right: Info & Order CTAs */}
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                    {product.category} {product.formType ? `• ${product.formType}` : ''}
                  </span>
                  <h3 className="text-xl font-bold text-slate-900 mt-1.5 leading-snug">{product.name}</h3>
                  {product.vendorName && (
                    <p className="text-xs text-slate-500 mt-0.5">ভেন্ডর: {product.vendorName}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 shrink-0"
                  aria-label="বন্ধ করুন"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-baseline gap-2.5 pt-1">
                <span className="text-2xl font-extrabold font-mono text-[#8E1B31]">
                  ৳{product.price.toLocaleString('en-US')}
                </span>
                {product.oldPrice > product.price && (
                  <span className="text-sm font-mono text-slate-400 line-through">
                    ৳{product.oldPrice.toLocaleString('en-US')}
                  </span>
                )}
                {product.discountPercent > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                    {product.discountPercent}% ছাড়
                  </span>
                )}
              </div>

              {product.giftNote && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-semibold text-amber-900">
                  গিফট / অফার: {product.giftNote}
                </div>
              )}

              <div className="space-y-2 text-xs sm:text-sm text-slate-700 leading-relaxed pt-1">
                <p>{product.details || product.shortDesc}</p>
                {(product.formulaBn || product.formulaEn) && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <p className="font-bold text-slate-900 text-xs mb-1">মূল উপাদান ও ফর্মুলা</p>
                    <p className="text-xs text-slate-600">{product.formulaBn || product.formulaEn}</p>
                  </div>
                )}
                {(product.dosagePrimary || product.dosageEn) && (
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
                    <p className="font-bold text-emerald-900 text-xs mb-1">ব্যবহারবিধি / ডোজ</p>
                    <p className="text-xs text-emerald-800">{product.dosagePrimary || product.dosageEn}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOrderProduct(product);
                }}
                className="w-full py-3 rounded-xl bg-[#8E1B31] hover:bg-[#6E1224] text-white text-sm font-bold flex items-center justify-center gap-2 transition"
              >
                <ShoppingBag className="w-4 h-4" /> এখনই অর্ডার করুন (COD / MFS)
              </button>
              <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLiveChat(`"${product.name}" (৳${product.price}) সম্পর্কে বিস্তারিত জানতে চাই।`);
                  }}
                  className="py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center justify-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> লাইভ চ্যাট
                </button>
                <a
                  href={`https://wa.me/${waNumber}?text=${encodeURIComponent(`হ্যালো, আমি "${product.name}" অর্ডার করতে চাই।`)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center gap-1"
                >
                  WhatsApp
                </a>
                <a
                  href={`tel:${contactPhone}`}
                  className="py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center justify-center gap-1"
                >
                  <PhoneCall className="w-3.5 h-3.5" /> কল
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {fullscreen && activeImg && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/95 flex items-center justify-center p-4"
          onClick={() => setFullscreen(false)}
        >
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white"
            aria-label="বন্ধ করুন"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={activeImg}
            alt={product.name}
            className="max-w-full max-h-[90vh] object-contain rounded-xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
