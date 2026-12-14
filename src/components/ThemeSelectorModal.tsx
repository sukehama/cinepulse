import React, { useState, useEffect } from 'react';
import { X, Palette, Check, Sparkles, Lock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { UserProfile } from '../types';
import { THEME_PRESETS, buildCssGradient } from '../constants/themes';

export { THEME_PRESETS };

export const ThemeSelectorModal: React.FC = () => {
  const { isThemeModalOpen, setThemeModalOpen, currentUser, updateThemeGradient } = useApp();
  const [draftTheme, setDraftTheme] = useState<UserProfile['themeGradient']>(
    currentUser.themeGradient
  );
  const [activeTab, setActiveTab] = useState<'presets' | 'studio'>('presets');

  const isPro = currentUser.isPro || currentUser.email === 'rogerstold@gmail.com';

  useEffect(() => {
    if (isThemeModalOpen) {
      setDraftTheme(currentUser.themeGradient);
    }
  }, [isThemeModalOpen, currentUser.themeGradient]);

  if (!isThemeModalOpen) return null;

  const handleApply = async () => {
    await updateThemeGradient(draftTheme);
    setThemeModalOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center sm:p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="relative w-full sm:max-w-xl max-h-[88vh] flex flex-col border-t sm:border rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-card, #0a0a0c)',
          borderColor: 'var(--border-color, rgba(255,255,255,0.15))',
        }}
      >
        {/* Sticky Top Header */}
        <div
          className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b"
          style={{
            backgroundColor: 'var(--bg-surface, rgba(0,0,0,0.7))',
            borderColor: 'var(--border-color, rgba(255,255,255,0.08))',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Palette className="w-5 h-5 text-[var(--accent)] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-black text-white uppercase tracking-tight truncate">
                Theme &amp; Atmosphere Engine
              </h3>
              <p className="text-[11px] text-[#9BA1A6] truncate">
                Transforms surfaces, cards, glows &amp; accent colors across Pulse
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setThemeModalOpen(false)}
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-[var(--accent)] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Close theme modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Selector */}
        <div
          className="shrink-0 px-5 pt-3 border-b flex items-center gap-3"
          style={{
            backgroundColor: 'var(--bg-surface, rgba(0,0,0,0.4))',
            borderColor: 'var(--border-color, rgba(255,255,255,0.08))',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('presets')}
            className={`pb-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors ${
              activeTab === 'presets'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[#9BA1A6] hover:text-white'
            }`}
          >
            Curated Presets
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`pb-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'studio'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[#9BA1A6] hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Pulse+ Custom Studio</span>
          </button>
        </div>

        {/* Internally Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 no-scrollbar">
          {/* Live Atmosphere Preview Strip */}
          <div
            className="rounded-2xl border p-4 transition-all duration-300 shadow-xl space-y-3"
            style={{
              background: buildCssGradient(draftTheme),
              borderColor: draftTheme.borderSubtle || 'rgba(255,255,255,0.15)',
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono uppercase tracking-widest text-white/70 block">
                  Live Atmosphere Preview
                </span>
                <span className="text-base font-black text-white">{draftTheme.name}</span>
              </div>
              <span
                className="px-3 py-1 rounded-full bg-black/75 border text-xs font-mono font-bold"
                style={{
                  borderColor: draftTheme.accentPrimary || '#FACC15',
                  color: draftTheme.accentPrimary || '#FACC15',
                }}
              >
                Active Glow
              </span>
            </div>

            {/* Mini Surface / Card Swatch Bar */}
            <div className="grid grid-cols-3 gap-2">
              <div
                className="px-2.5 py-2 rounded-lg border text-[10px] font-mono text-white/80"
                style={{
                  backgroundColor: draftTheme.bgPrimary || '#09090b',
                  borderColor: draftTheme.borderSubtle || 'rgba(255,255,255,0.12)',
                }}
              >
                Canvas
              </div>
              <div
                className="px-2.5 py-2 rounded-lg border text-[10px] font-mono text-white/90"
                style={{
                  backgroundColor: draftTheme.bgCard || '#121216',
                  borderColor: draftTheme.borderSubtle || 'rgba(255,255,255,0.12)',
                }}
              >
                Card Surface
              </div>
              <div
                className="px-2.5 py-2 rounded-lg border text-[10px] font-mono font-bold text-black flex items-center justify-center"
                style={{
                  backgroundColor: draftTheme.accentPrimary || '#FACC15',
                  borderColor: draftTheme.accentPrimary || '#FACC15',
                }}
              >
                Accent
              </div>
            </div>
          </div>

          {activeTab === 'presets' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {THEME_PRESETS.map((preset) => {
                const isSelected = draftTheme.name === preset.name;
                const isLocked = preset.isPro && !isPro;

                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      if (isLocked) return;
                      setDraftTheme({
                        name: preset.name,
                        from: preset.from,
                        via: preset.via,
                        to: preset.to,
                        bgPrimary: preset.bgPrimary,
                        bgCard: preset.bgCard,
                        bgElevated: preset.bgElevated,
                        accentPrimary: preset.accentPrimary,
                        accentGlow: preset.accentGlow,
                        borderSubtle: preset.borderSubtle,
                        cardBlur: preset.cardBlur,
                      });
                    }}
                    className={`flex flex-col p-3.5 rounded-2xl border text-left transition-all relative overflow-hidden ${
                      isSelected
                        ? 'ring-1 shadow-xl'
                        : isLocked
                        ? 'opacity-70 cursor-not-allowed'
                        : 'hover:border-white/[0.28]'
                    }`}
                    style={{
                      backgroundColor: preset.bgCard || '#121216',
                      borderColor: isSelected
                        ? preset.accentPrimary || '#FACC15'
                        : preset.borderSubtle || 'rgba(255,255,255,0.1)',
                      boxShadow: isSelected ? `0 0 24px ${preset.accentGlow || 'rgba(250,204,21,0.22)'}` : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-white block">{preset.name}</span>
                      {preset.isPro && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-mono font-black uppercase tracking-wider"
                          style={{
                            backgroundColor: preset.accentGlow || 'rgba(250,204,21,0.15)',
                            color: preset.accentPrimary || '#FACC15',
                          }}
                        >
                          {isLocked ? <Lock className="w-2.5 h-2.5" /> : <Sparkles className="w-2.5 h-2.5" />}
                          Pulse+
                        </span>
                      )}
                    </div>

                    <div
                      className="w-full h-12 rounded-xl mb-2 border border-white/10 shadow-inner flex items-center justify-between px-3"
                      style={{
                        background: `linear-gradient(135deg, ${preset.from}, ${preset.via || preset.to}, ${preset.bgPrimary || preset.to})`,
                      }}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/30 shadow"
                        style={{ backgroundColor: preset.accentPrimary || '#FACC15' }}
                      />
                      {isSelected && (
                        <div
                          className="w-6 h-6 rounded-full text-black flex items-center justify-center shadow"
                          style={{ backgroundColor: preset.accentPrimary || '#FACC15' }}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </div>
                      )}
                      {isLocked && <Lock className="w-4 h-4 text-white/50" />}
                    </div>

                    <span className="text-[10px] text-[#9BA1A6] block line-clamp-1">
                      {preset.description}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {!isPro ? (
                <div className="p-5 rounded-2xl bg-[#FACC15]/10 border border-[#FACC15]/30 text-center space-y-2">
                  <Sparkles className="w-6 h-6 text-[#FACC15] mx-auto" />
                  <h4 className="text-sm font-black text-white">Unlock Pulse+ Custom Studio</h4>
                  <p className="text-xs text-[#9BA1A6]">
                    Pulse+ members can craft custom accent palettes, background tints, card surfaces, and glass blur styles.
                  </p>
                </div>
              ) : (
                <div
                  className="p-4 rounded-2xl border space-y-4"
                  style={{
                    backgroundColor: 'var(--bg-elevated, #121216)',
                    borderColor: 'var(--border-color, rgba(255,255,255,0.12))',
                  }}
                >
                  <h4
                    className="text-xs font-black uppercase tracking-widest"
                    style={{ color: draftTheme.accentPrimary || '#FACC15' }}
                  >
                    Custom Palette &amp; Glass Studio
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] text-[#9BA1A6] block mb-1 uppercase tracking-wider">
                        Primary Accent
                      </label>
                      <input
                        type="color"
                        value={draftTheme.accentPrimary || '#FACC15'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftTheme((prev) => ({
                            ...prev,
                            name: 'Custom Studio',
                            accentPrimary: val,
                            borderSubtle: `${val}44`,
                            accentGlow: `${val}44`,
                          }));
                        }}
                        className="w-full h-10 rounded-xl bg-transparent border border-white/20 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#9BA1A6] block mb-1 uppercase tracking-wider">
                        Background Tint
                      </label>
                      <input
                        type="color"
                        value={draftTheme.bgPrimary || '#09090b'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftTheme((prev) => ({
                            ...prev,
                            name: 'Custom Studio',
                            bgPrimary: val,
                            from: val,
                            to: val,
                          }));
                        }}
                        className="w-full h-10 rounded-xl bg-transparent border border-white/20 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#9BA1A6] block mb-1 uppercase tracking-wider">
                        Card Surface
                      </label>
                      <input
                        type="color"
                        value={draftTheme.bgCard || '#121216'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftTheme((prev) => ({
                            ...prev,
                            name: 'Custom Studio',
                            bgCard: val,
                            bgElevated: val,
                          }));
                        }}
                        className="w-full h-10 rounded-xl bg-transparent border border-white/20 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[#9BA1A6] block mb-1 uppercase tracking-wider">
                        Atmosphere Glow
                      </label>
                      <input
                        type="color"
                        value={draftTheme.via || '#312e81'}
                        onChange={(e) =>
                          setDraftTheme((prev) => ({
                            ...prev,
                            name: 'Custom Studio',
                            via: e.target.value,
                            from: e.target.value,
                          }))
                        }
                        className="w-full h-10 rounded-xl bg-transparent border border-white/20 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Glass Blur Slider */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] text-[#9BA1A6] uppercase tracking-wider">
                        Glass Blur Intensity
                      </label>
                      <span className="text-[11px] font-mono text-white tabular-nums">
                        {draftTheme.cardBlur || '16px'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={28}
                      step={2}
                      value={parseInt(String(draftTheme.cardBlur || '16').replace(/[^0-9]/g, ''), 10) || 16}
                      onChange={(e) =>
                        setDraftTheme((prev) => ({
                          ...prev,
                          name: 'Custom Studio',
                          cardBlur: `${e.target.value}px`,
                        }))
                      }
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom Footer */}
        <div
          className="shrink-0 px-5 py-3.5 border-t flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-card, #0a0a0c)',
            borderColor: 'var(--border-color, rgba(255,255,255,0.1))',
          }}
        >
          <button
            type="button"
            onClick={() => setThemeModalOpen(false)}
            className="px-4 py-2.5 bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.12] rounded-xl text-xs font-bold uppercase tracking-wider text-[#9BA1A6] hover:text-white transition-colors"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleApply}
            className="flex-1 py-2.5 px-5 text-black font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
            style={{ backgroundColor: draftTheme.accentPrimary || 'var(--accent, #FACC15)' }}
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>Apply Atmosphere</span>
          </button>
        </div>
      </div>
    </div>
  );
};
