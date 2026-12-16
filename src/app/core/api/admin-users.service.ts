import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AdminUser {
  email: string;
  is_admin: boolean;
  status: 'active' | 'invited' | 'disabled';
  created_at: string;
}

export type UserInvite =
  | { email: string; invite_url: string; expires_at?: never }
  | { email?: never; invite_url: string; expires_at: string };

@Injectable({ providedIn: 'root' })
export class AdminUsersService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl + '/admin/users';

  list(): Promise<AdminUser[]> {
    return firstValueFrom(this.http.get<AdminUser[]>(this.url));
  }

  invite(email: string, isAdmin: boolean): Promise<UserInvite> {
    return firstValueFrom(this.http.post<UserInvite>(this.url, { email, is_admin: isAdmin }));
  }

  inviteGuest(expiresAt: string): Promise<UserInvite> {
    return firstValueFrom(
      this.http.post<UserInvite>(this.url + '/guest-invite', { expires_at: expiresAt }),
    );
  }

  reset(email: string): Promise<UserInvite> {
    return firstValueFrom(this.http.post<UserInvite>(this.userUrl(email) + '/reset', null));
  }

  disable(email: string): Promise<void> {
    return firstValueFrom(this.http.post<void>(this.userUrl(email) + '/disable', null));
  }

  async setAdmin(email: string, isAdmin: boolean): Promise<void> {
    await firstValueFrom(this.http.put(this.userUrl(email) + '/admin', { is_admin: isAdmin }));
  }

  private userUrl(email: string): string {
    return this.url + '/' + encodeURIComponent(email);
  }
}
