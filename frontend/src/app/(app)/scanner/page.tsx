import type { Metadata } from 'next';
import { ScannerContent } from '@/features/scanner/scanner-content';

export const metadata: Metadata = {
  title: 'Scanner HP — EPSA Évaluation',
  description:
    'Gestionnaire de scanner HP réseau et explorateur de numérisations',
};

export default function ScannerPage() {
  return <ScannerContent />;
}
