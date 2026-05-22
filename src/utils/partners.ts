import { apiFetch } from './supabase/api';

export type PartnerAccent = 'blue' | 'green' | 'purple';
export type PartnerIcon = 'building' | 'graduation' | 'users';

export interface PartnerOrganization {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  website: string;
  accent: PartnerAccent;
  icon: PartnerIcon;
  createdAt?: string;
  updatedAt?: string;
}

export const defaultPartnerOrganizations: PartnerOrganization[] = [
  {
    id: 'unhcr',
    name: 'UNHCR',
    subtitle: 'UN Refugee Agency',
    description: 'The UN Refugee Agency protects people forced to flee their homes due to conflict and persecution. UNHCR provides shelter, food, water, medical care, and protection services.',
    website: 'https://www.unhcr.org',
    icon: 'building',
    accent: 'blue',
  },
  {
    id: 'uca',
    name: 'University of Central Asia',
    subtitle: 'Education & Training',
    description: 'A secular, not-for-profit university serving Central Asia with education and research programs focused on mountain societies and regional development.',
    website: 'https://www.ucentralasia.org',
    icon: 'graduation',
    accent: 'green',
  },
  {
    id: 'can',
    name: 'Central Asia Network',
    subtitle: 'Regional Support',
    description: 'A regional network supporting refugees and displaced people across Central Asia through job placement, skills training, and community services.',
    website: '#',
    icon: 'users',
    accent: 'purple',
  },
];

export const fetchPartnerOrganizations = async () => {
  try {
    const response = await apiFetch('/partners');
    const result = await response.json();
    if (response.ok && result.success && Array.isArray(result.data)) {
      localStorage.setItem('promatchai_partner_organizations', JSON.stringify(result.data));
      return result.data as PartnerOrganization[];
    }
  } catch (error) {
    console.log('Partner organization service unavailable, using defaults.');
  }
  try {
    const storedPartners = localStorage.getItem('promatchai_partner_organizations');
    if (storedPartners) return JSON.parse(storedPartners) as PartnerOrganization[];
  } catch {
    // Ignore malformed local partner data and fall back to defaults.
  }
  return defaultPartnerOrganizations;
};
