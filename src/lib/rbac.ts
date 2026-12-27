export type EmployeeRole =
  | 'SUPER_ADMIN'
  | 'MANAGER'
  | 'SALES_EXECUTIVE'
  | 'CAMPAIGN_MANAGER'
  | 'VIEWER';

export type Permission =
  | 'dashboard:view'
  | 'inbox:view'
  | 'inbox:reply'
  | 'inbox:assign'
  | 'contacts:view'
  | 'contacts:write'
  | 'contacts:delete'
  | 'contacts:import'
  | 'templates:view'
  | 'templates:write'
  | 'campaigns:view'
  | 'campaigns:write'
  | 'automations:view'
  | 'automations:write'
  | 'flows:view'
  | 'flows:write'
  | 'analytics:view'
  | 'usage:view'
  | 'team:view'
  | 'team:manage'
  | 'crm:view'
  | 'crm:manage'
  | 'settings:view'
  | 'settings:manage';

const ROLE_PERMISSIONS: Record<EmployeeRole, Permission[]> = {
  SUPER_ADMIN: [
    'dashboard:view',
    'inbox:view',
    'inbox:reply',
    'inbox:assign',
    'contacts:view',
    'contacts:write',
    'contacts:delete',
    'contacts:import',
    'templates:view',
    'templates:write',
    'campaigns:view',
    'campaigns:write',
    'automations:view',
    'automations:write',
    'flows:view',
    'flows:write',
    'analytics:view',
    'usage:view',
    'team:view',
    'team:manage',
    'crm:view',
    'crm:manage',
    'settings:view',
    'settings:manage',
  ],
  MANAGER: [
    'dashboard:view',
    'inbox:view',
    'inbox:reply',
    'inbox:assign',
    'contacts:view',
    'contacts:write',
    'contacts:delete',
    'contacts:import',
    'templates:view',
    'templates:write',
    'campaigns:view',
    'campaigns:write',
    'automations:view',
    'automations:write',
    'flows:view',
    'flows:write',
    'analytics:view',
    'usage:view',
    'team:view',
    'crm:view',
  ],
  SALES_EXECUTIVE: [
    'dashboard:view',
    'inbox:view',
    'inbox:reply',
    'contacts:view',
    'contacts:write',
    'templates:view',
  ],
  CAMPAIGN_MANAGER: [
    'dashboard:view',
    'contacts:view',
    'contacts:write',
    'contacts:import',
    'templates:view',
    'templates:write',
    'campaigns:view',
    'campaigns:write',
    'analytics:view',
    'usage:view',
  ],
  VIEWER: [
    'dashboard:view',
    'analytics:view',
    'usage:view',
  ],
};

export function hasPermission(role: EmployeeRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function getRoleLabel(role: EmployeeRole): string {
  const labels: Record<EmployeeRole, string> = {
    SUPER_ADMIN: 'Super Admin',
    MANAGER: 'Manager',
    SALES_EXECUTIVE: 'Sales Executive',
    CAMPAIGN_MANAGER: 'Campaign Manager',
    VIEWER: 'Viewer',
  };
  return labels[role];
}
