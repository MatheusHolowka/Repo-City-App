/** The signed-in occupant, as `GET /api/auth/me` returns it. */
export interface AppUser {
  id: number;
  githubId: number;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}
