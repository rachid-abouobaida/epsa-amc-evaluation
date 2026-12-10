import type { Metadata } from 'next';
import { ScannerContent } from '@/features/scanner/scanner-content';

export const metadata: Metadata = {
  title: 'Scanner — EPSA Évaluation',
  description:
    'Numérisation simulée et explorateur de scans',
};

export default function ScannerPage() {
  return <ScannerContent />;
}
