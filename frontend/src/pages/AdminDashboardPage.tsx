import React, { useCallback, useEffect, useState } from 'react';
import { Activity, FileText, Flag, ShieldCheck, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/UI/Button';
import { Navbar } from '../components/UI/Navbar';
import { useAuth } from '../hooks/useAuth';
import { apiService } from '../services/api';
import type {
  AdminActivity,
  AdminBlog,
  AdminDashboardData,
  AdminUser,
  ContentReport
} from '../types';

type AdminTab = 'overview' | 'users' | 'blogs' | 'reports' | 'activity';

const tabs: Array<{ id: AdminTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'blogs', label: 'Blogs' },
  { id: 'reports', label: 'Reports' },
  { id: 'activity', label: 'Activity' }
];

export const AdminDashboardPage: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [blogs, setBlogs] = useState<AdminBlog[]>([]);
  const [reports, setReports] = useState<ContentReport[]>([]);
  const [activity, setActivity] = useState<AdminActivity[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadTab = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      if (tab === 'overview') {
        setDashboard(await apiService.getAdminDashboard());
      } else if (tab === 'users') {
        const result = await apiService.getAdminUsers({ page, search });
        setUsers(result.users);
        setTotal(result.total);
        setTotalPages(result.totalPages);
      } else if (tab === 'blogs') {
        const result = await apiService.getAdminBlogs({ page });
        setBlogs(result.blogs);
        setTotal(result.total);
        setTotalPages(result.totalPages);
      } else if (tab === 'reports') {
        const result = await apiService.getAdminReports({ page });
        setReports(result.reports);
        setTotal(result.total);
        setTotalPages(result.totalPages);
      } else {
        const result = await apiService.getAdminActivity(page);
        setActivity(result.activity);
        setTotal(result.total);
        setTotalPages(result.totalPages);
      }
    } catch (loadError) {
      console.error(`Failed to load admin ${tab}:`, loadError);
      setError(loadError instanceof Error ? loadError.message : 'Could not load admin data.');
    } finally {
      setLoading(false);
    }
  }, [page, search, tab]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const runAction = async (id: string, action: () => Promise<unknown>, successMessage: string) => {
    try {
      setBusyId(id);
      setError(null);
      setNotice(null);
      await action();
      setNotice(successMessage);
      await loadTab();
    } catch (actionError) {
      console.error('Admin action failed:', actionError);
      setError(actionError instanceof Error ? actionError.message : 'Admin action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const changeTab = (nextTab: AdminTab) => {
    setTab(nextTab);
    setPage(1);
    setError(null);
    setNotice(null);
  };

  const renderActivity = (items: AdminActivity[]) => (
    <ul className="divide-y divide-gray-100">
      {items.map((item) => (
        <li key={item._id} className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
          <div>
            <p className="font-medium text-gray-900">{item.action}</p>
            <p className="text-sm text-gray-500">
              {item.actorId?.email || 'Unknown admin'} · {item.targetType} · {String(item.targetId)}
            </p>
          </div>
          <time className="text-xs text-gray-500">{new Date(item.createdAt).toLocaleString()}</time>
        </li>
      ))}
      {!items.length && <li className="py-6 text-sm text-gray-500">No admin activity recorded yet.</li>}
    </ul>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar onLogout={handleLogout} />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-12">
        <header className="bg-slate-950 text-white rounded-2xl p-6 sm:p-8 mb-6">
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-xl bg-white/10"><ShieldCheck className="w-7 h-7" /></div>
            <div>
              <p className="text-sm uppercase tracking-wide text-indigo-200">WordLoom administration</p>
              <h1 className="text-3xl font-bold mt-1">Admin dashboard</h1>
              <p className="mt-2 text-slate-300">Manage accounts, moderate posts, and review user reports.</p>
            </div>
          </div>
        </header>

        <nav className="flex gap-2 overflow-x-auto pb-2 mb-5" aria-label="Admin sections">
          {tabs.map((item) => (
            <Button
              key={item.id}
              variant={tab === item.id ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => changeTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
            >
              {item.label}
            </Button>
          ))}
        </nav>

        {notice && <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}
        {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}

        {loading ? (
          <div className="bg-white rounded-xl border border-gray-200 p-10 text-center text-gray-600">
            Loading admin data…
          </div>
        ) : tab === 'overview' ? (
          <section>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
              {[
                { label: 'Users', value: dashboard?.userCount || 0, icon: Users },
                { label: 'Active users', value: dashboard?.activeUserCount || 0, icon: ShieldCheck },
                { label: 'All posts', value: dashboard?.blogCount || 0, icon: FileText },
                { label: 'Published posts', value: dashboard?.publishedBlogCount || 0, icon: FileText },
                { label: 'Draft posts', value: dashboard?.draftBlogCount || 0, icon: FileText },
                { label: 'Pending reports', value: dashboard?.pendingReportCount || 0, icon: Flag }
              ].map(({ label, value, icon: Icon }) => (
                <div key={label} className="bg-white border border-gray-200 rounded-xl p-5">
                  <Icon className="w-5 h-5 text-indigo-600 mb-3" />
                  <p className="text-sm text-gray-500">{label}</p>
                  <p className="text-2xl font-bold text-gray-900">{value}</p>
                </div>
              ))}
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <Activity className="w-5 h-5 text-indigo-600" /> Recent admin activity
              </h2>
              {renderActivity(dashboard?.recentActivity || [])}
            </div>
          </section>
        ) : tab === 'users' ? (
          <section className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <form
              className="p-4 border-b border-gray-200 flex flex-col sm:flex-row gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                setPage(1);
                setSearch(searchInput.trim());
              }}
            >
              <input
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search users by email"
                aria-label="Search users by email"
                className="flex-1 rounded-lg border border-gray-300 px-3 py-2"
                maxLength={100}
              />
              <Button type="submit">Search</Button>
            </form>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 text-left text-gray-500">
                  <tr><th className="p-4">Account</th><th className="p-4">Role</th><th className="p-4">Status</th><th className="p-4">Created</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {users.map((account) => {
                    const isSelf = account._id === user?._id;
                    return (
                      <tr key={account._id}>
                        <td className="p-4 font-medium text-gray-900">{account.email}{isSelf && <span className="ml-2 text-xs text-gray-500">(you)</span>}</td>
                        <td className="p-4">
                          <select
                            aria-label={`Role for ${account.email}`}
                            value={account.role}
                            disabled={isSelf || busyId === account._id}
                            onChange={(event) => runAction(
                              account._id,
                              () => apiService.updateAdminUserRole(account._id, event.target.value as 'USER' | 'ADMIN'),
                              'User role updated.'
                            )}
                            className="rounded border border-gray-300 px-2 py-1"
                          >
                            <option value="USER">USER</option><option value="ADMIN">ADMIN</option>
                          </select>
                        </td>
                        <td className="p-4">
                          <Button
                            size="sm"
                            variant={account.isActive ? 'secondary' : 'danger'}
                            disabled={isSelf || busyId === account._id}
                            onClick={() => runAction(
                              account._id,
                              () => apiService.updateAdminUserStatus(account._id, !account.isActive),
                              account.isActive ? 'Account deactivated.' : 'Account reactivated.'
                            )}
                          >
                            {account.isActive ? 'Active' : 'Inactive'}
                          </Button>
                        </td>
                        <td className="p-4 whitespace-nowrap text-gray-500">{new Date(account.createdAt).toLocaleDateString()}</td>
                      </tr>
                    );
                  })}
                  {!users.length && <tr><td colSpan={4} className="p-6 text-center text-gray-500">No matching users.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        ) : tab === 'blogs' ? (
          <section className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr><th className="p-4">Post</th><th className="p-4">Author</th><th className="p-4">Status</th><th className="p-4">Views / likes</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {blogs.map((blog) => (
                  <tr key={blog._id}>
                    <td className="p-4">
                      {blog.slug ? <Link className="font-medium text-indigo-700 hover:underline" to={`/blog/${blog.slug}`}>{blog.title}</Link> : blog.title}
                      <p className="text-xs text-gray-500">{new Date(blog.createdAt).toLocaleDateString()}</p>
                    </td>
                    <td className="p-4 text-gray-600">{blog.userId?.email || 'Unknown user'}</td>
                    <td className="p-4">
                      <select
                        aria-label={`Moderation status for ${blog.title}`}
                        value={blog.status}
                        disabled={busyId === blog._id}
                        onChange={(event) => runAction(
                          blog._id,
                          () => apiService.moderateBlog(blog._id, event.target.value as AdminBlog['status']),
                          'Post moderation status updated.'
                        )}
                        className="rounded border border-gray-300 px-2 py-1"
                      >
                        <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
                      </select>
                    </td>
                    <td className="p-4 text-gray-600">{blog.views} / {blog.likes}</td>
                  </tr>
                ))}
                {!blogs.length && <tr><td colSpan={4} className="p-6 text-center text-gray-500">No posts found.</td></tr>}
              </tbody>
            </table>
          </section>
        ) : tab === 'reports' ? (
          <section className="space-y-4">
            {reports.map((report) => (
              <article key={report._id} className="bg-white border border-gray-200 rounded-xl p-5">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <span className="uppercase font-semibold">{report.status}</span>
                      <span>·</span><span>{new Date(report.createdAt).toLocaleString()}</span>
                      <span>·</span><span>Reporter: {report.reporterId?.email || 'Unknown'}</span>
                    </div>
                    {report.blogId ? (
                      <Link to={`/blog/${report.blogId.slug}`} className="block mt-2 text-lg font-semibold text-indigo-700 hover:underline">
                        {report.blogId.title}
                      </Link>
                    ) : <p className="mt-2 font-semibold text-gray-700">Post no longer available</p>}
                    <p className="mt-2 text-gray-700 whitespace-pre-wrap break-words">{report.reason}</p>
                    {report.reviewNote && <p className="mt-2 text-sm text-gray-500">Review note: {report.reviewNote}</p>}
                  </div>
                  {report.status === 'pending' && (
                    <div className="flex shrink-0 gap-2">
                      <Button
                        size="sm"
                        disabled={busyId === report._id}
                        onClick={() => runAction(
                          report._id,
                          () => apiService.reviewReport(report._id, 'resolved'),
                          'Report marked resolved.'
                        )}
                      >Resolve</Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busyId === report._id}
                        onClick={() => runAction(
                          report._id,
                          () => apiService.reviewReport(report._id, 'rejected'),
                          'Report rejected.'
                        )}
                      >Reject</Button>
                    </div>
                  )}
                </div>
              </article>
            ))}
            {!reports.length && <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-gray-500">No reports to review.</div>}
          </section>
        ) : (
          <section className="bg-white border border-gray-200 rounded-xl p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-gray-900">Administrative audit trail</h2>
            {renderActivity(activity)}
          </section>
        )}

        {!loading && tab !== 'overview' && totalPages > 1 && (
          <div className="flex items-center justify-between mt-5">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button>
            <span className="text-sm text-gray-600">Page {page} of {totalPages} · {total} records</span>
            <Button variant="secondary" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</Button>
          </div>
        )}
      </main>
    </div>
  );
};
