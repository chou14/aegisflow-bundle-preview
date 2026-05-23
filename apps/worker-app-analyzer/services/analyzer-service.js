/**
 * Analyzer Service — 提供文件上传和 API 集成服务
 */
'use strict';

const path = require('path');
const fs = require('fs');
const multer = require('multer');
const crypto = require('crypto');
const { file } = require('tmp-promise');
const analyzer = require('../index');

// 配置 multer 存储
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.join(process.cwd(), 'runtime', 'uploads', 'analyzer');
    fs.mkdirSync(uploadDir, { recursive: true });
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, file.fieldname + '-' + uniqueSuffix + ext);
  }
});

const upload = multer({ 
  storage: storage,
  limits: {
    fileSize: 500 * 1024 * 1024, // 500MB
    files: 1
  },
  fileFilter: function (req, file, cb) {
    // 允许的应用安装包文件类型
    const allowedTypes = [
      '.dmg', '.msi', '.exe', '.msix', '.appx',
      '.zip', '.tar', '.gz', '.tgz', '.rar', '.7z',
      '.pkg', '.mpkg', '.app', '.deb', '.rpm'
    ];
    
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedTypes.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}. Allowed types: ${allowedTypes.join(', ')}`));
    }
  }
});

/**
 * 初始化分析器服务
 */
function init(app, options = {}) {
  const routerPrefix = options.prefix || '/api/analyzer';
  
  // 单文件上传端点
  app.post(`${routerPrefix}/upload`, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          error: 'No file uploaded',
          accepted_types: ['.dmg', '.msi', '.exe', '.zip', '.pkg', '.app', '.deb', '.rpm']
        });
      }
      
      const job = {
        id: analyzer.generateId('upload'),
        filePath: req.file.path,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
        uploadedAt: analyzer.nowIso()
      };
      
      // 开始分析
      const analysisResult = await analyzer.analyze(job);
      
      // 清理临时文件（如果配置了自动清理）
      if (options.autoCleanup !== false) {
        setTimeout(() => {
          try {
            fs.unlinkSync(req.file.path);
          } catch (e) {
            console.warn(`[analyzer-service] Failed to cleanup file ${req.file.path}:`, e.message);
          }
        }, 5000);
      }
      
      res.json({
        status: 'success',
        job_id: analysisResult.id,
        analysis: analysisResult
      });
      
    } catch (error) {
      console.error('[analyzer-service] Upload failed:', error);
      res.status(500).json({
        status: 'error',
        error: error.message || 'Internal server error'
      });
    }
  });
  
  // 批量上传端点
  app.post(`${routerPrefix}/upload-batch`, upload.array('files', 10), async (req, res) => {
    try {
      if (!req.files || req.files.length === 0) {
        return res.status(400).json({
          error: 'No files uploaded',
          max_files: 10
        });
      }
      
      const jobs = req.files.map(file => ({
        id: analyzer.generateId('batch'),
        filePath: file.path,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size
      }));
      
      const results = await analyzer.analyzeBatch(jobs);
      
      // 清理临时文件
      if (options.autoCleanup !== false) {
        setTimeout(() => {
          req.files.forEach(file => {
            try {
              fs.unlinkSync(file.path);
            } catch (e) {
              console.warn(`[analyzer-service] Failed to cleanup file ${file.path}:`, e.message);
            }
          });
        }, 10000);
      }
      
      res.json({
        status: 'success',
        total_files: results.length,
        results: results
      });
      
    } catch (error) {
      console.error('[analyzer-service] Batch upload failed:', error);
      res.status(500).json({
        status: 'error',
        error: error.message || 'Internal server error'
      });
    }
  });
  
  // 直接分析端点（通过 URL 或现有文件路径）
  app.post(`${routerPrefix}/analyze`, async (req, res) => {
    try {
      const { filePath, url, base64Data } = req.body;
      
      if (!filePath && !url && !base64Data) {
        return res.status(400).json({
          error: 'Missing analysis source. Provide filePath, url, or base64Data'
        });
      }
      
      let job = {
        id: analyzer.generateId('direct')
      };
      
      if (filePath) {
        // 验证文件存在
        if (!fs.existsSync(filePath)) {
          return res.status(400).json({
            error: `File not found: ${filePath}`
          });
        }
        job.filePath = filePath;
      } else if (url) {
        // TODO: 实现 URL 下载
        return res.status(501).json({
          error: 'URL analysis not yet implemented'
        });
      } else if (base64Data) {
        // 解码 base64 数据
        try {
          const buffer = Buffer.from(base64Data, 'base64');
          job.buffer = buffer;
        } catch (e) {
          return res.status(400).json({
            error: `Invalid base64 data: ${e.message}`
          });
        }
      }
      
      const analysisResult = await analyzer.analyze(job);
      res.json({
        status: 'success',
        analysis: analysisResult
      });
      
    } catch (error) {
      console.error('[analyzer-service] Direct analysis failed:', error);
      res.status(500).json({
        status: 'error',
        error: error.message || 'Internal server error'
      });
    }
  });
  
  // 获取分析状态和历史
  app.get(`${routerPrefix}/history`, (req, res) => {
    // TODO: 实现分析历史查询
    res.json({
      status: 'success',
      message: 'Analysis history endpoint - implementation pending',
      history: []
    });
  });
  
  // 健康检查端点
  app.get(`${routerPrefix}/health`, (req, res) => {
    const health = {
      status: 'healthy',
      timestamp: analyzer.nowIso(),
      analyzer_available: true,
      python_path: process.env.PYTHON_PATH || 'python3',
      dmg_analyzer_available: false, // 会在 init 时更新
      max_file_size: '500MB',
      supported_formats: ['.dmg', '.msi', '.exe', '.zip', '.pkg', '.app', '.deb', '.rpm']
    };
    
    // 检查 dmg_analyzer 可用性
    const dmgAnalyzerPath = path.join(process.cwd(), '..', 'refuse-ctf--continue', 'dmg_analyzer');
    if (fs.existsSync(dmgAnalyzerPath)) {
      health.dmg_analyzer_available = true;
      health.dmg_analyzer_path = dmgAnalyzerPath;
    }
    
    res.json(health);
  });
  
  console.log(`[analyzer-service] Routes registered at ${routerPrefix}`);
  return {
    upload,
    routerPrefix
  };
}

module.exports = {
  init,
  upload
};
