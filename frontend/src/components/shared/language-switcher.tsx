'use client';

import { TranslationOutlined } from '@ant-design/icons';

export interface LanguageSwitcherProps {
  /** Conservé pour compatibilité ; l'interface est exclusivement en français. */
  variant?: 'menu' | 'list';
}

/** La console est exclusivement en français : aucun sélecteur n'est affiché. */
export function LanguageSwitcher(_props: LanguageSwitcherProps) {
  return null;
}

export function LanguageSwitcherIcon() {
  return <TranslationOutlined aria-hidden />;
}
