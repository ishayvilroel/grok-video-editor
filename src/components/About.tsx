// Modified by Grok Video Studio contributors, 2026-12-10 — see CHANGES.md
import { X } from 'lucide-react';
import { useT } from '../i18n';

export function AboutDialog({ onClose }: { onClose: () => void }) {
  const { t, isHe } = useT();
  return (
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog about" role="dialog" aria-modal="true" aria-label={t('about')}>
        <header>
          <img src="/brand/wordmark.svg" alt="Grok Video Studio" width={174} height={34} />
          <button className="icon-btn sm" onClick={onClose} aria-label={t('close')}>
            <X size={18} />
          </button>
        </header>
        <div className="about-copy">
          <p dir="ltr">
            <a className="link-btn" href="https://github.com/hoodini/yuv-studio" target="_blank" rel="noreferrer">based on YUV.AI Studio by Yuval Avidani</a>
          </p>
          <p>
            <a className="link-btn" href="https://github.com/ishayvilroel/grok-video-studio" target="_blank" rel="noreferrer">
              {isHe ? 'קוד המקור' : 'Source code'}
            </a>
            {' · AGPL-3.0'}
          </p>
        </div>
      </div>
    </div>
  );
}
