import { HttpClient } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type {
  Census,
  CityEvent,
  CitySnapshot,
  GithubRepoListItem,
  Plot,
  PlotDetail,
  SyncResult,
} from './city.models';

/** The city's REST endpoints. */
@Service()
export class CityApiService {
  private readonly http = inject(HttpClient);

  snapshot(): Promise<CitySnapshot> {
    return firstValueFrom(this.http.get<CitySnapshot>('/api/city'));
  }

  census(): Promise<Census> {
    return firstValueFrom(this.http.get<Census>('/api/city/census'));
  }

  myRepos(): Promise<GithubRepoListItem[]> {
    return firstValueFrom(this.http.get<{ repos: GithubRepoListItem[] }>('/api/github/repos')).then(
      (r) => r.repos,
    );
  }

  createPlot(fullName: string): Promise<{ plot: Plot; event: CityEvent }> {
    return firstValueFrom(
      this.http.post<{ plot: Plot; event: CityEvent }>('/api/city/plots', { fullName }),
    );
  }

  syncPlot(id: number): Promise<SyncResult> {
    return firstValueFrom(this.http.post<SyncResult>(`/api/city/plots/${id}/sync`, null));
  }

  plotDetail(id: number): Promise<PlotDetail> {
    return firstValueFrom(this.http.get<PlotDetail>(`/api/city/plots/${id}`));
  }

  deletePlot(id: number): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`/api/city/plots/${id}`));
  }

  events(
    limit = 30,
    before?: number,
    plotId?: number,
  ): Promise<{ events: CityEvent[]; nextCursor: number | null }> {
    const query = new URLSearchParams({ limit: String(limit) });
    if (before) query.set('before', String(before));
    if (plotId) query.set('plotId', String(plotId));
    return firstValueFrom(
      this.http.get<{ events: CityEvent[]; nextCursor: number | null }>(
        `/api/city/events?${query}`,
      ),
    );
  }
}
