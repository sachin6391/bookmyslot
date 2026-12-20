export type Role = "owner" | "staff" | "customer";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  businessId?: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
}
