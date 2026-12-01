'use client';

import { FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons';
import { Button, Tooltip } from 'antd';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

/**
 * Toggles the browser's fullscreen mode.
 *
 * The state is read from `document.fullscreenElement` rather than tracked on
 * click, because it also changes via the Escape key and the browser chrome.
 */
export function FullscreenToggle() {
  const t = useTranslations('app');
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggle = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  };

  const label = isFullscreen ? t('exitFullscreen') : t('fullscreen');

  return (
    <Tooltip title={label}>
      <Button
        type="text"
        aria-label={label}
        icon={
          isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />
        }
        onClick={toggle}
        className="hidden sm:!inline-flex"
      />
    </Tooltip>
  );
}
