'use client';

import {
  CheckOutlined,
  DesktopOutlined,
  MoonOutlined,
  SunOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { Button, Card, Segmented, Space, Switch, Tag } from 'antd';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { PageHeader, Section } from '@/components/shared/page-header';
import { ACCENT_PRESETS } from '@/features/theme/theme-tokens';
import { useTheme } from '@/features/theme/use-theme';
import type { Density, ThemePreference } from '@/features/theme/theme-state';
import { cn } from '@/libs/utils';

/**
 * Appearance settings. Everything here is a *preference*: it is written to
 * cookies by `ThemeProvider`, so the choice survives reloads and is known
 * during SSR (no flash of the wrong theme).
 */
export function AppearanceSettings() {
  const t = useTranslations('theme');
  const tSettings = useTranslations('settings.appearance');
  const { theme, density, accent, setTheme, setDensity, setAccent, reset } =
    useTheme();

  return (
    <>
      <PageHeader
        title={tSettings('title')}
        description={tSettings('description')}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Section title={t('appearance')}>
            <div className="flex flex-col gap-6">
              <PrefRow label={t('appearance')}>
                <Segmented
                  value={theme}
                  onChange={(value) => setTheme(value as ThemePreference)}
                  options={[
                    {
                      label: t('light'),
                      value: 'light',
                      icon: <SunOutlined />,
                    },
                    {
                      label: t('dark'),
                      value: 'dark',
                      icon: <MoonOutlined />,
                    },
                    {
                      label: t('system'),
                      value: 'system',
                      icon: <DesktopOutlined />,
                    },
                  ]}
                />
              </PrefRow>

              <PrefRow label={t('density')}>
                <Segmented
                  value={density}
                  onChange={(value) => setDensity(value as Density)}
                  options={[
                    { label: t('comfortable'), value: 'comfortable' },
                    { label: t('compact'), value: 'compact' },
                  ]}
                />
              </PrefRow>

              <PrefRow label={t('accent')}>
                <Space wrap>
                  {ACCENT_PRESETS.map((preset) => (
                    <button
                      key={preset.key}
                      type="button"
                      aria-label={preset.label}
                      aria-pressed={accent === preset.color}
                      onClick={() => setAccent(preset.color)}
                      className={cn(
                        'flex size-8 items-center justify-center rounded-full border-2 transition-transform hover:scale-105',
                        accent === preset.color
                          ? 'border-black/30 dark:border-white/40'
                          : 'border-transparent',
                      )}
                      style={{ background: preset.color }}
                    >
                      {accent === preset.color ? (
                        <CheckOutlined className="text-white" />
                      ) : null}
                    </button>
                  ))}
                </Space>
              </PrefRow>
            </div>
          </Section>

          <Button
            icon={<UndoOutlined />}
            className="self-start"
            onClick={() => {
              reset();
              toast.success(t('reset'));
            }}
          >
            {t('reset')}
          </Button>
        </div>

        <Card title={tSettings('title')} className="h-fit">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Card</span>
              <Tag variant="filled" className="!m-0 !border-0">
                {accent}
              </Tag>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button color="primary" variant="solid" size="small">
                Primary
              </Button>
              <Button size="small">Default</Button>
              <Button color="danger" variant="solid" size="small">
                Danger
              </Button>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm">Switch</span>
              <Switch defaultChecked size="small" />
            </div>
            <div className="rounded-lg bg-[var(--accent-soft)] p-3 text-sm text-[var(--accent)]">
              {tSettings('saved')}
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}

function PrefRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </div>
  );
}
