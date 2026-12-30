// What one person may do with campaigns and their money, in the invite and access dialogs.
import { campaignPermissions, type CampaignPermission } from '@/api/contracts/contracts';
import { campaignPermissionLabels } from '@/lib/permissions';
import type { AccessArea } from './area-access';

export const campaignArea: AccessArea<CampaignPermission> = {
  title: 'Campaign access',
  hint: 'Budgets and spending are separate, so someone can run a campaign without seeing its cost.',
  names: campaignPermissions,
  labels: campaignPermissionLabels,
  needs: (name) => {
    if (name === 'campaigns.read') return [];
    return name === 'campaigns.budget.manage'
      ? ['campaigns.read', 'campaigns.budget.read']
      : ['campaigns.read'];
  },
};
