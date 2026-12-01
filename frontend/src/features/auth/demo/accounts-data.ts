import type { UserRole } from '../rbac/permissions';

/**
 * Demo accounts, framework-free.
 *
 * Split from `accounts.ts` (which is `server-only`) so the login form can offer
 * one-click fill without importing server credentials-verification code.
 * These are throwaway local credentials, not secrets.
 */
export interface DemoAccount {
  email: string;
  password: string;
  name: string;
  role: UserRole;
  team: string;
  jobTitle: string;
}

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    email: 'directeur@epsa.ac.ma',
    password: 'admin1234',
    name: 'Dr. Mohamed Belkacem',
    role: 'DIRECTEUR',
    team: 'direction',
    jobTitle: 'Directeur EPSA Agadir',
  },
  {
    email: 'pedagogie@epsa.ac.ma',
    password: 'manager1234',
    name: 'Pr. Fatima Zahra Alami',
    role: 'RESPONSABLE_PEDAGOGIQUE',
    team: 'pedagogie',
    jobTitle: 'Responsable Pédagogique',
  },
  {
    email: 'scolarite@epsa.ac.ma',
    password: 'scolarite1234',
    name: 'Hassan Mansouri',
    role: 'AGENT_SCOLARITE',
    team: 'scolarite',
    jobTitle: 'Agent Scolarité & Admissions',
  },
  {
    email: 'jury@epsa.ac.ma',
    password: 'jury1234',
    name: 'Dr. Youssef Bennani',
    role: 'MEMBRE_JURY',
    team: 'jury',
    jobTitle: 'Membre du Jury',
  },
  // Backward compatibility aliases for automated tests
  {
    email: 'admin@example.com',
    password: 'admin1234',
    name: 'Dr. Mohamed Belkacem (Admin)',
    role: 'DIRECTEUR',
    team: 'direction',
    jobTitle: 'Directeur EPSA Agadir',
  },
  {
    email: 'manager@example.com',
    password: 'manager1234',
    name: 'Pr. Fatima Zahra Alami (Manager)',
    role: 'RESPONSABLE_PEDAGOGIQUE',
    team: 'pedagogie',
    jobTitle: 'Responsable Pédagogique',
  },
  {
    email: 'member@example.com',
    password: 'member1234',
    name: 'Hassan Mansouri (Member)',
    role: 'AGENT_SCOLARITE',
    team: 'scolarite',
    jobTitle: 'Agent Scolarité',
  },
  {
    email: 'viewer@example.com',
    password: 'viewer1234',
    name: 'Dr. Youssef Bennani (Viewer)',
    role: 'MEMBRE_JURY',
    team: 'jury',
    jobTitle: 'Membre du Jury',
  },
];
