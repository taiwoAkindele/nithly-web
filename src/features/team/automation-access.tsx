// What one person may do with workflows, in the invite and access dialogs.
import { automationPermissions, type AutomationPermission } from '@/api/contracts/contracts';
import { automationPermissionLabels } from '@/lib/permissions';
import type { AccessArea } from './area-access';

export const automationArea: AccessArea<AutomationPermission> = {
  title: 'Automation access',
  hint: 'Turning a workflow on is separate, because it can email people who respond.',
  names: automationPermissions,
  labels: automationPermissionLabels,
  needs: (name) => (name === 'automation.read' ? [] : ['automation.read']),
};
