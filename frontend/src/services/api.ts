import type { 
  LoginCredentials, 
  RegisterCredentials, 
  AuthResponse, 
  FileType, 
  FolderType, 
  FilesAndFoldersResponse,
  BlogType,
  BlogsResponse,
  BlogInteraction,
  BlogInteractionResponse,
  BlogAnalytics,
  DashboardAnalytics,
  SearchResponse,
  BookmarksResponse,
  User,
  AdminDashboardData,
  AdminUser,
  AdminBlog,
  ContentReport,
  AdminActivity
} from '../types';

const API_BASE_URL = (import.meta.env.VITE_BACKEND_URL || '/api').replace(/\/$/, '');

const readJsonResponse = async (response: Response): Promise<Record<string, unknown>> => {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    if (!response.ok) {
      return { error: `HTTP error! status: ${response.status}` };
    }
    throw new Error('Server returned a non-JSON response');
  }

  try {
    const data: unknown = await response.json();
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      return data as Record<string, unknown>;
    }
    throw new Error('Server returned an unexpected response');
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('Server returned invalid JSON');
    }
    throw error;
  }
};

const getErrorMessage = (data: Record<string, unknown>, fallback: string) =>
  typeof data.error === 'string' ? data.error : fallback;

class ApiService {
  private accessToken: string | null = null;
  private refreshPromise: Promise<AuthResponse | null> | null = null;

  constructor() {
    this.loadTokens();
  }

  private loadTokens() {
    this.accessToken = null;
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
  }

  private saveTokens(accessToken: string) {
    this.accessToken = accessToken;
  }

  private clearTokens() {
    this.accessToken = null;
    this.loadTokens();
    window.dispatchEvent(new Event('wordloom:session-expired'));
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${API_BASE_URL}${endpoint}`;
    
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-CSRF-Protection': '1',
      ...(options.headers as Record<string, string>),
    };

    // Add authorization header if we have an access token
    if (this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        credentials: 'include',
        headers,
      });

      const data = await readJsonResponse(response);

      if (!response.ok) {
        // Handle token expiration
        if (response.status === 401 && data.code === 'TOKEN_EXPIRED') {
          const refreshed = await this.refreshAccessToken();
          if (refreshed) {
            // Retry the original request with the new token
            headers.Authorization = `Bearer ${this.accessToken}`;
            const retryResponse = await fetch(url, {
              ...options,
              credentials: 'include',
              headers,
            });
            
            const retryData = await readJsonResponse(retryResponse);
            if (retryResponse.ok) {
              return retryData as T;
            }
            if (retryResponse.status === 401) this.clearTokens();
            throw new Error(getErrorMessage(retryData, `HTTP error! status: ${retryResponse.status}`));
          }
        } else if (response.status === 401) {
          this.clearTokens();
        }
        
        throw new Error(getErrorMessage(data, `HTTP error! status: ${response.status}`));
      }

      return data as T;
    } catch (error) {
      console.error('API request failed:', error);
      throw error;
    }
  }

  private refreshSession(): Promise<AuthResponse | null> {
    if (!this.refreshPromise) {
      const refreshWithRetry = async () => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRF-Protection': '1',
            },
            credentials: 'include',
          });
          const data = await readJsonResponse(response);

          if (
            response.status === 409 &&
            data.code === 'REFRESH_TOKEN_ROTATED' &&
            attempt < 2
          ) {
            const retryAfterSeconds = Number(response.headers.get('retry-after'));
            const delay = Number.isFinite(retryAfterSeconds)
              ? Math.max(0, Math.min(retryAfterSeconds, 2)) * 1000
              : 1000;
            await new Promise((resolve) => window.setTimeout(resolve, delay));
            continue;
          }

          if (!response.ok) {
            this.clearTokens();
            return null;
          }

          const session = data as AuthResponse;
          this.saveTokens(session.accessToken);
          return session;
        }

        this.clearTokens();
        return null;
      };

      const refreshRequest = navigator.locks
        ? navigator.locks.request('wordloom:refresh-session', refreshWithRetry)
        : refreshWithRetry();

      this.refreshPromise = refreshRequest.catch((error) => {
        this.clearTokens();
        throw error;
      }).finally(() => {
        this.refreshPromise = null;
      });
    }

    return this.refreshPromise;
  }

  private async refreshAccessToken(): Promise<boolean> {
    try {
      return (await this.refreshSession()) !== null;
    } catch (error) {
      console.error('Token refresh failed:', error);
      return false;
    }
  }

  async restoreSession(): Promise<User | null> {
    try {
      const session = await this.refreshSession();
      return session ? session.user : null;
    } catch (error) {
      console.error('Session restoration failed:', error);
      this.clearTokens();
      throw error;
    }
  }

  // Authentication methods
  async register(credentials: RegisterCredentials): Promise<AuthResponse> {
    const response = await this.request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });

    this.saveTokens(response.accessToken);
    return response;
  }

  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    const response = await this.request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });

    this.saveTokens(response.accessToken);
    return response;
  }

  async logout(): Promise<void> {
    try {
      await this.request('/auth/logout', {
        method: 'POST',
      });
    } catch (error) {
      console.error('Logout request failed:', error);
    } finally {
      this.clearTokens();
    }
  }

  async logoutAll(): Promise<void> {
    try {
      await this.request('/auth/logout-all', {
        method: 'POST',
      });
    } catch (error) {
      console.error('Logout all request failed:', error);
    } finally {
      this.clearTokens();
    }
  }

  // File management methods
  async getFilesAndFolders(): Promise<FilesAndFoldersResponse> {
    return await this.request<FilesAndFoldersResponse>('/files');
  }

  async createFile(name: string, parentId: string | null = null): Promise<FileType> {
    return await this.request<FileType>('/files/file', {
      method: 'POST',
      body: JSON.stringify({ name, parentId }),
    });
  }

  async createFolder(name: string, parentId: string | null = null): Promise<FolderType> {
    return await this.request<FolderType>('/files/folder', {
      method: 'POST',
      body: JSON.stringify({ name, parentId }),
    });
  }

  async updateFile(id: string, updates: Partial<FileType>): Promise<FileType> {
    return await this.request<FileType>(`/files/file/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  }

  async updateFolder(id: string, updates: Partial<FolderType>): Promise<FolderType> {
    return await this.request<FolderType>(`/files/folder/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  }

  async deleteItem(id: string, type: 'file' | 'folder'): Promise<void> {
    await this.request(`/files/${id}`, {
      method: 'DELETE',
      body: JSON.stringify({ type }),
    });
  }

  // Blog methods
  
  // Public blog methods (no authentication required)
  async getPublicBlogBySlug(slug: string): Promise<BlogType> {
    return await this.request(`/blogs/public/${slug}`);
  }

  async getAllPublicBlogs(params: { page?: number; limit?: number; search?: string; tags?: string } = {}): Promise<BlogsResponse> {
    const queryParams = new URLSearchParams();
    
    if (params.page) queryParams.append('page', params.page.toString());
    if (params.limit) queryParams.append('limit', params.limit.toString());
    if (params.search) queryParams.append('search', params.search);
    if (params.tags) queryParams.append('tags', params.tags);
    
    const queryString = queryParams.toString();
    const endpoint = queryString ? `/blogs/public?${queryString}` : '/blogs/public';
    
    return await this.request(endpoint);
  }

  async searchBlogs(params: {
    q: string;
    page?: number;
    limit?: number;
    tags?: string;
    sortBy?: 'relevance' | 'date' | 'views' | 'likes';
    sortOrder?: 'asc' | 'desc';
    includeOwn?: boolean;
  }): Promise<SearchResponse> {
    const queryParams = new URLSearchParams();
    
    queryParams.append('q', params.q);
    if (params.page) queryParams.append('page', params.page.toString());
    if (params.limit) queryParams.append('limit', params.limit.toString());
    if (params.tags) queryParams.append('tags', params.tags);
    if (params.sortBy) queryParams.append('sortBy', params.sortBy);
    if (params.sortOrder) queryParams.append('sortOrder', params.sortOrder);
    if (params.includeOwn !== undefined) queryParams.append('includeOwn', params.includeOwn.toString());
    
    const queryString = queryParams.toString();
    const endpoint = `/blogs/search?${queryString}`;
    
    return await this.request(endpoint);
  }

  async trackBlogInteraction(blogId: string, interaction: BlogInteraction): Promise<BlogInteractionResponse> {
    return await this.request(`/blogs/public/${blogId}/track`, {
      method: 'POST',
      body: JSON.stringify(interaction),
    });
  }

  async getBlogLikeStatus(blogId: string): Promise<{ isLiked: boolean; totalLikes: number }> {
    return await this.request(`/blogs/public/${blogId}/like-status`);
  }

  // Protected blog methods (authentication required)
  async publishBlog(blogData: { 
    fileId: string; 
    title: string; 
    excerpt: string; 
    tags: string[];
    metaTitle?: string;
    metaDescription?: string;
  }): Promise<BlogType> {
    return await this.request('/blogs/publish', {
      method: 'POST',
      body: JSON.stringify(blogData),
    });
  }

  async getBlogsByFileId(fileId: string): Promise<BlogsResponse> {
    return await this.request(`/blogs?fileId=${fileId}`);
  }

  async getUserBlogs(): Promise<BlogsResponse> {
    return await this.request('/blogs');
  }

  async getBlog(id: string): Promise<BlogType> {
    return await this.request(`/blogs/${id}`);
  }

  async updateBlog(id: string, updates: Partial<BlogType>): Promise<BlogType> {
    return await this.request(`/blogs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updates),
    });
  }

  async deleteBlog(id: string): Promise<void> {
    await this.request(`/blogs/${id}`, {
      method: 'DELETE',
    });
  }

  async getBlogAnalytics(id: string, days: number = 30): Promise<BlogAnalytics> {
    return await this.request(`/blogs/${id}/analytics?days=${days}`);
  }

  async getDashboardAnalytics(days: number = 30): Promise<DashboardAnalytics> {
    return await this.request(`/blogs/dashboard?days=${days}`);
  }

  async getBookmarks(page: number = 1, limit: number = 10): Promise<BookmarksResponse> {
    return await this.request(`/bookmarks?page=${page}&limit=${limit}`);
  }

  async getBookmarkStatus(blogId: string): Promise<{ bookmarked: boolean }> {
    return await this.request(`/bookmarks/status/${blogId}`);
  }

  async bookmarkBlog(blogId: string): Promise<{ bookmarked: boolean }> {
    return await this.request(`/bookmarks/${blogId}`, { method: 'POST' });
  }

  async unbookmarkBlog(blogId: string): Promise<{ bookmarked: boolean }> {
    return await this.request(`/bookmarks/${blogId}`, { method: 'DELETE' });
  }

  async reportBlog(blogId: string, reason: string): Promise<{ id: string; status: string; message: string }> {
    return await this.request(`/reports/${blogId}`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async getAdminDashboard(): Promise<AdminDashboardData> {
    return await this.request('/admin/dashboard');
  }

  async getAdminUsers(params: { page?: number; search?: string } = {}): Promise<{ users: AdminUser[]; total: number; page: number; totalPages: number }> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page.toString());
    if (params.search) query.set('search', params.search);
    return await this.request(`/admin/users?${query.toString()}`);
  }

  async updateAdminUserRole(userId: string, role: User['role']): Promise<{ user: AdminUser }> {
    return await this.request(`/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  }

  async updateAdminUserStatus(userId: string, isActive: boolean): Promise<{ user: AdminUser }> {
    return await this.request(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  }

  async getAdminBlogs(params: { page?: number; status?: string } = {}): Promise<{ blogs: AdminBlog[]; total: number; page: number; totalPages: number }> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page.toString());
    if (params.status) query.set('status', params.status);
    return await this.request(`/admin/blogs?${query.toString()}`);
  }

  async moderateBlog(blogId: string, status: BlogType['status']): Promise<void> {
    await this.request(`/admin/blogs/${blogId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async getAdminReports(params: { page?: number; status?: string } = {}): Promise<{ reports: ContentReport[]; total: number; page: number; totalPages: number }> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page.toString());
    if (params.status) query.set('status', params.status);
    return await this.request(`/admin/reports?${query.toString()}`);
  }

  async reviewReport(reportId: string, status: 'resolved' | 'rejected', reviewNote = ''): Promise<void> {
    await this.request(`/admin/reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reviewNote }),
    });
  }

  async getAdminActivity(page = 1): Promise<{ activity: AdminActivity[]; total: number; page: number; totalPages: number }> {
    return await this.request(`/admin/activity?page=${page}`);
  }

  // Utility methods
  isAuthenticated(): boolean {
    return !!this.accessToken;
  }
}

export const apiService = new ApiService(); 