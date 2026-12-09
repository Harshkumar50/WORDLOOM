import React, { useCallback, useEffect, useState } from 'react';
import { Bookmark, Clock, Eye, Heart, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Navbar } from '../components/UI/Navbar';
import { Button } from '../components/UI/Button';
import { useAuth } from '../hooks/useAuth';
import { apiService } from '../services/api';
import type { BookmarksResponse } from '../types';

export const BookmarksPage: React.FC = () => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [bookmarks, setBookmarks] = useState<BookmarksResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const loadBookmarks = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setBookmarks(await apiService.getBookmarks(page));
    } catch (loadError) {
      console.error('Failed to load bookmarks:', loadError);
      setError('Could not load your saved posts.');
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadBookmarks();
  }, [loadBookmarks]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleRemove = async (blogId: string) => {
    try {
      setRemovingId(blogId);
      await apiService.unbookmarkBlog(blogId);
      await loadBookmarks();
    } catch (removeError) {
      console.error('Failed to remove bookmark:', removeError);
      setError('Could not remove this saved post. Please try again.');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar onLogout={handleLogout} />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-12">
        <div className="mb-8">
          <div className="flex items-center gap-3 text-indigo-600 mb-2">
            <Bookmark className="w-5 h-5" />
            <span className="text-sm font-semibold uppercase tracking-wide">Your reading list</span>
          </div>
          <h1 className="text-3xl font-bold text-gray-900">Bookmarked posts</h1>
          <p className="mt-2 text-gray-600">Keep published posts you want to revisit in one place.</p>
        </div>

        {loading ? (
          <div className="space-y-4" aria-label="Loading bookmarks">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-36 bg-white rounded-xl border border-gray-200 animate-pulse" />
            ))}
          </div>
        ) : error ? (
          <div className="bg-white rounded-xl border border-red-200 p-8 text-center">
            <p className="text-red-700 mb-4">{error}</p>
            <Button onClick={loadBookmarks}>Try again</Button>
          </div>
        ) : bookmarks?.blogs.length ? (
          <>
            <div className="space-y-4">
              {bookmarks.blogs.map((blog) => (
                <article key={blog._id} className="bg-white rounded-xl border border-gray-200 p-5 sm:p-6 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-5">
                    <div className="min-w-0">
                      <Link
                        to={`/blog/${blog.slug}`}
                        className="text-xl font-semibold text-gray-900 hover:text-indigo-700"
                      >
                        {blog.title}
                      </Link>
                      {blog.excerpt && <p className="mt-2 text-gray-600 line-clamp-2">{blog.excerpt}</p>}
                      <p className="mt-3 text-sm text-gray-500">By {blog.userId.email}</p>
                      <div className="flex flex-wrap gap-4 mt-4 text-sm text-gray-500">
                        <span className="inline-flex items-center gap-1"><Clock className="w-4 h-4" />{blog.readTime} min read</span>
                        <span className="inline-flex items-center gap-1"><Eye className="w-4 h-4" />{blog.views} views</span>
                        <span className="inline-flex items-center gap-1"><Heart className="w-4 h-4" />{blog.likes} likes</span>
                      </div>
                    </div>
                    <Button
                      variant="secondary"
                      onClick={() => handleRemove(blog._id)}
                      disabled={removingId === blog._id}
                      className="shrink-0"
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      {removingId === blog._id ? 'Removing…' : 'Remove'}
                    </Button>
                  </div>
                </article>
              ))}
            </div>

            {bookmarks.totalPages > 1 && (
              <div className="flex items-center justify-between mt-8">
                <Button
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => current - 1)}
                >
                  Previous
                </Button>
                <span className="text-sm text-gray-600">
                  Page {bookmarks.currentPage} of {bookmarks.totalPages}
                </span>
                <Button
                  variant="secondary"
                  disabled={page >= bookmarks.totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        ) : (
          <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
            <Bookmark className="w-10 h-10 mx-auto text-gray-300 mb-4" />
            <h2 className="text-lg font-semibold text-gray-900">No saved posts yet</h2>
            <p className="mt-2 text-gray-600">Bookmark published posts to find them here later.</p>
            <Button onClick={() => navigate('/blog')} className="mt-5">Explore blogs</Button>
          </div>
        )}
      </main>
    </div>
  );
};
