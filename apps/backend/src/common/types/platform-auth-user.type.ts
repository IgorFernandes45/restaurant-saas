export type PlatformAuthUser = {
  sub: string;
  email: string;
  role: 'OWNER' | 'SUPPORT';
  scope: 'platform';
  name: string;
};
