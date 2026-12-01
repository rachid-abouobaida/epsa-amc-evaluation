import { redirect } from 'next/navigation';

/** `/settings` has no screen of its own; land on the first section. */
export default function SettingsIndexPage() {
  redirect('/settings/profile');
}
