import React, { useState, useEffect } from 'react';
import { X, Palette, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { UserProfile } from '../types';
import { THEME_PRESETS, buildCssGradient } from '../constants/themes';

export { THEME_PRESETS };

export const ThemeSelectorModal: React.FC = () => {
  const { isThemeModalOpen, setThemeModalOpen, currentUser, updateThemeGradient } = useApp();
  const [draftTheme, setDraftTheme] = useState<UserProfile['themeGradient']>(
    currentUser.themeGradient
  );
  const [customFrom, setCustomFrom] = useState('#172554');
  const [customTo, setCustomTo] = useState('#000000');

  useEffect(() => {
    if (isThemeModalOpen) {
      setDraftTheme(currentUser.themeGradient);
      setCustomFrom(currentUser.themeGradient.from || '#172554');
      setCustomTo(currentUser.themeGradient.to || '#000000');
    }
  }, [isThemeModalOpen, currentUser.themeGradient]);

  if (!isThemeModalOpen) return null;

  const handleApply = async () => {
    await updateThemeGradient(draftTheme);
    setThemeModalOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full sm:max-w-lg max-h-[82vh] flex flex-col bg-[#0a0a0c] border-t sm:border border-white/[0.15] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden">
        {/* Sticky Top Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] bg-black/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <Palette className="w-5 h-5 text-[#F5C518] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-black text-white uppercase tracking-tight truncate">
                Atmosphere Theme
              </h3>
              <p className="text-[11px] text-[#9BA1A6] truncate">
                Updates ambient lighting across the app &amp; showcase exports
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setThemeModalOpen(false)}
            className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-[#F5C518] hover:text-black border border-white/[0.15] text-white flex items-center justify-center transition-colors shrink-0"
            aria-label="Close theme modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Internally Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 no-scrollbar">
          {/* Live Atmosphere Preview Strip */}
          <div
            className="h-16 rounded-xl border border-white/[0.12] flex items-center justify-between px-4 transition-all duration-300"
            style={{ background: buildCssGradient(draftTheme) }}
          >
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-white/60 block">
                Live Preview
              </span>
              <span className="text-sm font-black text-white">{draftTheme.name}</span>
            </div>
            <span className="text-xs font-mono text-[#F5C518] font-bold">Active Glow</span>
          </div>

          {/* Presets Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {THEME_PRESETS.map((preset) => {
              const isSelected = draftTheme.name === preset.name;
              return (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() =>
                    setDraftTheme({
                      name: preset.name,
                      from: preset.from,
                      via: preset.via,
                      to: preset.to,
                    })
                  }
                  className={`flex flex-col p-3 rounded-xl border text-left transition-all relative overflow-hidden ${
                    isSelected
                      ? 'border-[#F5C518] bg-black ring-1 ring-[#F5C518]/60 shadow-lg'
                      : 'border-white/[0.1] hover:border-white/[0.25] bg-black/50'
                  }`}
                >
                  <div
                    className="w-full h-12 rounded-lg mb-2.5 border border-white/10 shadow-inner flex items-center justify-center"
                    style={{
                      background: `linear-gradient(135deg, ${preset.from}, ${preset.via || preset.to}, ${preset.to})`,
                    }}
                  >
                    {isSelected && (
                      <div className="w-6 h-6 rounded-full bg-[#F5C518] text-black flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </div>
                    )}
                  </div>

                  <span className="text-xs font-semibold text-white block">
                    {preset.name}
                  </span>
                  <span className="text-[10px] text-[#9BA1A6] block line-clamp-1 mt-0.5">
                    {preset.description}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Custom Hex Color Option */}
          <div className="p-4 rounded-xl bg-black border border-white/[0.1] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-white">
                Custom Dual-Color Gradient
              </span>
              {draftTheme.name === 'Custom Palette' && (
                <span className="text-[10px] font-mono text-[#F5C518] font-bold">Active</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] text-[#9BA1A6] block mb-1 uppercase tracking-wider">
                  Color 1 (Ambient Glow)
                </label>
                <input
                  type="color"
                  value={customFrom}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    setCustomFrom(nextFrom);
                    setDraftTheme({
                      name: 'Custom Palette',
                      from: nextFrom,
                      via: nextFrom,
                      to: customTo,
                    });
                  }}
                  className="w-full h-9 rounded-lg bg-transparent border border-white/[0.12] cursor-pointer"
                />
              </div>
              <div>
                <label className="text-[10px] text-[#9BA1A6] block mb-1 uppercase tracking-wider">
                  Color 2 (Deep Base)
                </label>
                <input
                  type="color"
                  value={customTo}
                  onChange={(e) => {
                    const nextTo = e.target.value;
                    setCustomTo(nextTo);
                    setDraftTheme({
                      name: 'Custom Palette',
                      from: customFrom,
                      via: customFrom,
                      to: nextTo,
                    });
                  }}
                  className="w-full h-9 rounded-lg bg-transparent border border-white/[0.12] cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Bottom Footer */}
        <div className="shrink-0 px-5 py-3.5 border-t border-white/[0.1] bg-[#0a0a0c] flex items-center justify-between gap-3">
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
            className="flex-1 py-2.5 px-5 bg-[#F5C518] hover:bg-amber-400 text-black font-black text-xs uppercase tracking-wider rounded-xl flex items-center justify-center gap-2 transition-transform active:scale-[0.99]"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>Apply Theme</span>
          </button>
        </div>
      </div>
    </div>
  );
};
