import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Sidebar } from '../components/Sidebar/Sidebar';
import { Editor } from '../components/Editor/Editor';
import { Preview } from '../components/Preview/Preview';
import { useAuth } from '../hooks/useAuth';
import { useFileSystem } from '../hooks/useFileSystem';
import { useDebounceAsyncCallback } from '../hooks/useDebounce';
import { Button, Navbar } from '../components/UI';
import { Send, Eye, Heart, Share2, BarChart3, Calendar, Clock3 } from 'lucide-react';
import { apiService } from '../services/api';
import type { FileType, FolderType, BlogType } from '../types';

interface BlogAnalytics {
  _id: string;
  views: number;
  likes: number;
  shares: number;
  publishedAt?: string;
}

export const EditorPage = () => {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishData, setPublishData] = useState({
    title: '',
    excerpt: '',
    tags: '',
    metaTitle: '',
    metaDescription: ''
  });
  const [publishError, setPublishError] = useState<string | null>(null);
  const [blogAnalytics, setBlogAnalytics] = useState<BlogAnalytics | null>(null);
  const [blogData, setBlogData] = useState<BlogType | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saving' | 'saved'>('saved');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const {
    folders,
    files,
    currentFile,
    currentFolder,
    isLoading,
    error,
    setCurrentFile,
    setCurrentFolder,
    createFile,
    createFolder,
    updateFile,
    updateFolder,
    deleteItem,
    clearError,
  } = useFileSystem();

  // Load specific file if provided in query params
  useEffect(() => {
    const fileId = searchParams.get('file');
    if (fileId && files.length > 0) {
      const file = files.find(f => f._id === fileId);
      if (file) {
        setCurrentFile(file);
      }
    }
  }, [searchParams, files]);

  useEffect(() => {
    setSaveStatus('saved');
    setLastSavedAt(null);
  }, [currentFile?._id]);

  // Load blog analytics for current file
  useEffect(() => {
    setBlogAnalytics(null);
    setBlogData(null);
    
    if (currentFile) {
      loadBlogAnalytics();
    }
  }, [currentFile]);

  const loadBlogAnalytics = async () => {
    if (!currentFile) return;
    
    try {
      const data = await apiService.getBlogsByFileId(currentFile._id);
      if (data.blogs && data.blogs.length > 0) {
        const blog = data.blogs[0];
        setBlogAnalytics(blog);
        setBlogData(blog);
      } else {
        setBlogAnalytics(null);
        setBlogData(null);
      }
    } catch (error) {
      console.error('Failed to load blog analytics:', error);
      setBlogAnalytics(null);
      setBlogData(null);
    }
  };

  const currentWordCount = currentFile?.content ? currentFile.content.trim().split(/\s+/).filter(Boolean).length : 0;
  const estimatedReadTime = Math.max(1, Math.ceil(currentWordCount / 200));

  const getStatusLabel = () => {
    if (saveStatus === 'saving') return 'Saving…';
    if (lastSavedAt) return `Saved ${new Date(lastSavedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    return 'Saved';
  };

  const handleOpenPublishModal = () => {
    setPublishError(null);

    if (blogData) {
      setPublishData({
        title: blogData.title || '',
        excerpt: blogData.excerpt || '',
        tags: blogData.tags ? blogData.tags.join(', ') : '',
        metaTitle: blogData.metaTitle || '',
        metaDescription: blogData.metaDescription || ''
      });
    } else {
      setPublishData({
        title: currentFile?.name.replace(/\.(md|txt)$/i, '') || '',
        excerpt: '',
        tags: '',
        metaTitle: '',
        metaDescription: ''
      });
    }
    setShowPublishModal(true);
  };

  const handlePublish = async () => {
    if (!currentFile) return;

    const nextTitle = (publishData.title || currentFile.name.replace(/\.(md|txt)$/i, '')).trim();
    if (!nextTitle) {
      setPublishError('A title is required before publishing.');
      return;
    }

    setIsPublishing(true);
    setPublishError(null);

    try {
      await apiService.publishBlog({
        fileId: currentFile._id,
        title: nextTitle,
        excerpt: publishData.excerpt.trim(),
        tags: publishData.tags.split(',').map(tag => tag.trim()).filter(Boolean),
        metaTitle: publishData.metaTitle.trim(),
        metaDescription: publishData.metaDescription.trim()
      });
      
      setShowPublishModal(false);
      setPublishData({
        title: '',
        excerpt: '',
        tags: '',
        metaTitle: '',
        metaDescription: ''
      });
      await loadBlogAnalytics();
      alert(blogData ? 'Blog updated successfully!' : 'Blog published successfully!');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to publish this blog';
      console.error('Failed to publish blog:', error);
      setPublishError(message);
    } finally {
      setIsPublishing(false);
    }
  };

  const handleFileClick = (file: FileType) => setCurrentFile(file);

  const handleFolderClick = (folder: FolderType) => setCurrentFolder(folder);

  const handleToggleFolder = async (id: string) => {
    const folder = folders.find((f) => f._id === id);
    if (folder) {
      try {
        await updateFolder(id, { isOpen: !folder.isOpen });
      } catch (error) {
        console.error('Failed to toggle folder:', error);
      }
    }
  };

  const handleDeleteItem = async (id: string, type: 'file' | 'folder') => {
    try {
      await deleteItem(id, type);
    } catch (error) {
      console.error('Failed to delete item:', error);
    }
  };

  const handleEditItem = async (id: string, name: string) => {
    try {
      const file = files.find((f) => f._id === id);
      if (file) {
        await updateFile(id, { name });
      } else {
        const folder = folders.find((f) => f._id === id);
        if (folder) {
          await updateFolder(id, { name });
        }
      }
    } catch (error) {
      console.error('Failed to edit item:', error);
    }
  };

  const handleAddItem = async (
    name: string,
    type: 'file' | 'folder',
    parentId: string | null,
  ) => {
    if (!name.trim()) return;

    try {
      if (type === 'file') {
        await createFile(name, parentId);
      } else {
        const newFolder = await createFolder(name, parentId);
        // Ensure the parent folder is open so the new item is visible
        if (parentId) {
          await updateFolder(parentId, { isOpen: true });
        }
        // Optionally open the newly created folder
        await updateFolder(newFolder._id, { isOpen: true });
      }
    } catch (error) {
      console.error('Failed to add item:', error);
    }
  };

  // Debounced version of file content saving to prevent excessive API calls
  const debouncedUpdateFile = useDebounceAsyncCallback(async (id: string, content: string) => {
    try {
      setSaveStatus('saving');
      await updateFile(id, { content });
      setSaveStatus('saved');
      setLastSavedAt(new Date().toISOString());
    } catch (error) {
      console.error('Failed to update file content:', error);
      setSaveStatus('saved');
    }
  }, 1000); // 1 second debounce delay

  const handleContentChange = async (content: string) => {
    if (currentFile) {
      setCurrentFile(prevFile => prevFile ? { ...prevFile, content } : null);
      setSaveStatus('saving');
      await debouncedUpdateFile(currentFile._id, content);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      navigate('/login');
    } catch (error) {
      console.error('Failed to logout:', error);
    }
  };

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed(!isSidebarCollapsed);
  };

  return (
    <div className="flex flex-col h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      {/* Navbar */}
      <Navbar onLogout={handleLogout} />

      {/* Main Content */}
      <div className="flex flex-1 pt-16">
        {/* Publish Modal */}
        {showPublishModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl p-6 w-full max-w-xl shadow-2xl border border-slate-200">
              <div className="flex items-start justify-between mb-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-600">Publish</p>
                  <h2 className="text-2xl font-bold text-slate-900 mt-2">{blogData ? 'Update blog post' : 'Publish blog post'}</h2>
                </div>
                <button
                  onClick={() => {
                    setShowPublishModal(false);
                    setPublishError(null);
                  }}
                  className="text-slate-400 hover:text-slate-600 text-2xl leading-none"
                  aria-label="Close publish dialog"
                >
                  ×
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Title</label>
                  <input
                    type="text"
                    value={publishData.title}
                    onChange={(e) => setPublishData(prev => ({ ...prev, title: e.target.value }))}
                    placeholder={currentFile?.name.replace(/\.(md|txt)$/i, '') || 'Enter title'}
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Excerpt</label>
                  <textarea
                    value={publishData.excerpt}
                    onChange={(e) => setPublishData(prev => ({ ...prev, excerpt: e.target.value }))}
                    placeholder="Brief description of your post"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                    rows={3}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Tags</label>
                  <input
                    type="text"
                    value={publishData.tags}
                    onChange={(e) => setPublishData(prev => ({ ...prev, tags: e.target.value }))}
                    placeholder="Comma-separated tags"
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Meta Title</label>
                    <input
                      type="text"
                      value={publishData.metaTitle}
                      onChange={(e) => setPublishData(prev => ({ ...prev, metaTitle: e.target.value }))}
                      placeholder="SEO title"
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Meta Description</label>
                    <textarea
                      value={publishData.metaDescription}
                      onChange={(e) => setPublishData(prev => ({ ...prev, metaDescription: e.target.value }))}
                      placeholder="SEO description"
                      className="w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
                      rows={3}
                    />
                  </div>
                </div>

                {publishError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {publishError}
                  </div>
                )}

                <div className="flex space-x-3 pt-2">
                  <Button
                    onClick={() => {
                      setShowPublishModal(false);
                      setPublishError(null);
                    }}
                    variant="secondary"
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                  <Button
                    onClick={handlePublish}
                    disabled={isPublishing}
                    className="flex-1 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
                  >
                    {isPublishing ? (blogData ? 'Updating...' : 'Publishing...') : (blogData ? 'Update blog' : 'Publish blog')}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
        <Sidebar
          folders={folders}
          files={files}
          currentFile={currentFile}
          currentFolder={currentFolder}
          onFileClick={handleFileClick}
          onFolderClick={handleFolderClick}
          onToggleFolder={handleToggleFolder}
          onDeleteItem={handleDeleteItem}
          onEditItem={handleEditItem}
          onAddItem={handleAddItem}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
        />

        <div className="flex-1 flex flex-col">
          {/* Top Bar with Publish Button and Analytics */}
          {currentFile && (
            <div className="bg-white border-b border-slate-200 p-4 mx-4 mt-4 rounded-2xl shadow-sm">
              <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <h2 className="text-xl font-bold text-slate-900">{currentFile.name}</h2>
                    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${saveStatus === 'saving' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                      {getStatusLabel()}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600">
                    <div className="flex items-center">
                      <span className="font-medium mr-1">{currentWordCount}</span>
                      words
                    </div>
                    <div className="flex items-center">
                      <Clock3 className="w-4 h-4 mr-1" />
                      {estimatedReadTime} min read
                    </div>
                    {blogAnalytics && (
                      <>
                        <div className="flex items-center">
                          <Eye className="w-4 h-4 mr-1" />
                          {blogAnalytics.views} views
                        </div>
                        <div className="flex items-center">
                          <Heart className="w-4 h-4 mr-1" />
                          {blogAnalytics.likes} likes
                        </div>
                        <div className="flex items-center">
                          <Share2 className="w-4 h-4 mr-1" />
                          {blogAnalytics.shares} shares
                        </div>
                        <div className="flex items-center">
                          <Calendar className="w-4 h-4 mr-1" />
                          {blogAnalytics.publishedAt ? new Date(blogAnalytics.publishedAt).toLocaleDateString() : 'Not published'}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center space-x-3">
                  <Button
                    onClick={() => navigate('/dashboard')}
                    variant="ghost"
                    size="sm"
                  >
                    <BarChart3 className="w-4 h-4 mr-2" />
                    Dashboard
                  </Button>
                  <Button
                    onClick={handleOpenPublishModal}
                    className="bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
                    size="sm"
                  >
                    <Send className="w-4 h-4 mr-2" />
                    {blogAnalytics ? 'Update' : 'Publish'}
                  </Button>
                </div>
              </div>
            </div>
          )}
          
          {/* Error display */}
          {error && (
            <div className="bg-red-50 border border-red-200 p-4 m-4 rounded-lg shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <svg className="w-5 h-5 text-red-400 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <p className="text-sm text-red-700">{error}</p>
                </div>
                <Button
                  onClick={clearError}
                  variant="ghost"
                  size="sm"
                >
                  Dismiss
                </Button>
              </div>
            </div>
          )}

          {/* Loading indicator */}
          {isLoading && (
            <div className="absolute inset-0 bg-white bg-opacity-50 flex items-center justify-center z-20">
              <div className="text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-2"></div>
                <p className="text-sm text-gray-600">Loading...</p>
              </div>
            </div>
          )}

          {currentFile ? (
            <div className="grid grid-cols-2 gap-6 p-6 h-full">
              <Editor
                content={currentFile.content}
                onChange={handleContentChange}
                className="h-full"
              />
              <Preview content={currentFile.content} className="h-full" />
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center max-w-md mx-auto p-8">
                <div className="w-20 h-20 bg-gradient-to-r from-blue-500 to-purple-600 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-lg">
                  <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <h3 className="text-2xl font-bold mb-4 text-gray-900">Welcome to BlogSpace</h3>
                <p className="text-gray-600 mb-6 leading-relaxed">
                  Select a file from the sidebar to start editing, or create a new markdown file to begin your writing journey.
                </p>
                <div className="space-y-3">
                  <div className="flex items-center text-sm text-gray-500">
                    <div className="w-2 h-2 bg-blue-500 rounded-full mr-3"></div>
                    Real-time preview as you type
                  </div>
                  <div className="flex items-center text-sm text-gray-500">
                    <div className="w-2 h-2 bg-green-500 rounded-full mr-3"></div>
                    Export to PDF with one click
                  </div>
                  <div className="flex items-center text-sm text-gray-500">
                    <div className="w-2 h-2 bg-purple-500 rounded-full mr-3"></div>
                    Organize files in folders
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}; 