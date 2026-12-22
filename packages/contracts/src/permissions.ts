export const permissions = ['exams.view', 'exams.view_all', 'exams.register', 'exams.manage', 'exams.publish', 'core.links', 'core.customers', 'core.manage'] as const;
export type Permission = (typeof permissions)[number];
export const isPermission = (value: unknown): value is Permission => permissions.includes(value as Permission);
/** Regra da tela e da API. O servidor de login pode exigir mais. */
export const minimumPassword = 10;
