export type SessionUser = {
  id: string;
  email: string;
  displayName: string;
};

export type AuthenticatedSession = {
  user: SessionUser;
  expiresAt: Date;
};

export type WorkspaceContext = {
  workspaceId: string;
  membershipId: string;
  userId: string;
  role: "OWNER" | "ADMIN" | "MEMBER" | "GUEST";
};
