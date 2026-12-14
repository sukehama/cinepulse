import React, { useRef, useState, useEffect, useCallback } from 'react';
import { X, Download, Check, Link2, RectangleHorizontal, RectangleVertical, Loader2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaItem } from '../types';
import { fetchMediaDetailsClient } from '../lib/tmdbClient';
import { drawPlayPulseLogoCanvas } from './PlayPulseLogo';

type CardRatio = '16:9' | '4:5';
type CanvasDrawableImage = ImageBitmap | HTMLImageElement;

function isCorsLoadableUrl(url?: string): url is string {
  return Boolean(url && (url.startsWith('https://') || url.startsWith('data:')));
}

async function preloadCanvasBitmap(url: string): Promise<CanvasDrawableImage> {
  if (!isCorsLoadableUrl(url)) throw new Error('invalid_image_url');
  let res: Response | null = null;
  try {
    const direct = await fetch(url, { mode: 'cors' });
    if (direct.ok) res = direct;
  } catch {
    // Fall through to proxy
  }
  if (!res && url.startsWith('https://')) {
    const proxied = await fetch(`/api/image-proxy?url=${encodeURIComponent(url)}`);
    if (proxied.ok) res = proxied;
  }
  if (!res) throw new Error('image_fetch_failed');
  const blob = await res.blob();

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      if (bitmap.width > 0 && bitmap.height > 0) return bitmap;
    } catch {
      // Fallback to ObjectURL Image decoding
    }
  }

  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('image_decode_failed'));
    };
    img.src = objectUrl;
  });
}

async function loadMediaPosterForCanvas(
  item: MediaItem,
  resolvedPosterUrl?: string
): Promise<{ poster: CanvasDrawableImage | null; backdropUrl?: string }> {
  const candidates: string[] = [];
  const primaryUrl = resolvedPosterUrl || item.posterUrl;
  if (isCorsLoadableUrl(primaryUrl)) candidates.push(primaryUrl);

  for (const src of candidates) {
    try {
      const bmp = await preloadCanvasBitmap(src);
      return { poster: bmp, backdropUrl: item.backdropUrl };
    } catch {
      // Direct URL failed CORS (e.g., metahub.space); resolve TMDB URL client-side next
    }
  }

  if (item.tmdbId > 0 || item.imdbId || item.title) {
    try {
      const details = await fetchMediaDetailsClient(
        item.id,
        item.mediaType,
        item.tmdbId,
        item.imdbId,
        item.title
      );
      if (details) {
        const tmdbCandidates = [details.posterUrl, details.backdropUrl].filter(isCorsLoadableUrl);
        for (const src of tmdbCandidates) {
          if (candidates.includes(src)) continue;
          try {
            const bmp = await preloadCanvasBitmap(src);
            return {
              poster: bmp,
              backdropUrl: details.backdropUrl || details.posterUrl,
            };
          } catch {
            // Try next TMDB asset
          }
        }
      }
    } catch {
      // Fallback cleanly to vector poster card
    }
  }

  if (isCorsLoadableUrl(item.backdropUrl) && !candidates.includes(item.backdropUrl)) {
    try {
      const bmp = await preloadCanvasBitmap(item.backdropUrl);
      return { poster: bmp, backdropUrl: item.backdropUrl };
    } catch {
      // Ignore
    }
  }

  return { poster: null };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: CanvasDrawableImage,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const sw = 'naturalWidth' in img && img.naturalWidth ? img.naturalWidth : img.width;
  const sh = 'naturalHeight' in img && img.naturalHeight ? img.naturalHeight : img.height;
  if (!sw || !sh) return;

  const targetRatio = dw / dh;
  const imgRatio = sw / sh;
  let sx = 0;
  let sy = 0;
  let sWidth = sw;
  let sHeight = sh;

  if (imgRatio > targetRatio) {
    sWidth = sh * targetRatio;
    sx = (sw - sWidth) / 2;
  } else {
    sHeight = sw / targetRatio;
    sy = (sh - sHeight) / 2;
  }

  ctx.drawImage(img, sx, sy, sWidth, sHeight, dx, dy, dw, dh);
}

export const ProfileShowcaseModal: React.FC = () => {
  const { isShowcaseModalOpen, setShowcaseModalOpen, currentUser, getMediaById, resolvePosterUrl } = useApp();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [aspectRatio, setAspectRatio] = useState<CardRatio>('16:9');
  const [isGenerating, setIsGenerating] = useState(false);
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const favoriteFour = (currentUser.favoriteFourIds || [])
    .slice(0, 4)
    .map((id) => getMediaById(id))
    .filter((item): item is MediaItem => Boolean(item));

  const drawSinglePosterSlot = (
    ctx: CanvasRenderingContext2D,
    item: MediaItem | undefined,
    posterImg: CanvasDrawableImage | null,
    slotIndex: number,
    x: number,
    y: number,
    w: number,
    h: number
  ) => {
    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, 16);
    ctx.clip();

    if (item && posterImg) {
      drawCoverImage(ctx, posterImg, x, y, w, h);
    } else if (item) {
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, '#18181b');
      grad.addColorStop(1, '#09090b');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      ctx.fillStyle = 'rgba(245, 197, 24, 0.14)';
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h * 0.4, w * 0.28, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F5C518';
      ctx.font = '900 22px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(item.title.slice(0, 18), x + w / 2, y + h * 0.48, w - 32);
      ctx.font = '600 15px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillText(String(item.releaseYear), x + w / 2, y + h * 0.56);
      ctx.textAlign = 'left';
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
      ctx.fillRect(x, y, w, h);
      ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.textAlign = 'center';
      ctx.fillText(`Slot #${slotIndex + 1}`, x + w / 2, y + h / 2);
      ctx.textAlign = 'left';
    }

    const pg = ctx.createLinearGradient(x, y + h * 0.65, x, y + h);
    pg.addColorStop(0, 'rgba(0,0,0,0)');
    pg.addColorStop(1, 'rgba(0,0,0,0.65)');
    ctx.fillStyle = pg;
    ctx.fillRect(x, y + h * 0.65, w, h * 0.35);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    drawRoundedRectPath(ctx, x + 12, y + 12, 42, 28, 8);
    ctx.fill();
    ctx.font = '900 14px "JetBrains Mono", monospace';
    ctx.fillStyle = '#F5C518';
    ctx.fillText(`#${slotIndex + 1}`, x + 22, y + 31);

    ctx.restore();

    ctx.strokeStyle = item ? 'rgba(245, 197, 24, 0.45)' : 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, x, y, w, h, 16);
    ctx.stroke();

    if (item) {
      ctx.font = '800 17px "Outfit", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      const titleText = item.title.length > 24 ? `${item.title.slice(0, 23)}…` : item.title;
      ctx.fillText(titleText, x + 2, y + h + 24, w - 4);

      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillStyle = '#9BA1A6';
      const metaLeft = `${item.releaseYear}${item.imdbRating ? ` · IMDb ${item.imdbRating.toFixed(1)}` : ''}`;
      ctx.fillText(metaLeft, x + 2, y + h + 44, w - 4);

      if (item.rottenTomatoes) {
        const leftWidth = ctx.measureText(metaLeft).width;
        const dotX = x + 2 + leftWidth + 6;
        if (dotX + 54 < x + w) {
          ctx.fillText('·', dotX, y + h + 44);
          // Vector tomato icon
          const tx = dotX + 16;
          const ty = y + h + 40;
          ctx.fillStyle = item.rottenTomatoes >= 60 ? '#FA320A' : '#65A30D';
          ctx.beginPath();
          ctx.arc(tx, ty, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#16A34A';
          ctx.fillRect(tx - 2.5, ty - 6.5, 5, 2.5);
          ctx.fillStyle = '#E5E7EB';
          ctx.fillText(`${item.rottenTomatoes}%`, tx + 8, y + h + 44);
        }
      }
    }
  };

  const drawCard = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsGenerating(true);

    const isPortrait = aspectRatio === '4:5';
    const W = isPortrait ? 1080 : 1600;
    const H = isPortrait ? 1350 : 900;
    canvas.width = W;
    canvas.height = H;

    const [avImg, posterResults] = await Promise.all([
      isCorsLoadableUrl(currentUser.avatarUrl)
        ? preloadCanvasBitmap(currentUser.avatarUrl).catch(() => null)
        : Promise.resolve(null),
      Promise.all(
        [0, 1, 2, 3].map((idx) => {
          const item = favoriteFour[idx];
          if (!item) {
            return Promise.resolve<{ poster: CanvasDrawableImage | null; backdropUrl?: string }>({
              poster: null,
            });
          }
          const resolvedUrl = resolvePosterUrl(item.id, item.posterUrl, item);
          return loadMediaPosterForCanvas(item, resolvedUrl);
        })
      ),
    ]);

    const loadedPosters = posterResults.map((r) => r.poster);
    const backdropCandidates = [
      posterResults[0]?.backdropUrl,
      favoriteFour[0]?.backdropUrl,
      favoriteFour[0]?.posterUrl,
      currentUser.bannerUrl,
    ].filter(isCorsLoadableUrl);

    let bgImg: CanvasDrawableImage | null = null;
    for (const bgSrc of backdropCandidates) {
      try {
        bgImg = await preloadCanvasBitmap(bgSrc);
        break;
      } catch {
        // Try next CORS-compatible backdrop source
      }
    }
    if (!bgImg && loadedPosters[0]) {
      bgImg = loadedPosters[0];
    }

    const themeFrom = currentUser.themeGradient?.from || '#172554';
    const themeVia = currentUser.themeGradient?.via || themeFrom;
    const themeTo = currentUser.themeGradient?.to || '#000000';

    // 1. Base black & Atmosphere Gradient fill
    ctx.fillStyle = '#050507';
    ctx.fillRect(0, 0, W, H);

    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, themeFrom);
    bgGrad.addColorStop(0.5, themeVia);
    bgGrad.addColorStop(1, themeTo);
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;

    // 2. Blurred Atmospheric Backdrop Image
    if (bgImg) {
      ctx.save();
      ctx.filter = 'blur(38px) saturate(1.25)';
      ctx.globalAlpha = 0.34;
      drawCoverImage(ctx, bgImg, -40, -40, W + 80, H + 80);
      ctx.restore();
    }

    // Smooth dark contrast scrim
    const scrimGrad = ctx.createLinearGradient(0, 0, 0, H);
    scrimGrad.addColorStop(0, 'rgba(5, 5, 8, 0.55)');
    scrimGrad.addColorStop(0.45, 'rgba(5, 5, 8, 0.78)');
    scrimGrad.addColorStop(1, 'rgba(0, 0, 0, 0.94)');
    ctx.fillStyle = scrimGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle radial Theater Gold glow
    const goldGlow = ctx.createRadialGradient(W * 0.82, H * 0.14, 20, W * 0.82, H * 0.14, W * 0.45);
    goldGlow.addColorStop(0, 'rgba(245, 197, 24, 0.16)');
    goldGlow.addColorStop(1, 'rgba(245, 197, 24, 0)');
    ctx.fillStyle = goldGlow;
    ctx.fillRect(0, 0, W, H);

    // Outer Hairline Frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, 24, 24, W - 48, H - 48, 28);
    ctx.stroke();

    const padX = isPortrait ? 64 : 80;

    // 3. Top Header: Play-Pulse Vector Logo + Pulse Brand + Theme Tag
    drawPlayPulseLogoCanvas(ctx, padX, isPortrait ? 50 : 48, 38, 32, '#09090B');
    ctx.font = '900 24px "Outfit", sans-serif';
    ctx.fillStyle = '#FACC15';
    ctx.fillText('PULSE', padX + 46, isPortrait ? 76 : 74);

    ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.textAlign = 'right';
    ctx.fillText(`${currentUser.themeGradient?.name || 'Cinema Edition'}`, W - padX, isPortrait ? 76 : 74);
    ctx.textAlign = 'left';

    // 4. User Avatar, Name & Bio
    const headerY = isPortrait ? 108 : 104;
    const avatarSize = isPortrait ? 92 : 88;

    ctx.save();
    drawRoundedRectPath(ctx, padX, headerY, avatarSize, avatarSize, 20);
    ctx.clip();
    ctx.fillStyle = '#18181b';
    ctx.fillRect(padX, headerY, avatarSize, avatarSize);

    if (avImg) {
      drawCoverImage(ctx, avImg, padX, headerY, avatarSize, avatarSize);
    } else {
      ctx.fillStyle = '#F5C518';
      ctx.font = '900 38px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        (currentUser.name || 'C').charAt(0).toUpperCase(),
        padX + avatarSize / 2,
        headerY + avatarSize * 0.65
      );
      ctx.textAlign = 'left';
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(245, 197, 24, 0.7)';
    ctx.lineWidth = 2.5;
    drawRoundedRectPath(ctx, padX, headerY, avatarSize, avatarSize, 20);
    ctx.stroke();

    const textStartX = padX + avatarSize + 24;
    ctx.font = `900 ${isPortrait ? 40 : 38}px "Outfit", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(currentUser.name || 'Film Explorer', textStartX, headerY + 38);

    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillStyle = '#F5C518';
    ctx.fillText(currentUser.handle || '@cinephile', textStartX, headerY + 66);

    if (currentUser.bio) {
      ctx.font = '400 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      const maxBioChars = isPortrait ? 52 : 86;
      const clippedBio =
        currentUser.bio.length > maxBioChars
          ? `${currentUser.bio.slice(0, maxBioChars)}…`
          : currentUser.bio;
      ctx.fillText(clippedBio, textStartX, headerY + 92);
    }

    // 5. Crisp 4-Column Stat Strip
    const statsY = isPortrait ? 228 : 216;
    const statsGap = 16;
    const statsTotalW = W - padX * 2;
    const statW = (statsTotalW - statsGap * 3) / 4;
    const statH = 82;

    const stats = [
      { label: 'FILMS LOGGED', val: `${currentUser.stats.totalFilms}` },
      { label: 'TV SERIES', val: `${currentUser.stats.totalShows}` },
      { label: 'HOURS WATCHED', val: `${currentUser.stats.totalHours}h` },
      {
        label: 'AVG RATING',
        val: currentUser.stats.averageRating ? `★ ${currentUser.stats.averageRating.toFixed(1)}` : '—',
      },
    ];

    stats.forEach((st, idx) => {
      const sx = padX + idx * (statW + statsGap);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, sx, statsY, statW, statH, 16);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillStyle = '#9BA1A6';
      ctx.fillText(st.label, sx + 18, statsY + 30);

      ctx.font = '900 28px "Outfit", sans-serif';
      ctx.fillStyle = idx === 3 ? '#F5C518' : '#FFFFFF';
      ctx.fillText(st.val, sx + 18, statsY + 64);
    });

    // 6. Signature Four Section Label
    const sectionY = isPortrait ? 348 : 334;
    ctx.font = '800 17px "Outfit", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText('TOP 4 SHOWCASE', padX, sectionY);

    // 7. Render 4 Poster Cards cleanly with generous space above Footer
    if (isPortrait) {
      // Centered 2x2 poster gallery for 4:5 portrait card (total height leaves ~42px breathing room before footer)
      const gridGapX = 44;
      const cardW = 296;
      const posterH = 388;
      const rowStride = posterH + 74; // poster + title(+24) + meta(+44) + 30px vertical gap
      const gridWidth = cardW * 2 + gridGapX;
      const gridStartX = (W - gridWidth) / 2;
      const startY = sectionY + 18;

      for (let i = 0; i < 4; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cx = gridStartX + col * (cardW + gridGapX);
        const cy = startY + row * rowStride;

        drawSinglePosterSlot(ctx, favoriteFour[i], loadedPosters[i], i, cx, cy, cardW, posterH);
      }
    } else {
      // 4-across cinema poster row for 16:9 widescreen card (bottom metadata at y=814, footer at y=864)
      const rowGap = 28;
      const cardW = (statsTotalW - rowGap * 3) / 4;
      const posterH = 408;
      const startY = sectionY + 18;

      for (let i = 0; i < 4; i++) {
        const cx = padX + i * (cardW + rowGap);
        drawSinglePosterSlot(ctx, favoriteFour[i], loadedPosters[i], i, cx, startY, cardW, posterH);
      }
    }

    // 8. Footer Signature (Generous gap below cards so there is zero collision)
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillText('cinepulse.app · Film & Series Archive', padX, H - 36);

    setIsGenerating(false);
  }, [aspectRatio, currentUser, favoriteFour, resolvePosterUrl]);

  useEffect(() => {
    if (!isShowcaseModalOpen) return;
    const t = setTimeout(() => {
      drawCard();
    }, 60);
    return () => clearTimeout(t);
  }, [isShowcaseModalOpen, aspectRatio, drawCard]);

  const handleDownload = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const fileName = `${(currentUser.handle || 'cinepulse').replace('@', '')}_showcase_${aspectRatio.replace(':', 'x')}.png`;

    const triggerLink = (href: string, revoke?: boolean) => {
      const link = document.createElement('a');
      link.download = fileName;
      link.href = href;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (revoke) setTimeout(() => URL.revokeObjectURL(href), 2000);
    };

    try {
      await new Promise<void>((resolve) => {
        canvas.toBlob((blob) => {
          if (blob) {
            const url = URL.createObjectURL(blob);
            triggerLink(url, true);
          } else {
            triggerLink(canvas.toDataURL('image/png'));
          }
          resolve();
        }, 'image/png');
      });
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 2600);
    } catch {
      // fallback if anything fails
      const dataUrl = canvas.toDataURL('image/png');
      triggerLink(dataUrl);
      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 2600);
    }
  };

  const handleCopyShareLink = async () => {
    const handle = (currentUser.handle || 'user').replace(/^@/, '');
    const shareUrl = `${window.location.origin}/?profile=${encodeURIComponent(handle)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const input = document.createElement('input');
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
    }
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2500);
  };

  if (!isShowcaseModalOpen) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full sm:max-w-4xl max-h-[90vh] flex flex-col bg-[#0a0a0c] border-t sm:border border-white/[0.15] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden">
        {/* Sticky Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] bg-black/70">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-white uppercase tracking-tight truncate">
              Export Showcase Card
            </h2>
            <p className="text-[11px] text-[#9BA1A6] truncate">
              High-res PNG with blurred backdrop, stats &amp; Top 4 posters
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowcaseModalOpen(false)}
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Close showcase modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Controls & Canvas Preview */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 no-scrollbar">
          {/* Format Toggle Bar + Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex p-1 bg-black border border-white/[0.12] rounded-full">
              <button
                type="button"
                onClick={() => setAspectRatio('16:9')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all ${
                  aspectRatio === '16:9'
                    ? 'bg-[#F5C518] text-black'
                    : 'text-[#9BA1A6] hover:text-white'
                }`}
              >
                <RectangleHorizontal className="w-3.5 h-3.5" />
                <span>16:9 Card</span>
              </button>
              <button
                type="button"
                onClick={() => setAspectRatio('4:5')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all ${
                  aspectRatio === '4:5'
                    ? 'bg-[#F5C518] text-black'
                    : 'text-[#9BA1A6] hover:text-white'
                }`}
              >
                <RectangleVertical className="w-3.5 h-3.5" />
                <span>4:5 Portrait</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="py-2 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.14] text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors"
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#F5C518]" />
                    <span className="text-[#F5C518]">Copied Link</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 text-[#F5C518]" />
                    <span>Copy Share Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleDownload}
                disabled={isGenerating}
                className="py-2 px-4 rounded-xl bg-[#F5C518] hover:bg-amber-400 disabled:opacity-60 text-black font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg transition-transform active:scale-95"
              >
                {downloadSuccess ? (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Saved PNG</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 stroke-[2.5]" />
                    <span>Download PNG</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Canvas Preview Viewport */}
          <div className="relative w-full rounded-2xl border border-white/[0.1] bg-black p-3 flex items-center justify-center overflow-hidden">
            {isGenerating && (
              <div className="absolute inset-0 z-10 bg-black/60 backdrop-blur-sm flex items-center justify-center gap-2 text-xs font-semibold text-[#F5C518]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Rendering high-resolution showcase...</span>
              </div>
            )}
            <canvas
              ref={canvasRef}
              className={`h-auto rounded-xl shadow-2xl ${
                aspectRatio === '4:5' ? 'w-full max-w-md' : 'w-full max-w-3xl'
              }`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
