import { UserRole } from '@prisma/client';

export type AuthUser = {
  sub: string;
  restaurantId: string;
  email: string;
  role: UserRole;
  name: string;
};
