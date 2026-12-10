const File = require('../models/File');
const Folder = require('../models/Folder');
const mongoose = require('mongoose');

const getOwnedParentId = async (parentId, userId) => {
  if (!parentId) {
    return { valid: true, parentId: null };
  }

  if (!mongoose.Types.ObjectId.isValid(parentId)) {
    return { valid: false };
  }

  const parent = await Folder.findOne({ _id: parentId, userId }).select('_id');
  return parent
    ? { valid: true, parentId: parent._id }
    : { valid: false };
};

const getFilesAndFolders = async (req, res) => {
  try {
    const folders = await Folder.find({ userId: req.user._id });
    const files = await File.find({ userId: req.user._id });

    res.json({ folders, files });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

const createFile = async (req, res) => {
  try {
    const { name, parentId } = req.body;
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'File name is required' });
    }

    const parent = await getOwnedParentId(parentId, req.user._id);
    if (!parent.valid) {
      return res.status(404).json({ error: 'Parent folder not found' });
    }
    
    const file = new File({
      name: name.trim().endsWith('.md') ? name.trim() : `${name.trim()}.md`,
      content: '# New Document\n\nStart writing here...',
      parentId: parent.parentId,
      userId: req.user._id
    });

    await file.save();
    res.status(201).json(file);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

const createFolder = async (req, res) => {
  try {
    const { name, parentId } = req.body;
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Folder name is required' });
    }

    const parent = await getOwnedParentId(parentId, req.user._id);
    if (!parent.valid) {
      return res.status(404).json({ error: 'Parent folder not found' });
    }
    
    const folder = new Folder({
      name: name.trim(),
      parentId: parent.parentId,
      userId: req.user._id,
      isOpen: false
    });

    await folder.save();
    res.status(201).json(folder);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

const updateFile = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body || {};
    const safeUpdates = {};

    if (Object.prototype.hasOwnProperty.call(updates, 'name')) {
      if (typeof updates.name !== 'string' || !updates.name.trim()) {
        return res.status(400).json({ error: 'File name is required' });
      }
      safeUpdates.name = updates.name.trim();
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'content')) {
      if (typeof updates.content !== 'string') {
        return res.status(400).json({ error: 'File content must be a string' });
      }
      safeUpdates.content = updates.content;
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'parentId')) {
      const parent = await getOwnedParentId(updates.parentId, req.user._id);
      if (!parent.valid) {
        return res.status(404).json({ error: 'Parent folder not found' });
      }
      safeUpdates.parentId = parent.parentId;
    }

    const file = await File.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      safeUpdates,
      { new: true, runValidators: true }
    );

    if (!file) {
      return res.status(404).json({ error: 'File not found' });
    }

    res.json(file);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

const updateFolder = async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body || {};
    const safeUpdates = {};

    if (Object.prototype.hasOwnProperty.call(updates, 'name')) {
      if (typeof updates.name !== 'string' || !updates.name.trim()) {
        return res.status(400).json({ error: 'Folder name is required' });
      }
      safeUpdates.name = updates.name.trim();
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'isOpen')) {
      if (typeof updates.isOpen !== 'boolean') {
        return res.status(400).json({ error: 'isOpen must be a boolean' });
      }
      safeUpdates.isOpen = updates.isOpen;
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'parentId')) {
      const parent = await getOwnedParentId(updates.parentId, req.user._id);
      if (!parent.valid) {
        return res.status(404).json({ error: 'Parent folder not found' });
      }

      let ancestorId = parent.parentId;
      const visited = new Set();
      while (ancestorId) {
        const ancestorKey = ancestorId.toString();
        if (ancestorKey === id || visited.has(ancestorKey)) {
          return res.status(400).json({ error: 'Folder move would create a cycle' });
        }
        visited.add(ancestorKey);
        const ancestor = await Folder.findOne({
          _id: ancestorId,
          userId: req.user._id
        }).select('parentId');
        if (!ancestor) {
          return res.status(404).json({ error: 'Parent folder not found' });
        }
        ancestorId = ancestor.parentId;
      }
      safeUpdates.parentId = parent.parentId;
    }

    const folder = await Folder.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      safeUpdates,
      { new: true, runValidators: true }
    );

    if (!folder) {
      return res.status(404).json({ error: 'Folder not found' });
    }

    res.json(folder);
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

const deleteItem = async (req, res) => {
  try {
    const { id } = req.params;
    const { type } = req.body;

    if (type === 'file') {
      const file = await File.findOneAndDelete({ _id: id, userId: req.user._id });
      if (!file) {
        return res.status(404).json({ error: 'File not found' });
      }
    } else if (type === 'folder') {
      const folder = await Folder.findOne({ _id: id, userId: req.user._id });
      if (!folder) {
        return res.status(404).json({ error: 'Folder not found' });
      }
      // Delete folder and all its contents recursively
      await deleteNestedItems(id, req.user._id);
    } else {
      return res.status(400).json({ error: 'Item type must be file or folder' });
    }

    res.json({ message: 'Item deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
};

const deleteNestedItems = async (folderId, userId) => {
  // Find all subfolders
  const subfolders = await Folder.find({ parentId: folderId, userId });
  
  // Recursively delete subfolders
  for (const subfolder of subfolders) {
    await deleteNestedItems(subfolder._id, userId);
  }
  
  // Delete all files in this folder
  await File.deleteMany({ parentId: folderId, userId });
  
  // Delete the folder itself
  await Folder.findOneAndDelete({ _id: folderId, userId });
};

module.exports = {
  getFilesAndFolders,
  createFile,
  createFolder,
  updateFile,
  updateFolder,
  deleteItem
}; 